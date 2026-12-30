import { randomUUID } from 'node:crypto';
import {
  carryOverFinals,
  finalsGroups,
  isReady,
  isSameTournament,
  resetFinalsGroup,
  setFinalsSlot,
} from '../domain/finals';
import {
  addFinalsWave,
  finalsTabs,
  renameFinalsWave,
  setFinalsWaveSlot,
  tabCandidates,
  tabSets,
} from '../domain/finalsWaves';
import { parseStartggUrl } from '../domain/startggUrl';
import { waveCommandSchema, type WaveSelection } from '../domain/waveCommands';
import {
  autoWaveName,
  buildDefaultWaves,
  nextLabel,
  pruneWaves,
  renameWave,
  setAssignment,
  syncWaves,
  waveName,
} from '../domain/waves';
import type { Tournament, WavePlan } from '../schemas';
import { detailOf, messageOf } from './errors';
import { createTurns } from './latest';
import type { NodeCG } from './nodecg';
import { fetchTournament } from './startgg';
import type { StationStore } from './stations';
import type { TeamService } from './teams';

const TAB_NOT_FOUND =
  '決勝トーナメントの WAVE が見つかりません。別の画面で削除されたか、start.gg の内容が変わっています';

function duplicated(name: string): string {
  return `「${name.trim() || '自動の名前'}」はほかの WAVE に使われています`;
}

