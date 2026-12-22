import { useMemo, useRef, useState } from 'react';
import { useNow } from '@/browser/hooks/useNow';
import { useReplicant } from '@/browser/hooks/useReplicant';
import { graphicUrl, loginKey } from '@/browser/utils/graphicUrl';
import { tableParam } from '@/browser/utils/tableParam';
import type { Side, TableCommand, TableCommandMessage } from '@/domain/commands';
import { winTargetOf } from '@/domain/tableState';
import { resolveTableView, type SideView } from '@/domain/view';
import { bundleConfigSchema, DEFAULT_SETTINGS } from '@/schemas';
import type { Block, LogEntry, LogSource, TableState, Tournament } from '@/schemas';

const SOURCE_LABEL: Record<LogSource, string> = {
  table: '卓',
  dashboard: '管理画面',
  detection: '検出',
  auto: '自動',
  wave: 'WAVE',
};

function teamName(tournament: Tournament, teamId: string): string {
  return tournament.teams[teamId]?.name || teamId;
}

function SideRow(props: {
  side: Side;
  view: SideView;
  winTarget: number;
  onAdjust: (side: Side, delta: 1 | -1) => void;
}) {
  const { side, view, winTarget, onAdjust } = props;
  return (
    <div className="side-row">
      <span className={`side-label ${side}`}>{side === 'alpha' ? 'アルファ' : 'ブラボー'}</span>
      <div>
        <div className="team-name">{view.team.name}</div>
        <div className="players muted">{view.team.players.join(' / ')}</div>
      </div>
      <button onClick={() => onAdjust(side, -1)} disabled={view.wins <= 0}>
        −1
      </button>
      <span className="wins">{view.wins}</span>
      <button onClick={() => onAdjust(side, 1)} disabled={view.wins >= winTarget}>
        +1
      </button>
    </div>
  );
}

