import { stationCommandMessageSchema } from '../domain/commands';
import type { Side } from '../domain/commands';
import {
  applyCommand,
  applyDetection,
  assignBlock,
  assignCards,
  clearBlock,
  describeStart,
  emptyStation,
  isOutdated,
  reevaluate,
  resetScores,
  tick,
  undecidedAhead,
  winTargetOf,
  type CommandContext,
} from '../domain/stationState';
import { DEFAULT_SETTINGS } from '../schemas';
import type { LogSource, Settings, StationState, Tournament } from '../schemas';
import type { NodeCG } from './nodecg';

const MAX_LOG_ENTRIES = 50;
const TICK_INTERVAL_MS = 1000;

export type StationStore = {
  detect(station: number, side: Side): { accepted: true } | { accepted: false; reason: string };
  reflectWave(station: number, waveName: string, blockId: string | null): void;
  startFinals(station: number, name: string, cards: { key: string; teamIds: [string, string] }[]): void;
  reevaluateAll(): void;
  note(station: number, source: LogSource, message: string): void;
};

export function setupStations(nodecg: NodeCG, stationNumbers: number[]): StationStore {
  const tournament = nodecg.Replicant('tournament');
  const settings = nodecg.Replicant('settings');
  const stations = nodecg.Replicant('stations');
  const stationLogs = nodecg.Replicant('stationLogs');

  const snapshot = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
  const currentSettings = (): Settings => snapshot(settings.value ?? DEFAULT_SETTINGS);
  const currentTournament = (): Tournament =>
    snapshot(tournament.value ?? { teams: {}, blocks: [], fetchedAt: null });
  const currentStation = (station: number): StationState =>
    snapshot(stations.value?.[String(station)] ?? emptyStation());

  const context = (): CommandContext => ({
    tournament: currentTournament(),
    settings: currentSettings(),
    now: Date.now(),
  });

  const initial = snapshot(stations.value ?? {});
  for (const station of stationNumbers) {
    initial[String(station)] ??= emptyStation();
  }
  stations.value = initial;

  const save = (station: number, state: StationState) => {
    stations.value![String(station)] = snapshot(state);
  };

  const log = (station: number, source: LogSource, message: string, ignored?: true) => {
    const key = String(station);
    const entries = snapshot(stationLogs.value?.[key] ?? []);
    entries.push({ at: Date.now(), source, message, ...(ignored && { ignored }) });
    stationLogs.value![key] = entries.slice(-MAX_LOG_ENTRIES);
  };

  nodecg.listenFor('stationCommand', (data, ack) => {
    const succeed = () => {
      if (ack && !ack.handled) ack(null, null);
    };
    const fail = (error: string) => {
      if (ack && !ack.handled) ack(error);
    };
    const parsed = stationCommandMessageSchema.safeParse(data);
    if (!parsed.success || !stationNumbers.includes(parsed.data.station)) {
      fail('操作の内容が正しくありません');
      return;
    }
    const { station, source, command, seen } = parsed.data;
    const before = currentStation(station);
    if (isOutdated(before, command, seen)) {
      fail('押したあとに表示中のカードか勝利数が変わったので、実行しませんでした。いまの表示を確かめて、必要ならもう一度押してください');
      return;
    }
    const result = applyCommand(before, command, context());
    if (!result.ok) {
      fail(result.error);
      return;
    }
    if (result.station !== before) {
      save(station, result.station);
      log(station, source, result.message);
    }
    succeed();
  });

  nodecg.listenFor('resetScores', (_data, ack) => {
    stations.value = Object.fromEntries(
      Object.entries(snapshot(stations.value ?? {})).map(([station, state]) => [station, resetScores(state)]),
    );
    for (const station of stationNumbers) log(station, 'dashboard', 'すべてのカードの勝利数をリセット');
    if (ack && !ack.handled) ack(null, null);
  });

  setInterval(() => {
    const ctx = { now: Date.now(), settings: currentSettings() };
    for (const station of stationNumbers) {
      const next = tick(currentStation(station), ctx);
      if (next) {
        save(station, next);
        log(station, 'auto', next.current ? '決着後の保持時間が過ぎたので次の試合へ' : '最後の試合が終わったので空表示に');
      }
    }
  }, TICK_INTERVAL_MS);

  return {
    detect(station, side) {
      const result = applyDetection(currentStation(station), side, context());
      if (!result.accepted) {
        log(station, 'detection', result.message, true);
        return { accepted: false, reason: result.reason };
      }
      save(station, result.station);
      log(station, 'detection', result.message);
      return { accepted: true };
    },
    reflectWave(station, waveName, blockId) {
      const { tournament: current, settings: currentValues } = context();
      const block = blockId === null ? undefined : current.blocks.find((b) => b.id === blockId);
      const next = block ? assignBlock(currentStation(station), block, currentValues) : clearBlock(currentStation(station));
      save(station, next);
      const detail = block ? `ブロック ${block.name}、${describeStart(next, current)}` : '割り当てなし';
      log(station, 'wave', `${waveName} を反映(${detail})`);
    },
    startFinals(station, name, cards) {
      const values = currentSettings();
      const next = assignCards(currentStation(station), cards, values);
      save(station, next);
      const ahead = undecidedAhead(next, winTargetOf(values));
      const rest = ahead > 0 ? `、続けて ${ahead} 試合` : '';
      const detail = cards.length > 0 ? `${describeStart(next, currentTournament())}${rest}` : '試合なし';
      log(station, 'wave', `${name} を開始(${detail})`);
    },
    note(station, source, message) {
      if (stationNumbers.includes(station)) log(station, source, message);
    },
    reevaluateAll() {
      for (const station of stationNumbers) {
        const next = reevaluate(currentStation(station), context());
        if (!next) continue;
        save(station, next);
        log(station, 'auto', next.advanceAt !== null ? '先取数の変更で決着' : '先取数の変更で決着を取り消し');
      }
    },
  };
}
