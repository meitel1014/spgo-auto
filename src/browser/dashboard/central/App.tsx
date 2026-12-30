import { useMemo } from 'react';
import { useRemainingSeconds } from '@/browser/hooks/useRemainingSeconds';
import { useReplicant } from '@/browser/hooks/useReplicant';
import { streamStations } from '@/domain/stationNumbers';
import { winTargetOf } from '@/domain/stationState';
import { resolveStationView } from '@/domain/view';
import { currentWaves, waveName } from '@/domain/waves';
import { bundleConfigSchema, DEFAULT_SETTINGS } from '@/schemas';
import type { FinalSet, LogEntry, Stations, Tournament, WavePlan } from '@/schemas';
import { WaveSection } from './WaveSection';

function Countdown({ advanceAt }: { advanceAt: number | null | undefined }) {
  const remaining = useRemainingSeconds(advanceAt);
  return remaining === null ? null : <>あと {remaining} 秒</>;
}

function LatestLog({ entry }: { entry: LogEntry | undefined }) {
  if (!entry) return null;
  return (
    <>
      <span className="muted">{new Date(entry.at).toLocaleTimeString('ja-JP')} </span>
      <span className={entry.ignored ? 'warning' : ''}>{entry.message}</span>
    </>
  );
}

function StationList(props: {
  stationNumbers: number[];
  tournament: Tournament;
  plan: WavePlan;
  stations: Stations;
  finalSets: FinalSet[];
  winTarget: number;
}) {
  const { stationNumbers, tournament, plan, stations, finalSets, winTarget } = props;
  const stationLogs = useReplicant('stationLogs');
  const graphicStatus = useReplicant('graphicStatus');

  return (
    <section className="section">
      <h2>全 Station の状態</h2>
      <table>
        <thead>
          <tr>
            <th className="number">Station</th>
            <th>グラフィック</th>
            <th>WAVE</th>
            <th>ブロック / ラウンド</th>
            <th>カード</th>
            <th className="number">スコア</th>
            <th className="number">自動進行</th>
            <th>直近の検出</th>
            <th>直近の操作</th>
          </tr>
        </thead>
        <tbody>
          {stationNumbers.map((n) => {
            const key = String(n);
            const state = stations[key];
            const view = resolveStationView(state, tournament, winTarget, finalSets);
            const connected = graphicStatus?.[key] ?? false;
            const logs = stationLogs?.[key] ?? [];
            return (
              <tr key={n}>
                <td className="number">{n}</td>
                <td>
                  <span className={connected ? 'dot connected' : 'dot'} />
                  {connected ? '接続中' : '未接続'}
                </td>
                <td>{currentWaves(plan.waves, n, state).map(waveName).join('、')}</td>
                <td>{view?.blockName ?? view?.label ?? ''}</td>
                <td>{view ? `${view.alpha.team.name} 対 ${view.bravo.team.name}` : <span className="muted">カードなし</span>}</td>
                <td className="number">{view ? `${view.alpha.wins}-${view.bravo.wins}` : ''}</td>
                <td className="number">
                  <Countdown advanceAt={state?.advanceAt} />
                </td>
                <td>
                  <LatestLog entry={logs.filter((entry) => entry.source === 'detection').at(-1)} />
                </td>
                <td>
                  <LatestLog entry={logs.filter((entry) => entry.source !== 'detection').at(-1)} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export function App() {
  const config = useMemo(() => bundleConfigSchema.parse(nodecg.bundleConfig), []);
  const tournament = useReplicant('tournament');
  const plan = useReplicant('wavePlan');
  const stations = useReplicant('stations');
  const settings = useReplicant('settings');
  const finals = useReplicant('finals');
  const finalsOverrides = useReplicant('finalsOverrides');
  const finalsWaves = useReplicant('finalsWaves');

  if (!tournament || !plan || !stations) return <p className="muted">読み込み中</p>;

  const stationNumbers = streamStations(config.streamStationCount);
  const winTarget = winTargetOf(settings ?? DEFAULT_SETTINGS);
  const finalSets = finals?.sets ?? [];

  return (
    <div className="app">
      <WaveSection
        stationNumbers={stationNumbers}
        tournament={tournament}
        plan={plan}
        stations={stations}
        finalSets={finalSets}
        finalsOverrides={finalsOverrides ?? {}}
        finalsWaves={finalsWaves?.waves ?? []}
        winTarget={winTarget}
      />
      <StationList
        stationNumbers={stationNumbers}
        tournament={tournament}
        plan={plan}
        stations={stations}
        finalSets={finalSets}
        winTarget={winTarget}
      />
    </div>
  );
}
