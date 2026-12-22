import { useMemo, useState } from 'react';
import { useNow } from '@/browser/hooks/useNow';
import { useReplicant } from '@/browser/hooks/useReplicant';
import { winTargetOf } from '@/domain/tableState';
import { resolveTableView } from '@/domain/view';
import type { WaveCommand } from '@/domain/waveCommands';
import { isInProgress, unassignedBlocks } from '@/domain/waves';
import { bundleConfigSchema, DEFAULT_SETTINGS } from '@/schemas';
import type { Block, Tables, Tournament, WavePlan } from '@/schemas';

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
      {!enabled && <p className="muted">「設定」で start.gg の URL を指定すると取得できます。未設定の間はサンプルのブロックを使います</p>}
      {message && <p className="ok">{message}</p>}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

function WaveSection(props: {
  tableNumbers: number[];
  tournament: Tournament;
  plan: WavePlan;
  tables: Tables;
  winTarget: number;
}) {
  const { tableNumbers, tournament, plan, tables, winTarget } = props;
  const [selected, setSelected] = useState(0);
  const [confirming, setConfirming] = useState<Record<string, boolean> | null>(null);
  const [error, setError] = useState('');

  const waveIndex = Math.min(selected, Math.max(plan.waves.length - 1, 0));
  const wave = plan.waves[waveIndex];
  const leftover = unassignedBlocks(plan.waves, tournament.blocks);

  const send = (command: WaveCommand) => {
    setError('');
    return nodecg.sendMessage('waveCommand', command).catch((e: unknown) => setError(errorText(e)));
  };

  const select = (index: number) => {
    setSelected(index);
    setConfirming(null);
  };

  const openConfirm = () => {
    setConfirming(
      Object.fromEntries(tableNumbers.map((n) => [String(n), plan.reflected[String(n)] !== waveIndex])),
    );
  };

  const checkedTables = confirming ? tableNumbers.filter((n) => confirming[String(n)]) : [];

  return (
    <section className="section">
      <h2>wave と卓の割り当て</h2>
      <div className="row wave-tabs" role="tablist">
        {plan.waves.map((w, index) => (
          <button key={index} role="tab" aria-selected={index === waveIndex} onClick={() => select(index)}>
            {w.name}
          </button>
        ))}
        <button onClick={() => void send({ type: 'addWave' })}>wave を追加</button>
        {wave && (
          <button
            onClick={() => {
              if (window.confirm(`${wave.name} を削除しますか?`)) void send({ type: 'removeWave', wave: waveIndex });
            }}
          >
            この wave を削除
          </button>
        )}
        <button
          onClick={() => {
            if (window.confirm('すべての wave の割り当てを初期状態に戻しますか?')) void send({ type: 'resetPlan' });
          }}
        >
          割り当てを初期化
        </button>
      </div>
      {error && <p className="error">{error}</p>}

      {!wave ? (
        <p className="muted">wave がありません。start.gg から取得すると、ブロックを卓数ずつ区切って作ります</p>
      ) : (
        <>
          <table>
            <thead>
              <tr>
                <th className="number">卓</th>
                <th>ブロック</th>
                <th>反映の状態</th>
              </tr>
            </thead>
            <tbody>
              {tableNumbers.map((n) => {
                const blockId = wave.assignments[String(n)] ?? '';
                return (
                  <tr key={n}>
                    <td className="number">{n}</td>
                    <td>
                      <select
                        value={blockId}
                        onChange={(e) =>
                          void send({ type: 'setAssignment', wave: waveIndex, table: n, blockId: e.target.value || null })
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
            <p className="muted">どの wave にも割り当てていないブロック: {leftover.map((b) => b.name).join('、')}</p>
          )}

          {confirming === null ? (
            <div className="row" style={{ marginTop: 12 }}>
              <button onClick={openConfirm}>{wave.name} の反映を確認する</button>
            </div>
          ) : (
            <div className="confirm">
              <strong>{wave.name} を反映する卓</strong>
              <table>
                <thead>
                  <tr>
                    <th>反映</th>
                    <th className="number">卓</th>
                    <th>いまの表示</th>
                    <th>反映後</th>
                  </tr>
                </thead>
                <tbody>
                  {tableNumbers.map((n) => {
                    const key = String(n);
                    const view = resolveTableView(tables[key], tournament, winTarget);
                    const next = tournament.blocks.find((b) => b.id === wave.assignments[key]);
                    return (
                      <tr key={n}>
                        <td>
                          <input
                            type="checkbox"
                            checked={confirming[key] ?? false}
                            onChange={(e) => setConfirming({ ...confirming, [key]: e.target.checked })}
                          />
                        </td>
                        <td className="number">{n}</td>
                        <td>
                          {view ? `${view.alpha.team.name} ${view.alpha.wins}-${view.bravo.wins} ${view.bravo.team.name}` : 'カードなし'}
                          {isInProgress(tables[key], winTarget) && <span className="warning"> 進行中</span>}
                        </td>
                        <td>{next ? `ブロック ${next.name}` : '割り当てなし(空表示)'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="row" style={{ marginTop: 12 }}>
                <button
                  disabled={checkedTables.length === 0}
                  onClick={() =>
                    void send({ type: 'reflect', wave: waveIndex, tables: checkedTables }).then(() => setConfirming(null))
                  }
                >
                  チェックした {checkedTables.length} 卓に反映する
                </button>
                <button onClick={() => setConfirming(null)}>やめる</button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function TableList(props: { tableNumbers: number[]; tournament: Tournament; plan: WavePlan; tables: Tables; winTarget: number }) {
  const { tableNumbers, tournament, plan, tables, winTarget } = props;
  const tableLogs = useReplicant('tableLogs');
  const graphicStatus = useReplicant('graphicStatus');
  const now = useNow(true);

  return (
    <section className="section">
      <h2>全卓の状態</h2>
      <table>
        <thead>
          <tr>
            <th className="number">卓</th>
            <th>グラフィック</th>
            <th>wave</th>
            <th>ブロック</th>
            <th>カード</th>
            <th className="number">スコア</th>
            <th className="number">自動進行</th>
            <th>直近の履歴</th>
          </tr>
        </thead>
        <tbody>
          {tableNumbers.map((n) => {
            const key = String(n);
            const state = tables[key];
            const view = resolveTableView(state, tournament, winTarget);
            const connected = graphicStatus?.[key] ?? false;
            const reflected = plan.reflected[key];
            const latest = tableLogs?.[key]?.at(-1);
            const remaining = state?.advanceAt ? Math.max(0, Math.ceil((state.advanceAt - now) / 1000)) : null;
            return (
              <tr key={n}>
                <td className="number">{n}</td>
                <td>
                  <span className={connected ? 'dot connected' : 'dot'} />
                  {connected ? '接続中' : '未接続'}
                </td>
                <td>{reflected !== null && reflected !== undefined ? (plan.waves[reflected]?.name ?? '') : ''}</td>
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
  const tables = useReplicant('tables');
  const settings = useReplicant('settings');

  if (!tournament || !plan || !tables) return <p className="muted">読み込み中</p>;

  const tableNumbers = Array.from({ length: config.tableCount }, (_, i) => i + 1);
  const winTarget = winTargetOf(settings ?? DEFAULT_SETTINGS);

  return (
    <div className="app">
      <FetchSection enabled={Boolean(settings?.startggUrl)} tournament={tournament} />
      <WaveSection tableNumbers={tableNumbers} tournament={tournament} plan={plan} tables={tables} winTarget={winTarget} />
      <TableList tableNumbers={tableNumbers} tournament={tournament} plan={plan} tables={tables} winTarget={winTarget} />
    </div>
  );
}
