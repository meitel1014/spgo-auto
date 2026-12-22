import { waveCommandSchema } from '../domain/waveCommands';
import { buildDefaultWaves, pruneWaves, setAssignment } from '../domain/waves';
import type { BundleConfig, Tournament, WavePlan } from '../schemas';
import type { NodeCG } from './nodecg';
import { fetchTournament } from './startgg';
import type { TableStore } from './tables';

export function setupWaves(nodecg: NodeCG, store: TableStore, config: BundleConfig) {
  const log = new nodecg.Logger('spgo-auto:waves');
  const tournament = nodecg.Replicant('tournament');
  const wavePlan = nodecg.Replicant('wavePlan');
  const { tableCount } = config;

  const snapshot = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
  const currentPlan = (): WavePlan => snapshot(wavePlan.value ?? { waves: [], reflected: {} });
  const currentTournament = (): Tournament =>
    snapshot(tournament.value ?? { teams: {}, blocks: [], fetchedAt: null });

  const syncPlan = (reset: boolean) => {
    const plan = currentPlan();
    const { blocks } = currentTournament();
    const waves =
      reset || plan.waves.length === 0
        ? buildDefaultWaves(blocks, tableCount)
        : pruneWaves(plan.waves, blocks, tableCount);
    wavePlan.value = { waves, reflected: reset ? {} : plan.reflected };
  };
  syncPlan(false);

  nodecg.listenFor('fetchTournament', (_data, ack) => {
    const succeed = (blocks: number, teams: number, fallbackBlocks: number) => {
      if (ack && !ack.handled) ack(null, { blocks, teams, fallbackBlocks });
    };
    const fail = (error: string) => {
      if (ack && !ack.handled) ack(error);
    };
    if (!config.startgg) {
      fail('設定ファイルに start.gg の大会とイベントがありません');
      return;
    }
    fetchTournament(config.startgg)
      .then(({ tournament: fetched, fallbackBlocks }) => {
        tournament.value = fetched;
        syncPlan(false);
        log.info(`start.gg から ${fetched.blocks.length} ブロックを取得`);
        succeed(fetched.blocks.length, Object.keys(fetched.teams).length, fallbackBlocks);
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
        if (!plan.waves[command.wave] || command.table > tableCount || !known) {
          fail('割り当て先が見つかりません');
          return;
        }
        wavePlan.value = { ...plan, waves: setAssignment(plan.waves, command.wave, command.table, command.blockId) };
        break;
      }
      case 'addWave': {
        const [empty] = pruneWaves([{ name: `wave ${plan.waves.length + 1}`, assignments: {} }], blocks, tableCount);
        wavePlan.value = { ...plan, waves: [...plan.waves, empty] };
        break;
      }
      case 'removeWave': {
        if (!plan.waves[command.wave]) {
          fail('wave が見つかりません');
          return;
        }
        const reflected = Object.fromEntries(
          Object.entries(plan.reflected).map(([table, index]) => [
            table,
            index === null || index === command.wave ? null : index > command.wave ? index - 1 : index,
          ]),
        );
        wavePlan.value = { waves: plan.waves.filter((_, index) => index !== command.wave), reflected };
        break;
      }
      case 'resetPlan':
        syncPlan(true);
        break;
      case 'reflect': {
        const wave = plan.waves[command.wave];
        const tables = command.tables.filter((table) => table <= tableCount);
        if (!wave || tables.length === 0) {
          fail('反映する wave か卓が見つかりません');
          return;
        }
        for (const table of tables) {
          store.reflectWave(table, wave.name, wave.assignments[String(table)] ?? null);
          plan.reflected[String(table)] = command.wave;
        }
        wavePlan.value = plan;
        break;
      }
    }
    succeed();
  });
}
