import { finalsGroups, groupBestOf, isReady, setsAtStation } from '../domain/finals';
import { parseStartggUrl } from '../domain/startggUrl';
import { waveCommandSchema } from '../domain/waveCommands';
import { buildDefaultWaves, clearChangedReflections, nextWaveLabel, pruneWaves, setAssignment, syncWaves, waveName } from '../domain/waves';
import type { Tournament, WavePlan } from '../schemas';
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

  nodecg.listenFor('fetchTournament', (_data, ack) => {
    const succeed = (blocks: number, teams: number, fallbackBlocks: number, finalSets: number) => {
      if (ack && !ack.handled) ack(null, { blocks, teams, fallbackBlocks, finalSets });
    };
    const fail = (error: string) => {
      if (ack && !ack.handled) ack(error);
    };
    const url = settings.value?.startggUrl.trim() ?? '';
    if (!url) {
      fail('「設定」で start.gg の URL を指定してください');
      return;
    }
    Promise.resolve()
      .then(() => fetchTournament(parseStartggUrl(url)))
      .then(async ({ tournament: raw, finals: finalSets, fallbackBlocks }) => {
        const fetched = await teams.withSheet(raw);
        tournament.value = fetched;
        finals.value = { sets: finalSets, fetchedAt: Date.now() };
        syncPlan(false);
        log.info(`start.gg から ${fetched.blocks.length} ブロックを取得`);
        succeed(fetched.blocks.length, Object.keys(fetched.teams).length, fallbackBlocks, finalSets.length);
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        log.error(`start.gg の取得に失敗: ${message}`);
        fail(message);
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
      case 'startFinals': {
        const group = finalsGroups(snapshot(finals.value?.sets ?? [])).find((g) => g.id === command.group);
        if (!group) {
          fail('決勝トーナメントのラウンドが見つかりません。start.gg から取得し直してください');
          return;
        }
        const bestOf = groupBestOf(group);
        const current = settings.value ? snapshot(settings.value) : null;
        const switched = current !== null && (bestOf === 3 || bestOf === 5) && bestOf !== current.bestOf;
        if (switched) settings.value = { ...current, bestOf };
        for (const station of stations) {
          const cards = setsAtStation(group, station)
            .filter(isReady)
            .map((set) => ({ key: set.key, teamIds: set.teamIds }));
          store.startFinals(station, group.name, cards);
          plan.reflected[String(station)] = null;
        }
        wavePlan.value = plan;
        if (switched) store.reevaluateAll();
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
