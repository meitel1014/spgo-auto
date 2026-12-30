import { settingsPatchSchema, teamOverrideSchema } from '../domain/settingsCommands';
import { parseStartggUrl } from '../domain/startggUrl';
import { applyTeamEdits, setTeamEdit, teamEditMessageSchema } from '../domain/teamEdits';
import { applySheet, overrideProblem } from '../domain/teamMatching';
import { DEFAULT_SETTINGS, EMPTY_SHEET_DATA } from '../schemas';
import type { Settings, SheetData, Tournament } from '../schemas';
import { messageOf } from './errors';
import { joinLatest } from './latest';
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
  const teamEdits = nodecg.Replicant('teamEdits');

  const snapshot = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
  const currentSettings = (): Settings => snapshot(settings.value ?? DEFAULT_SETTINGS);
  const currentSheet = (): SheetData => snapshot(sheetData.value ?? EMPTY_SHEET_DATA);

  const reload = joinLatest(async (isLatest) => {
    const { sheet } = currentSettings();
    if (!sheet.url.trim()) {
      sheetData.value = { ...currentSheet(), teams: [], columns: null, loadedAt: null, error: null };
      return;
    }
    try {
      const { teams, columns } = await loadSheetTeams(sheet);
      if (!isLatest()) return;
      sheetData.value = { ...currentSheet(), teams, columns, loadedAt: Date.now(), error: null };
      log.info(`スプレッドシートから ${teams.length} チームを読み込み`);
    } catch (error) {
      if (isLatest()) sheetData.value = { ...currentSheet(), error: messageOf(error) };
      log.error(`スプレッドシートの読み込みに失敗: ${messageOf(error)}`);
      throw error;
    }
  });

  const apply = (base: Tournament): Tournament => {
    const { teams, overrides } = currentSheet();
    return applyTeamEdits(applySheet(base, teams, overrides), snapshot(teamEdits.value ?? {}));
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
    if (command.mode === 'sheet') {
      const teams = Object.values(tournament.value?.teams ?? {});
      const problem = overrideProblem(teams, sheet.teams, sheet.overrides, command.teamId, command.leader);
      if (problem) {
        if (ack && !ack.handled) ack(problem);
        return;
      }
    }
    if (command.mode === 'auto') delete sheet.overrides[command.teamId];
    else sheet.overrides[command.teamId] = command.mode === 'none' ? null : command.leader;
    sheetData.value = sheet;
    reapply();
    if (ack && !ack.handled) ack(null, null);
  });

  nodecg.listenFor('editTeam', (data, ack) => {
    const parsed = teamEditMessageSchema.safeParse(data);
    const before = parsed.success ? tournament.value?.teams[parsed.data.teamId] : undefined;
    if (!parsed.success || !before) {
      if (ack && !ack.handled) ack('チームが見つかりません');
      return;
    }
    const { station, source, teamId, edit } = parsed.data;
    const label = edit.field === 'name' ? 'チーム名' : `プレイヤー${edit.index + 1}`;
    const oldValue = edit.field === 'name' ? before.name : (before.players[edit.index] ?? '');
    teamEdits.value = setTeamEdit(snapshot(teamEdits.value ?? {}), teamId, edit);
    reapply();
    const after = tournament.value?.teams[teamId];
    const newValue = edit.field === 'name' ? (after?.name ?? '') : (after?.players[edit.index] ?? '');
    if (newValue !== oldValue) {
      const action = edit.value?.trim() ? '変更' : '自動の値に戻す';
      store.note(station, source, `${before.startggName} の${label}を${action}(${oldValue || '空欄'} → ${newValue || '空欄'})`);
    }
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
