import { useMemo, useState } from 'react';
import { useRemainingSeconds } from '@/browser/hooks/useRemainingSeconds';
import { useReplicant } from '@/browser/hooks/useReplicant';
import { untilDisconnected } from '@/browser/utils/untilDisconnected';
import { finalsGroups } from '@/domain/finals';
import { streamStations } from '@/domain/stationNumbers';
import { winTargetOf } from '@/domain/stationState';
import { resolveStationView } from '@/domain/view';
import type { WaveCommand } from '@/domain/waveCommands';
import { currentWaves, isInProgress, isReflected, unassignedBlocks, waveName } from '@/domain/waves';
import { bundleConfigSchema, DEFAULT_SETTINGS } from '@/schemas';
import type { Block, FinalSet, FinalsOverrides, LogEntry, Stations, Tournament, WavePlan } from '@/schemas';
import { FinalsPanel } from './FinalsPanel';

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function blockLabel(tournament: Tournament, block: Block): string {
  const names = block.teamIds.map((id) => tournament.teams[id]?.name ?? id).join('、');
  return `ブロック ${block.name}(${names})`;
}

function WaveSection(props: {
  stationNumbers: number[];
  tournament: Tournament;
  plan: WavePlan;
  stations: Stations;
  finalSets: FinalSet[];
  finalsOverrides: FinalsOverrides;
  winTarget: number;
}) {
  const { stationNumbers, tournament, plan, stations, finalSets, finalsOverrides, winTarget } = props;
  const [selected, setSelected] = useState(0);
  const [finalsId, setFinalsId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [started, setStarted] = useState('');

  const waveIndex = Math.min(selected, Math.max(plan.waves.length - 1, 0));
  const wave = plan.waves[waveIndex];
  const leftover = unassignedBlocks(plan.waves, tournament.blocks);
  const groups = finalsGroups(finalSets);
  const group = groups.find((g) => g.id === finalsId);

  const send = (command: WaveCommand) => {
    setError('');
    setStarted('');
    return untilDisconnected(nodecg.sendMessage('waveCommand', command)).catch((e: unknown) => setError(errorText(e)));
  };

  const start = () => {
    const busy = stationNumbers.filter((n) => isInProgress(stations[String(n)], winTarget));
    const warning = `進行中の Station が ${busy.length} あります(Station ${busy.join(', ')})。${waveName(wave)} を開始すると、すべての Station が割り当てたブロックに切り替わり、決着していない最初のカードから始まります。開始しますか?`;
    if (busy.length > 0 && !window.confirm(warning)) return;
    const name = waveName(wave);
    setError('');
    setStarted('');
    void untilDisconnected(nodecg.sendMessage('waveCommand', { type: 'reflect', wave: waveIndex, stations: stationNumbers }))
      .then(() => setStarted(`${name} を開始しました`))
      .catch((e: unknown) => setError(errorText(e)));
  };

  return (
    <section className="section">
      <h2>WAVE と Station の割り当て</h2>
      <div className="row wave-tabs" role="tablist">
        {plan.waves.map((w, index) => (
          <button
            key={index}
            role="tab"
            aria-selected={!group && index === waveIndex}
            onClick={() => {
              setSelected(index);
              setFinalsId(null);
            }}
          >
            {waveName(w)}
          </button>
        ))}
        {groups.map((g) => (
          <button key={g.id} role="tab" aria-selected={g.id === group?.id} onClick={() => setFinalsId(g.id)}>
            {g.name}
          </button>
        ))}
        <button onClick={() => void send({ type: 'addWave' })}>WAVE を追加</button>
        {wave && !group && (
          <button
            onClick={() => {
              if (window.confirm(`${waveName(wave)} を削除しますか?`)) void send({ type: 'removeWave', wave: waveIndex });
            }}
          >
            この WAVE を削除
          </button>
        )}
        <button
          onClick={() => {
            if (window.confirm('すべての WAVE の割り当てを初期状態に戻しますか?')) void send({ type: 'resetPlan' });
          }}
        >
          割り当てを初期化
        </button>
      </div>
      {error && <p className="error">{error}</p>}

      {group ? (
        <FinalsPanel
          key={group.id}
          group={group}
          allSets={finalSets}
          overrides={finalsOverrides}
          stationNumbers={stationNumbers}
          tournament={tournament}
          stations={stations}
          winTarget={winTarget}
        />
      ) : !wave ? (
        <p className="muted">WAVE がありません。「設定」で start.gg から取得すると、ブロックを配信 Station の数ずつ区切って作ります</p>
      ) : (
        <>
          <table>
            <thead>
              <tr>
                <th className="number">Station</th>
                <th>ブロック</th>
                <th>反映の状態</th>
              </tr>
            </thead>
            <tbody>
              {stationNumbers.map((n) => {
                const blockId = wave.assignments[String(n)] ?? '';
                return (
                  <tr key={n}>
                    <td className="number">{n}</td>
                    <td>
                      <select
                        value={blockId}
                        onChange={(e) =>
                          void send({ type: 'setAssignment', wave: waveIndex, station: n, blockId: e.target.value || null })
                        }
                      >
                        <option value="">割り当てなし</option>
                        {tournament.blocks.map((block) => (
                          <option key={block.id} value={block.id}>
                            {blockLabel(tournament, block)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>{isReflected(wave, n, stations[String(n)]) ? <span className="ok">反映済み</span> : <span className="muted">未反映</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {leftover.length > 0 && (
            <p className="muted">どの WAVE にも割り当てていないブロック: {leftover.map((b) => b.name).join('、')}</p>
          )}

          <div className="row" style={{ marginTop: 12 }}>
            <button onClick={start}>{waveName(wave)} を開始</button>
            {started && <span className="ok">{started}</span>}
          </div>
        </>
      )}
    </section>
  );
}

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
