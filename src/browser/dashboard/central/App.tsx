import { useMemo, useState } from 'react';
import { useNow } from '@/browser/hooks/useNow';
import { useReplicant } from '@/browser/hooks/useReplicant';
import { streamStations } from '@/domain/stationNumbers';
import { winTargetOf } from '@/domain/stationState';
import { resolveStationView } from '@/domain/view';
import type { WaveCommand } from '@/domain/waveCommands';
import { isInProgress, unassignedBlocks, waveName } from '@/domain/waves';
import { bundleConfigSchema, DEFAULT_SETTINGS } from '@/schemas';
import type { Block, Stations, Tournament, WavePlan } from '@/schemas';

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function blockLabel(tournament: Tournament, block: Block): string {
  const names = block.teamIds.map((id) => tournament.teams[id]?.name ?? id).join('、');
  return `ブロック ${block.name}(${names})`;
}

function FetchSection({ enabled, tournament }: { enabled: boolean; tournament: Tournament }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const fetchNow = () => {
    setBusy(true);
    setMessage('');
    setError('');
    nodecg
      .sendMessage('fetchTournament')
      .then((summary) => {
        const fallback =
          summary.fallbackBlocks > 0
            ? `。うち ${summary.fallbackBlocks} ブロックは試合が取れず、シードからカードを組み立てました`
            : '';
        setMessage(`${summary.blocks} ブロック、${summary.teams} チームを取得しました${fallback}`);
      })
      .catch((e: unknown) => setError(errorText(e)))
      .finally(() => setBusy(false));
  };

  return (
    <section className="section">
      <h2>start.gg</h2>
      <div className="row">
        <button onClick={fetchNow} disabled={!enabled || busy}>
          {busy ? '取得中' : 'start.gg から取得'}
        </button>
        <span className="muted">
          {tournament.blocks.length} ブロック、{Object.keys(tournament.teams).length} チーム
          {tournament.fetchedAt ? `(${new Date(tournament.fetchedAt).toLocaleString('ja-JP')} 取得)` : ''}
        </span>
      </div>
      {!enabled && <p className="muted">「設定」で start.gg の URL を指定すると取得できます</p>}
      {message && <p className="ok">{message}</p>}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

function WaveSection(props: {
  stationNumbers: number[];
  tournament: Tournament;
  plan: WavePlan;
  stations: Stations;
  winTarget: number;
}) {
  const { stationNumbers, tournament, plan, stations, winTarget } = props;
  const [selected, setSelected] = useState(0);
  const [error, setError] = useState('');
  const [started, setStarted] = useState('');

  const waveIndex = Math.min(selected, Math.max(plan.waves.length - 1, 0));
  const wave = plan.waves[waveIndex];
  const leftover = unassignedBlocks(plan.waves, tournament.blocks);

  const send = (command: WaveCommand) => {
    setError('');
    setStarted('');
    return nodecg.sendMessage('waveCommand', command).catch((e: unknown) => setError(errorText(e)));
  };

  const start = () => {
    const busy = stationNumbers.filter((n) => isInProgress(stations[String(n)], winTarget));
    const warning = `進行中の Station が ${busy.length} あります(Station ${busy.join(', ')})。${waveName(wave)} を開始すると、すべての Station が割り当てたブロックの最初のカードに切り替わります。開始しますか?`;
    if (busy.length > 0 && !window.confirm(warning)) return;
    const name = waveName(wave);
    void nodecg
      .sendMessage('waveCommand', { type: 'reflect', wave: waveIndex, stations: stationNumbers })
      .then(() => setStarted(`${name} を開始しました`))
      .catch((e: unknown) => setError(errorText(e)));
  };

  return (
    <section className="section">
      <h2>WAVE と Station の割り当て</h2>
      <div className="row wave-tabs" role="tablist">
        {plan.waves.map((w, index) => (
          <button key={index} role="tab" aria-selected={index === waveIndex} onClick={() => setSelected(index)}>
            {waveName(w)}
          </button>
        ))}
        <button onClick={() => void send({ type: 'addWave' })}>WAVE を追加</button>
        {wave && (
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

      {!wave ? (
        <p className="muted">WAVE がありません。start.gg から取得すると、ブロックを Station の数ずつ区切って作ります</p>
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
                    <td>{plan.reflected[String(n)] === waveIndex ? <span className="ok">反映済み</span> : <span className="muted">未反映</span>}</td>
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

function StationList(props: { stationNumbers: number[]; tournament: Tournament; plan: WavePlan; stations: Stations; winTarget: number }) {
  const { stationNumbers, tournament, plan, stations, winTarget } = props;
  const stationLogs = useReplicant('stationLogs');
  const graphicStatus = useReplicant('graphicStatus');
  const now = useNow(true);

  return (
    <section className="section">
      <h2>全 Station の状態</h2>
      <table>
        <thead>
          <tr>
            <th className="number">Station</th>
            <th>グラフィック</th>
            <th>WAVE</th>
            <th>ブロック</th>
            <th>カード</th>
            <th className="number">スコア</th>
            <th className="number">自動進行</th>
            <th>直近の履歴</th>
          </tr>
        </thead>
        <tbody>
          {stationNumbers.map((n) => {
            const key = String(n);
            const state = stations[key];
            const view = resolveStationView(state, tournament, winTarget);
            const connected = graphicStatus?.[key] ?? false;
            const reflected = plan.reflected[key];
            const latest = stationLogs?.[key]?.at(-1);
            const remaining = state?.advanceAt ? Math.max(0, Math.ceil((state.advanceAt - now) / 1000)) : null;
            return (
              <tr key={n}>
                <td className="number">{n}</td>
                <td>
                  <span className={connected ? 'dot connected' : 'dot'} />
                  {connected ? '接続中' : '未接続'}
                </td>
                <td>{reflected !== null && reflected !== undefined ? (plan.waves[reflected] ? waveName(plan.waves[reflected]) : '') : ''}</td>
                <td>{view?.blockName ?? ''}</td>
                <td>{view ? `${view.alpha.team.name} 対 ${view.bravo.team.name}` : <span className="muted">カードなし</span>}</td>
                <td className="number">{view ? `${view.alpha.wins}-${view.bravo.wins}` : ''}</td>
                <td className="number">{remaining !== null ? `あと ${remaining} 秒` : ''}</td>
                <td>
                  {latest && (
                    <>
                      <span className="muted">{new Date(latest.at).toLocaleTimeString('ja-JP')} </span>
                      {latest.message}
                    </>
                  )}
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

  if (!tournament || !plan || !stations) return <p className="muted">読み込み中</p>;

  const stationNumbers = streamStations(config.streamStationCount);
  const winTarget = winTargetOf(settings ?? DEFAULT_SETTINGS);

  return (
    <div className="app">
      <FetchSection enabled={Boolean(settings?.startggUrl)} tournament={tournament} />
      <WaveSection stationNumbers={stationNumbers} tournament={tournament} plan={plan} stations={stations} winTarget={winTarget} />
      <StationList stationNumbers={stationNumbers} tournament={tournament} plan={plan} stations={stations} winTarget={winTarget} />
    </div>
  );
}