export function setupWaves(nodecg: NodeCG, store: StationStore, teams: TeamService, stations: number[]) {
  const log = new nodecg.Logger('spgo-auto:waves');
  const tournament = nodecg.Replicant('tournament');
  const wavePlan = nodecg.Replicant('wavePlan');
  const settings = nodecg.Replicant('settings');
  const finals = nodecg.Replicant('finals');
  const finalsOverrides = nodecg.Replicant('finalsOverrides');
  const finalsWaves = nodecg.Replicant('finalsWaves');

  const snapshot = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
  const currentPlan = (): WavePlan => snapshot(wavePlan.value ?? { waves: [] });
  const currentTournament = (): Tournament =>
    snapshot(tournament.value ?? { teams: {}, blocks: [], fetchedAt: null });

  const syncPlan = (reset: boolean) => {
    const { blocks } = currentTournament();
    if (blocks.length === 0 && !reset) return;
    wavePlan.value = { waves: reset ? buildDefaultWaves(blocks, stations) : syncWaves(currentPlan().waves, blocks, stations) };
  };
  syncPlan(false);

  const beginFetch = createTurns();
  const currentUrl = () => settings.value?.startggUrl.trim() ?? '';

  nodecg.listenFor('fetchTournament', (_data, ack) => {
    const fail = (error: string) => {
      if (ack && !ack.handled) ack(error);
    };
    const url = currentUrl();
    if (!url) {
      fail('「設定」で start.gg の URL を指定してください');
      return;
    }
    const adopt = beginFetch();
    Promise.resolve()
      .then(() => fetchTournament(parseStartggUrl(url)))
      .then(async ({ tournament: raw, finals: result, seededBlocks, emptyBlocks }) => {
        await teams.reloadSheet();
        if (currentUrl() !== url) throw new Error('取得の途中で start.gg の URL が変わったので、この取得の結果は使いませんでした');
        if (!adopt()) throw new Error('あとから始まった取得の結果を反映済みなので、この取得の結果は使いませんでした');
        const previous = { tournament: currentTournament(), sets: snapshot(finals.value?.sets ?? []) };
        const next = result.ok ? { tournament: raw, sets: result.sets } : carryOverFinals(previous, raw);
        const fetched = teams.withNames(next.tournament);
        tournament.value = fetched;
        finals.value = { sets: snapshot(next.sets), fetchedAt: result.ok ? Date.now() : (finals.value?.fetchedAt ?? null) };
        if (!isSameTournament(previous.tournament, raw)) finalsWaves.value = { waves: [] };
        syncPlan(false);
        log.info(`start.gg から ${fetched.blocks.length} ブロックを取得`);
        if (!result.ok) log.error(`決勝トーナメントの取得に失敗: ${detailOf(result.cause)}`);
        if (ack && !ack.handled) {
          ack(null, {
            blocks: fetched.blocks.length,
            teams: Object.keys(fetched.teams).length,
            seededBlocks,
            emptyBlocks,
            finalSets: next.sets.length,
            skippedFinals: result.ok ? result.skipped : 0,
            finalsError: result.ok ? null : result.error,
          });
        }
      })
      .catch((error: unknown) => {
        log.error(`start.gg の取得に失敗: ${detailOf(error)}`);
        fail(messageOf(error));
      });
  });

  nodecg.listenFor('waveCommand', (data, ack) => {
    const succeed = (added: WaveSelection | null) => {
      if (ack && !ack.handled) ack(null, added);
    };
    const fail = (error: string) => {
      if (ack && !ack.handled) ack(error);
    };
    const parsed = waveCommandSchema.safeParse(data);
    if (!parsed.success) {
      fail('操作の内容が正しくありません');
      return;
    }
    const command = parsed.data;
    const plan = currentPlan();
    const { blocks } = currentTournament();
    const allSets = snapshot(finals.value?.sets ?? []);
    const overrides = snapshot(finalsOverrides.value ?? {});
    const addedWaves = snapshot(finalsWaves.value?.waves ?? []);
    let selection: WaveSelection | null = null;

    switch (command.type) {
      case 'setAssignment': {
        const known = command.blockId === null || blocks.some((b) => b.id === command.blockId);
        if (!plan.waves[command.wave] || !stations.includes(command.station) || !known) {
          fail('割り当て先が見つかりません');
          return;
        }
        wavePlan.value = { waves: setAssignment(plan.waves, command.wave, command.station, command.blockId) };
        break;
      }
      case 'addWave': {
        const [empty] = pruneWaves([{ label: nextLabel(plan.waves, autoWaveName), assignments: {} }], blocks, stations);
        wavePlan.value = { waves: [...plan.waves, empty] };
        selection = { row: 'blocks', wave: plan.waves.length };
        break;
      }
      case 'renameWave': {
        if (!plan.waves[command.wave]) {
          fail('WAVE が見つかりません');
          return;
        }
        const waves = renameWave(plan.waves, command.wave, command.name);
        if (!waves) {
          fail(duplicated(command.name));
          return;
        }
        wavePlan.value = { waves };
        break;
      }
      case 'removeWave': {
        if (!plan.waves[command.wave]) {
          fail('WAVE が見つかりません');
          return;
        }
        wavePlan.value = { waves: plan.waves.filter((_, index) => index !== command.wave) };
        break;
      }
      case 'addFinalsWave': {
        const id = randomUUID();
        finalsWaves.value = { waves: addFinalsWave(addedWaves, id) };
        selection = { row: 'finals', tab: id };
        break;
      }
      case 'removeFinalsWave':
      case 'renameFinalsWave': {
        if (!addedWaves.some((wave) => wave.id === command.id)) {
          fail(TAB_NOT_FOUND);
          return;
        }
        if (command.type === 'removeFinalsWave') {
          finalsWaves.value = { waves: addedWaves.filter((wave) => wave.id !== command.id) };
          break;
        }
        const waves = renameFinalsWave(addedWaves, command.id, command.name, allSets);
        if (!waves) {
          fail(duplicated(command.name));
          return;
        }
        finalsWaves.value = { waves };
        break;
      }
      case 'setFinalsSlot': {
        const tab = finalsTabs(allSets, addedWaves).find((t) => t.id === command.tab);
        if (!tab) {
          fail(TAB_NOT_FOUND);
          return;
        }
        const known = command.setKey === null || tabCandidates(tab, allSets).some((set) => set.key === command.setKey);
        if (!stations.includes(command.station) || !known) {
          fail('Station か試合が見つかりません');
          return;
        }
        if (tab.kind === 'round') finalsOverrides.value = setFinalsSlot(overrides, tab.group, allSets, command);
        else finalsWaves.value = { waves: setFinalsWaveSlot(addedWaves, tab.id, allSets, command) };
        break;
      }
      case 'resetFinals': {
        const group = finalsGroups(allSets).find((g) => g.id === command.group);
        if (!group) {
          fail('決勝トーナメントのラウンドが見つかりません。start.gg から取得し直してください');
          return;
        }
        finalsOverrides.value = resetFinalsGroup(overrides, group.id);
        break;
      }
      case 'startFinals': {
        const tab = finalsTabs(allSets, addedWaves).find((t) => t.id === command.tab);
        if (!tab) {
          fail(TAB_NOT_FOUND);
          return;
        }
        for (const station of stations) {
          const cards = tabSets(tab, station, allSets, overrides)
            .filter(isReady)
            .map((set) => ({ key: set.key, teamIds: set.teamIds }));
          store.startFinals(station, tab.fullName, cards);
        }
        break;
      }
      case 'resetPlan':
        syncPlan(true);
        break;
      case 'reflect': {
        const wave = plan.waves[command.wave];
        const targets = command.stations.filter((station) => stations.includes(station));
        if (!wave || targets.length === 0) {
          fail('反映する WAVE か Station が見つかりません');
          return;
        }
        for (const station of targets) {
          store.reflectWave(station, waveName(wave), wave.assignments[String(station)] ?? null);
        }
        break;
      }
    }
    succeed(selection);
  });
}
