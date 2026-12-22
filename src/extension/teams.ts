import { settingsPatchSchema, teamOverrideSchema } from '../domain/settingsCommands';
import { parseStartggUrl } from '../domain/startggUrl';
import { applySheet } from '../domain/teamMatching';
import { DEFAULT_SETTINGS, EMPTY_SHEET_DATA } from '../schemas';
import type { Settings, SheetData, Tournament } from '../schemas';
import type { NodeCG } from './nodecg';
import { loadSheetTeams } from './sheets';
import type { StationStore } from './stations';

export type TeamService = {
  withSheet(tournament: Tournament): Promise<Tournament>;
};

export function setupTeams(nodecg: NodeCG, store: StationStore): TeamService {
  const log = new nodecg.Logger('spgo-auto:teams');
  const tournament = nodecg.Replicant('tournament');
  const settings = nodecg.Replicant('settings');
  const sheetData = nodecg.Replicant('sheetData');

  const snapshot = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
  const currentSettings = (): Settings => snapshot(settings.value ?? DEFAULT_SETTINGS);
  const currentSheet = (): SheetData => snapshot(sheetData.value ?? EMPTY_SHEET_DATA);
  const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

  const reload = async (): Promise<void> => {
    const { sheet } = currentSettings();
    if (!sheet.url.trim()) {
      sheetData.value = { ...currentSheet(), teams: [], columns: null, loadedAt: null, error: null };
      return;
    }
    try {
      const { teams, columns } = await loadSheetTeams(sheet);
      sheetData.value = { ...currentSheet(), teams, columns, loadedAt: Date.now(), error: null };
      log.info(`スプレッドシートから ${teams.length} チームを読み込み`);
    } catch (error) {
      sheetData.value = { ...currentSheet(), error: messageOf(error) };
      log.error(`スプレッドシートの読み込みに失敗: ${messageOf(error)}`);
      throw error;
    }
  };

  const apply = (base: Tournament): Tournament => {
    const { teams, overrides } = currentSheet();
    return applySheet(base, teams, overrides);
  };

  const reapply = () => {
    if (tournament.value) tournament.value = apply(snapshot(tournament.value));
  };

  nodecg.listenFor('reloadSheet', (_data, ack) => {
    reload()
      .then(() => {
        reapply();
        if (ack && !ack.handled) ack(null, null);
      })
      .catch((error: unknown) => {
        if (ack && !ack.handled) ack(messageOf(error));
      });
  });

  nodecg.listenFor('setTeamOverride', (data, ack) => {
    const parsed = teamOverrideSchema.safeParse(data);
    if (!parsed.success) {
      if (ack && !ack.handled) ack('操作の内容が正しくありません');
      return;
    }
    const sheet = currentSheet();
    const command = parsed.data;
    if (command.mode === 'auto') delete sheet.overrides[command.teamId];
    else sheet.overrides[command.teamId] = command.mode === 'none' ? null : command.sheetName;
    sheetData.value = sheet;
    reapply();
    if (ack && !ack.handled) ack(null, null);
  });

  nodecg.listenFor('updateSettings', (data, ack) => {
    const parsed = settingsPatchSchema.safeParse(data);
    if (!parsed.success) {
      if (ack && !ack.handled) ack('設定の内容が正しくありません');
      return;
    }
    const before = currentSettings();
    const after: Settings = { ...before, ...parsed.data, startggUrl: (parsed.data.startggUrl ?? before.startggUrl).trim() };
    if (after.startggUrl) {
      try {
        parseStartggUrl(after.startggUrl);
      } catch (error) {
        if (ack && !ack.handled) ack(messageOf(error));
        return;
      }
    }
    settings.value = after;
    if (after.bestOf !== before.bestOf) store.reevaluateAll();
    const sheetChanged = after.sheet.url !== before.sheet.url || after.sheet.sheetTitle !== before.sheet.sheetTitle;
    if (!sheetChanged) {
      if (ack && !ack.handled) ack(null, null);
      return;
    }
    reload()
      .then(() => {
        reapply();
        if (ack && !ack.handled) ack(null, null);
      })
      .catch((error: unknown) => {
        if (ack && !ack.handled) ack(messageOf(error));
      });
  });

  return {
    async withSheet(base) {
      await reload().catch(() => undefined);
      return apply(base);
    },
  };
}
