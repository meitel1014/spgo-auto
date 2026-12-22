import { bundleConfigSchema } from '../schemas';
import type { NodeCG } from './nodecg';
import { buildSampleTournament } from './sampleTournament';
import { setupTables } from './tables';

export default (nodecg: NodeCG) => {
  const log = new nodecg.Logger('spgo-auto');
  const config = bundleConfigSchema.parse(nodecg.bundleConfig);
  log.info(`卓数: ${config.tableCount}`);

  const tournament = nodecg.Replicant('tournament');
  if (!config.startgg && (tournament.value?.blocks.length ?? 0) === 0) {
    tournament.value = buildSampleTournament();
    log.warn('start.gg の設定がないため、サンプルのブロックを読み込みました');
  }

  setupTables(nodecg, config.tableCount);
};