function CardList(props: {
  block: Block;
  table: TableState;
  tournament: Tournament;
  onSelect: (cardKey: string) => void;
}) {
  const { block, table, tournament, onSelect } = props;
  const cards = [...block.cards].sort((a, b) => {
    const ai = table.sequence.indexOf(a.key);
    const bi = table.sequence.indexOf(b.key);
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi) || b.round - a.round;
  });
  return (
    <div className="card-list">
      {cards.map((card) => {
        const wins = table.cards[card.key]?.wins ?? [0, 0];
        return (
          <button key={card.key} aria-current={table.current === card.key} onClick={() => onSelect(card.key)}>
            <span>
              R{card.round} {card.identifier}
            </span>
            <span className="muted">{card.streamed ? '配信' : ''}</span>
            <span>
              {teamName(tournament, card.teamIds[0])} 対 {teamName(tournament, card.teamIds[1])}
            </span>
            <span>
              {wins[0]}-{wins[1]}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Logs({ entries }: { entries: LogEntry[] }) {
  if (entries.length === 0) return <p className="muted">履歴はありません</p>;
  return (
    <ul className="logs">
      {[...entries].reverse().map((entry, i) => (
        <li key={i}>
          <span className="muted">{new Date(entry.at).toLocaleTimeString('ja-JP')}</span>
          <span className="muted">{SOURCE_LABEL[entry.source]}</span>
          <span>{entry.message}</span>
        </li>
      ))}
    </ul>
  );
}

function GraphicUrl({ table }: { table: number }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const url = graphicUrl(table);

  const copy = async () => {
    inputRef.current?.select();
    if (navigator.clipboard) await navigator.clipboard.writeText(url);
    else document.execCommand('copy');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section className="section">
      <h2>OBS に載せるグラフィックの URL</h2>
      <div className="url-row">
        <input ref={inputRef} type="text" readOnly value={url} onFocus={(e) => e.target.select()} />
        <button onClick={() => void copy()}>{copied ? 'コピーしました' : 'コピー'}</button>
      </div>
      <p className="muted">
        幅 1920、高さ 1080 のブラウザソースに設定します。
        {loginKey() && ' ログイン用のキーを含むので、配信画面や公開の場所に映さないでください。'}
      </p>
    </section>
  );
}

function TablePanel({ table, source }: { table: number; source: TableCommandMessage['source'] }) {
  const tables = useReplicant('tables');
  const tournament = useReplicant('tournament');
  const settings = useReplicant('settings');
  const tableLogs = useReplicant('tableLogs');
  const [error, setError] = useState('');
  const [blockChoice, setBlockChoice] = useState('');
  const [customTeams, setCustomTeams] = useState<[string, string]>(['', '']);

  const state = tables?.[String(table)];
  const winTarget = winTargetOf(settings ?? DEFAULT_SETTINGS);
  const view = resolveTableView(state, tournament, winTarget);
  const now = useNow(Boolean(state?.advanceAt));

  if (!state || !tournament) return <p className="muted">読み込み中</p>;

  const send = (command: TableCommand) => {
    setError('');
    nodecg
      .sendMessage('tableCommand', { table, source, command })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };

  const block = tournament.blocks.find((b) => b.id === state.blockId);
  const teams = Object.values(tournament.teams);
  const remaining = state.advanceAt ? Math.max(0, Math.ceil((state.advanceAt - now) / 1000)) : null;
  const canPrev = state.cursor > 0 || (state.sequence.length > 0 && state.current !== state.sequence[0]);
  const canNext = state.cursor < state.sequence.length;

  return (
    <>
      <div className="table-title">
        卓 {table}
        <span className="muted"> {block ? `ブロック ${block.name}` : 'ブロック未割り当て'}</span>
      </div>
      <div className="error">{error}</div>

      <section className="section">
        <h2>現在のカード</h2>
        {view ? (
          <>
            <SideRow side="alpha" view={view.alpha} winTarget={winTarget} onAdjust={(side, delta) => send({ type: 'adjustWin', side, delta })} />
            <SideRow side="bravo" view={view.bravo} winTarget={winTarget} onAdjust={(side, delta) => send({ type: 'adjustWin', side, delta })} />
          </>
        ) : (
          <p className="muted">カードなし(グラフィックは空表示)</p>
        )}
        <div className="actions">
          <button onClick={() => send({ type: 'step', direction: 'prev' })} disabled={!canPrev}>
            前の試合へ
          </button>
          <button onClick={() => send({ type: 'step', direction: 'next' })} disabled={!canNext}>
            次の試合へ
          </button>
          <button onClick={() => send({ type: 'swap' })} disabled={!view}>
            アルファ・ブラボーを入れ替え
          </button>
          {remaining !== null && <span className="countdown"> {remaining} 秒後に次のカードへ自動切替</span>}
        </div>
      </section>

      <section className="section">
        <h2>カードの変更</h2>
        {block ? (
          <CardList block={block} table={state} tournament={tournament} onSelect={(cardKey) => send({ type: 'selectCard', cardKey })} />
        ) : (
          <p className="muted">ブロックを選ぶと、そのブロックのカードが並びます</p>
        )}
        <div className="inline-form">
          <span className="muted">ブロックを切り替え</span>
          <select value={blockChoice} onChange={(e) => setBlockChoice(e.target.value)}>
            <option value="">選択</option>
            {tournament.blocks.map((b) => (
              <option key={b.id} value={b.id}>
                ブロック {b.name}
              </option>
            ))}
          </select>
          <button disabled={!blockChoice} onClick={() => send({ type: 'selectBlock', blockId: blockChoice })}>
            切り替える
          </button>
        </div>
        <div className="inline-form">
          <span className="muted">自由に選ぶ</span>
          {([0, 1] as const).map((index) => (
            <select
              key={index}
              value={customTeams[index]}
              onChange={(e) => {
                const next: [string, string] = [...customTeams];
                next[index] = e.target.value;
                setCustomTeams(next);
              }}
            >
              <option value="">{index === 0 ? 'アルファ' : 'ブラボー'}</option>
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
          ))}
          <button
            disabled={!customTeams[0] || !customTeams[1] || customTeams[0] === customTeams[1]}
            onClick={() => send({ type: 'selectCustom', teamIds: customTeams })}
          >
            このカードにする
          </button>
        </div>
      </section>

      <GraphicUrl table={table} />

      <section className="section">
        <h2>履歴</h2>
        <Logs entries={tableLogs?.[String(table)] ?? []} />
      </section>
    </>
  );
}

export function App() {
  const tableCount = useMemo(() => bundleConfigSchema.parse(nodecg.bundleConfig).tableCount, []);
  const fixedTable = useMemo(() => tableParam(), []);
  const [table, setSelected] = useState(fixedTable ?? 1);

  if (table > tableCount) {
    return (
      <div className="app">
        <p className="error">
          卓 {table} はありません。このサーバーの卓は 1 から {tableCount} までです。URL の table を確かめてください。
        </p>
      </div>
    );
  }

  return (
    <div className="app">
      {fixedTable === null && (
        <nav className="table-tabs" role="tablist">
          {Array.from({ length: tableCount }, (_, i) => i + 1).map((n) => (
            <button key={n} role="tab" aria-selected={n === table} onClick={() => setSelected(n)}>
              卓 {n}
            </button>
          ))}
        </nav>
      )}
      <TablePanel key={table} table={table} source={fixedTable === null ? 'dashboard' : 'table'} />
    </div>
  );
}
