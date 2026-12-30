import { useState } from 'react';
import { untilDisconnected } from '@/browser/utils/untilDisconnected';
import {
  effectiveSets,
  isReady,
  roundExtras,
  roundSets,
  setsAtStation,
  SLOTS_PER_STATION,
  type FinalsGroup,
} from '@/domain/finals';
import type { WaveCommand } from '@/domain/waveCommands';
import { isInProgress } from '@/domain/waves';
import type { FinalSet, FinalsOverrides, Stations, Tournament } from '@/schemas';

function teamName(tournament: Tournament, teamId: string | null): string {
  return teamId ? (tournament.teams[teamId]?.name ?? teamId) : '未確定';
}

function matchText(tournament: Tournament, set: FinalSet): string {
  return `${set.identifier}: ${teamName(tournament, set.teamIds[0])} 対 ${teamName(tournament, set.teamIds[1])}`;
}

function originText(set: FinalSet): string {
  if (set.station === null) return set.onStream ? '配信台' : 'Station 未定';
  return `${set.wave ? `WAVE ${set.wave} ` : ''}Station ${set.station}`;
}

export function FinalsPanel(props: {
  group: FinalsGroup;
  allSets: FinalSet[];
  overrides: FinalsOverrides;
  stationNumbers: number[];
  tournament: Tournament;
  stations: Stations;
  winTarget: number;
}) {
  const { group, allSets, overrides, stationNumbers, tournament, stations, winTarget } = props;
  const [error, setError] = useState('');
  const [started, setStarted] = useState('');

  const extras = roundExtras(allSets, group, stationNumbers, overrides, []);
  const candidates = roundSets(allSets, group);
  const assigned = (n: number) => effectiveSets(group, n, allSets, overrides);
  const streamed = stationNumbers.flatMap(assigned);
  const edited = Object.keys(overrides[group.id] ?? {}).length > 0;

  const send = (command: WaveCommand) => {
    setError('');
    setStarted('');
    void untilDisconnected(nodecg.sendMessage('waveCommand', command)).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };
  const pending = streamed.filter((set) => !isReady(set));

  const start = () => {
    const busy = stationNumbers.filter((n) => isInProgress(stations[String(n)], winTarget));
    const warning = `進行中の Station が ${busy.length} あります(Station ${busy.join(', ')})。${group.name} を開始すると、すべての Station がこのラウンドに切り替わり、決着していない最初の試合から始まります。開始しますか?`;
    if (busy.length > 0 && !window.confirm(warning)) return;
    setError('');
    setStarted('');
    void untilDisconnected(nodecg.sendMessage('waveCommand', { type: 'startFinals', group: group.id }))
      .then(() => setStarted(`${group.name} を開始しました`))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };

  return (
    <>
      {error && <p className="error">{error}</p>}
      <table>
        <thead>
          <tr>
            <th className="number">Station</th>
            <th>試合</th>
            <th>状態</th>
          </tr>
        </thead>
        <tbody>
          {stationNumbers.map((n) => {
            const sets = assigned(n);
            const original = setsAtStation(group, n);
            const changed = sets.length !== original.length || sets.some((set, i) => set.key !== original[i].key);
            const expected = sets.filter(isReady).map((set) => set.key);
            const sequence = stations[String(n)]?.sequence ?? [];
            const running = expected.length > 0 && expected.length === sequence.length && expected.every((key, i) => sequence[i] === key);
            const slots = Array.from({ length: Math.min(sets.length + 1, SLOTS_PER_STATION) }, (_, slot) => slot);
            return (
              <tr key={n}>
                <td className="number">{n}</td>
                <td>
                  {slots.map((slot) => (
                    <div key={slot} className="finals-slot">
                      <span className="muted">{slot + 1} 試合目</span>
                      <select
                        className={sets[slot] && !isReady(sets[slot]) ? 'warning' : ''}
                        value={sets[slot]?.key ?? ''}
                        onChange={(e) =>
                          send({ type: 'setFinalsSlot', group: group.id, station: n, slot, setKey: e.target.value || null })
                        }
                      >
                        <option value="">{slot === 0 ? '試合なし(空表示)' : 'なし'}</option>
                        {candidates.map((set) => (
                          <option key={set.key} value={set.key}>
                            {matchText(tournament, set)}({originText(set)})
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </td>
                <td>
                  {sets.length === 0 ? '' : running ? <span className="ok">開始済み</span> : <span className="muted">未開始</span>}
                  {changed && <span className="warning"> 変更あり</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {extras.displaced.length > 0 && (
        <p className="warning">選び直しで映らなくなった試合: {extras.displaced.map((set) => matchText(tournament, set)).join('、')}</p>
      )}
      {extras.onStream.length > 0 && (
        <p className="muted">配信台(メインステージ)の試合: {extras.onStream.map((set) => matchText(tournament, set)).join('、')}</p>
      )}
      {extras.notStreamed.length > 0 && (
        <p className="muted">
          配信設備のない Station の試合:{' '}
          {extras.notStreamed.map((set) => `Station ${set.station}(${matchText(tournament, set)})`).join('、')}
        </p>
      )}
      {extras.unassigned.length > 0 && (
        <p className="muted">Station が決まっていない試合: {extras.unassigned.map((set) => matchText(tournament, set)).join('、')}</p>
      )}
      {pending.length > 0 && (
        <p className="warning">
          チームが決まっていない試合が {pending.length} あります。「設定」で start.gg から取得し直すと、前のラウンドの結果が入ります。このまま開始すると、その試合は映りません。
        </p>
      )}
      <div className="row" style={{ marginTop: 12 }}>
        <button onClick={start}>{group.name} を開始</button>
        {edited && (
          <button
            onClick={() => {
              if (window.confirm(`${group.name} の試合の割り振りを start.gg のものに戻しますか?`)) send({ type: 'resetFinals', group: group.id });
            }}
          >
            start.gg の割り振りに戻す
          </button>
        )}
        {started && <span className="ok">{started}</span>}
      </div>
    </>
  );
}
