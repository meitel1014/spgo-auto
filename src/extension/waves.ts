import {
  carryOverFinals,
  effectiveSets,
  finalsGroups,
  isReady,
  resetFinalsGroup,
  roundSets,
  setFinalsSlot,
} from '../domain/finals';
import { parseStartggUrl } from '../domain/startggUrl';
import { waveCommandSchema } from '../domain/waveCommands';
import { buildDefaultWaves, clearChangedReflections, nextWaveLabel, pruneWaves, setAssignment, syncWaves, waveName } from '../domain/waves';
import type { Tournament, WavePlan } from '../schemas';
import { detailOf, messageOf } from './errors';
import { createTurns } from './latest';
import type { NodeCG } from './nodecg';
import { fetchTournament } from './startgg';
import type { StationStore } from './stations';
import type { TeamService } from './teams';

export function setupWaves(nodecg: NodeCG, store: StationStore, teams: TeamService, stations: number[]) {
  const log = new nodecg.Logger('spgo-auto:waves');
  const tournament = nodecg.Replicant('tournament');
  const wavePlan = nodecg.Replicant('wavePlan');
  const settings = nodecg.Replicant('settings');
  const finals = nodecg.Replicant('finals');
  const finalsOverrides = nodecg.Replicant('finalsOverrides');

  const snapshot = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
  const currentPlan = (): WavePlan => snapshot(wavePlan.value ?? { waves: [], reflected: {} });
  const currentTournament = (): Tournament =>
    snapshot(tournament.value ?? { teams: {}, blocks: [], fetchedAt: null });

  const syncPlan = (reset: boolean) => {
    const plan = currentPlan();
    const { blocks } = currentTournament();
    if (blocks.length === 0 && !reset) return;
    const { waves, rebuilt } = reset
      ? { waves: buildDefaultWaves(blocks, stations), rebuilt: true }
      : syncWaves(plan.waves, blocks, stations);
    const reflected = rebuilt
      ? {}
      : waves.reduce((kept, wave, index) => clearChangedReflections(kept, index, plan.waves[index], wave), plan.reflected);
    wavePlan.value = { waves, reflected };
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
    const succeed = () => {
      if (ack && !ack.handled) ack(null, null);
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

    switch (command.type) {
      case 'setAssignment': {
        const known = command.blockId === null || blocks.some((b) => b.id === command.blockId);
        if (!plan.waves[command.wave] || !stations.includes(command.station) || !known) {
          fail('割り当て先が見つかりません');
          return;
        }
        const waves = setAssignment(plan.waves, command.wave, command.station, command.blockId);
        const reflected = clearChangedReflections(plan.reflected, command.wave, plan.waves[command.wave], waves[command.wave]);
        wavePlan.value = { waves, reflected };
        break;
      }
      case 'addWave': {
        const [empty] = pruneWaves([{ label: nextWaveLabel(plan.waves), assignments: {} }], blocks, stations);
        wavePlan.value = { ...plan, waves: [...plan.waves, empty] };
        break;
      }
      case 'removeWave': {
        if (!plan.waves[command.wave]) {
          fail('WAVE が見つかりません');
          return;
        }
        const reflected = Object.fromEntries(
          Object.entries(plan.reflected).map(([station, index]) => [
            station,
            index === null || index === command.wave ? null : index > command.wave ? index - 1 : index,
          ]),
        );
        wavePlan.value = { waves: plan.waves.filter((_, index) => index !== command.wave), reflected };
        break;
      }
      case 'setFinalsSlot':
      case 'resetFinals': {
        const allSets = snapshot(finals.value?.sets ?? []);
        const group = finalsGroups(allSets).find((g) => g.id === command.group);
        const overrides = snapshot(finalsOverrides.value ?? {});
        if (!group) {
          fail('決勝トーナメントのラウンドが見つかりません。start.gg から取得し直してください');
          return;
        }
        if (command.type === 'resetFinals') {
          finalsOverrides.value = resetFinalsGroup(overrides, group.id);
          break;
        }
        const known = command.setKey === null || roundSets(allSets, group).some((set) => set.key === command.setKey);
        if (!stations.includes(command.station) || !known) {
          fail('Station か試合が見つかりません');
          return;
        }
        finalsOverrides.value = setFinalsSlot(overrides, group, allSets, command);
        break;
      }
      case 'startFinals': {
        const allSets = snapshot(finals.value?.sets ?? []);
        const overrides = snapshot(finalsOverrides.value ?? {});
        const group = finalsGroups(allSets).find((g) => g.id === command.group);
        if (!group) {
          fail('決勝トーナメントのラウンドが見つかりません。start.gg から取得し直してください');
          return;
        }
        for (const station of stations) {
          const cards = effectiveSets(group, station, allSets, overrides)
            .filter(isReady)
            .map((set) => ({ key: set.key, teamIds: set.teamIds }));
          store.startFinals(station, group.name, cards);
          plan.reflected[String(station)] = null;
        }
        wavePlan.value = plan;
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
          plan.reflected[String(station)] = command.wave;
        }
        wavePlan.value = plan;
        break;
      }
    }
    succeed();
  });
}
