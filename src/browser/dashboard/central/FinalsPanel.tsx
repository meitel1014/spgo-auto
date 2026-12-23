import { useState } from 'react';
import { groupBestOf, isReady, roundExtras, setsAtStation, type FinalsGroup } from '@/domain/finals';
import { isInProgress } from '@/domain/waves';
import type { FinalSet, Settings, Stations, Tournament } from '@/schemas';

function teamName(tournament: Tournament, teamId: string | null): string {
  return teamId ? (tournament.teams[teamId]?.name ?? teamId) : '未確定';
}

function matchText(tournament: Tournament, set: FinalSet): string {
  return `${set.identifier}: ${teamName(tournament, set.teamIds[0])} 対 ${teamName(tournament, set.teamIds[1])}`;
}

export function FinalsPanel(props: {
  group: FinalsGroup;
  allSets: FinalSet[];
  stationNumbers: number[];
  tournament: Tournament;
  stations: Stations;
  settings: Settings;
  winTarget: number;
}) {
  const { group, allSets, stationNumbers, tournament, stations, settings, winTarget } = props;
  const [error, setError] = useState('');
  const [started, setStarted] = useState('');

  const extras = roundExtras(allSets, group, stationNumbers);
  const streamed = stationNumbers.flatMap((n) => setsAtStation(group, n));
  const pending = streamed.filter((set) => !isReady(set));
  const bestOf = groupBestOf(group);
  const willSwitch = (bestOf === 3 || bestOf === 5) && bestOf !== settings.bestOf;

  const start = () => {
    const busy = stationNumbers.filter((n) => isInProgress(stations[String(n)], winTarget));
    const warning = `進行中の Station が ${busy.length} あります(Station ${busy.join(', ')})。${group.name} を開始すると、すべての Station がこのラウンドの試合に切り替わります。開始しますか?`;
    if (busy.length > 0 && !window.confirm(warning)) return;
    setError('');
    setStarted('');
    void nodecg
      .sendMessage('waveCommand', { type: 'startFinals', group: group.id })
      .then(() => setStarted(`${group.name} を開始しました${willSwitch ? `。先取数を BO${bestOf} に切り替えました` : ''}`))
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
            const sets = setsAtStation(group, n);
            const expected = sets.filter(isReady).map((set) => set.key);
            const sequence = stations[String(n)]?.sequence ?? [];
            const running = expected.length > 0 && expected.length === sequence.length && expected.every((key, i) => sequence[i] === key);
            return (
              <tr key={n}>
                <td className="number">{n}</td>
                <td>
                  {sets.length === 0 && <span className="muted">試合なし(空表示)</span>}
                  {sets.map((set, i) => (
                    <div key={set.key} className={isReady(set) ? '' : 'warning'}>
                      {sets.length > 1 && <span className="muted">{i + 1} 試合目 </span>}
                      {matchText(tournament, set)}
                    </div>
                  ))}
                </td>
                <td>
                  {sets.length === 0 ? '' : running ? <span className="ok">開始済み</span> : <span className="muted">未開始</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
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
      {willSwitch && <p className="muted">開始すると、先取数を BO{bestOf} に切り替えます(いまは BO{settings.bestOf})。</p>}
      <div className="row" style={{ marginTop: 12 }}>
        <button onClick={start}>{group.name} を開始</button>
        {started && <span className="ok">{started}</span>}
      </div>
    </>
  );
}
