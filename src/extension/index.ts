import { bundleConfigSchema } from '../schemas';
import { setupGraphicStatus } from './graphicStatus';
import type { NodeCG } from './nodecg';
import { setupResults } from './results';
import { buildSampleTournament } from './sampleTournament';
import { setupTables } from './tables';
import { setupTeams } from './teams';
import { setupWaves } from './waves';

export default (nodecg: NodeCG) => {
  const log = new nodecg.Logger('spgo-auto');
  const config = bundleConfigSchema.parse(nodecg.bundleConfig);
  log.info(`卓数: ${config.tableCount}`);

  const tournament = nodecg.Replicant('tournament');
  const settings = nodecg.Replicant('settings');
  if (!settings.value?.startggUrl && (tournament.value?.blocks.length ?? 0) === 0) {
    tournament.value = buildSampleTournament();
    log.warn('start.gg の URL が未設定のため、サンプルのブロックを読み込みました');
  }

  const store = setupTables(nodecg, config.tableCount);
  setupResults(nodecg, store, config.tableCount);
  const teams = setupTeams(nodecg, store);
  setupWaves(nodecg, store, teams, config);
  setupGraphicStatus(nodecg, config.tableCount);
};
