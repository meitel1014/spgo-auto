import { tableCommandMessageSchema } from '../domain/commands';
import type { Side } from '../domain/commands';
import {
  applyCommand,
  applyDetection,
  assignBlock,
  clearBlock,
  describeCard,
  emptyTable,
  reevaluate,
  tick,
  type CommandContext,
} from '../domain/tableState';
import { DEFAULT_SETTINGS } from '../schemas';
import type { LogSource, Settings, TableState, Tournament } from '../schemas';
import type { NodeCG } from './nodecg';

const MAX_LOG_ENTRIES = 50;
const TICK_INTERVAL_MS = 1000;

export type TableStore = {
  detect(table: number, side: Side): { accepted: true } | { accepted: false; reason: string };
  reflectWave(table: number, waveName: string, blockId: string | null): void;
  reevaluateAll(): void;
};

export function setupTables(nodecg: NodeCG, tableCount: number): TableStore {
  const tournament = nodecg.Replicant('tournament');
  const settings = nodecg.Replicant('settings');
  const tables = nodecg.Replicant('tables');
  const tableLogs = nodecg.Replicant('tableLogs');

  const snapshot = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
  const currentSettings = (): Settings => snapshot(settings.value ?? DEFAULT_SETTINGS);
  const currentTournament = (): Tournament =>
    snapshot(tournament.value ?? { teams: {}, blocks: [], fetchedAt: null });
  const currentTable = (table: number): TableState =>
    snapshot(tables.value?.[String(table)] ?? emptyTable());

  const context = (): CommandContext => ({
    tournament: currentTournament(),
    settings: currentSettings(),
    now: Date.now(),
  });

  const initial = snapshot(tables.value ?? {});
  for (let table = 1; table <= tableCount; table++) {
    initial[String(table)] ??= emptyTable();
  }
  tables.value = initial;

  const save = (table: number, state: TableState) => {
    tables.value![String(table)] = snapshot(state);
  };

  const log = (table: number, source: LogSource, message: string) => {
    const key = String(table);
    const entries = snapshot(tableLogs.value?.[key] ?? []);
    entries.push({ at: Date.now(), source, message });
    tableLogs.value![key] = entries.slice(-MAX_LOG_ENTRIES);
  };

  nodecg.listenFor('tableCommand', (data, ack) => {
    const succeed = () => {
      if (ack && !ack.handled) ack(null, null);
    };
    const fail = (error: string) => {
      if (ack && !ack.handled) ack(error);
    };
    const parsed = tableCommandMessageSchema.safeParse(data);
    if (!parsed.success || parsed.data.table > tableCount) {
      fail('操作の内容が正しくありません');
      return;
    }
    const { table, source, command } = parsed.data;
    const result = applyCommand(currentTable(table), command, context());
    if (!result.ok) {
      fail(result.error);
      return;
    }
    save(table, result.table);
    log(table, source, result.message);
    succeed();
  });

  setInterval(() => {
    const now = Date.now();
    for (let table = 1; table <= tableCount; table++) {
      const next = tick(currentTable(table), now);
      if (next) {
        save(table, next);
        log(table, 'auto', next.current ? '決着後の保持時間が過ぎたので次の試合へ' : '最後の試合が終わったので空表示に');
      }
    }
  }, TICK_INTERVAL_MS);

  return {
    detect(table, side) {
      const result = applyDetection(currentTable(table), side, context());
      if (result.accepted) save(table, result.table);
      log(table, 'detection', result.message);
      return result.accepted ? { accepted: true } : { accepted: false, reason: result.reason };
    },
    reflectWave(table, waveName, blockId) {
      const { tournament: current, settings: currentValues } = context();
      const block = blockId === null ? undefined : current.blocks.find((b) => b.id === blockId);
      const next = block ? assignBlock(currentTable(table), block, currentValues) : clearBlock(currentTable(table));
      save(table, next);
      const detail = block ? `ブロック ${block.name}、${describeCard(next, current)}` : '割り当てなし';
      log(table, 'wave', `${waveName} を反映(${detail})`);
    },
    reevaluateAll() {
      for (let table = 1; table <= tableCount; table++) {
        const next = reevaluate(currentTable(table), context());
        if (!next) continue;
        save(table, next);
        log(table, 'auto', next.advanceAt !== null ? '先取数の変更で決着' : '先取数の変更で決着を取り消し');
      }
    },
  };
}
