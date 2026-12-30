import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useRemainingSeconds } from '@/browser/hooks/useRemainingSeconds';
import { useReplicant } from '@/browser/hooks/useReplicant';
import { graphicUrl, loginKey } from '@/browser/utils/graphicUrl';
import { stationParam } from '@/browser/utils/stationParam';
import { untilDisconnected } from '@/browser/utils/untilDisconnected';
import type { StationCommand, StationCommandMessage } from '@/domain/commands';
import { finalsLabel } from '@/domain/finals';
import { streamStations } from '@/domain/stationNumbers';
import { shownState, winsInOrder, winTargetOf } from '@/domain/stationState';
import { resolveStationView } from '@/domain/view';
import { bundleConfigSchema, DEFAULT_SETTINGS } from '@/schemas';
import type { Block, LogEntry, LogSource, StationState, Tournament } from '@/schemas';
import { CardPanel, type Editing } from './CardPanel';

const SOURCE_LABEL: Record<LogSource, string> = {
  station: 'Station',
  dashboard: '管理画面',
  detection: '検出',
  auto: '自動',
  wave: 'WAVE',
};

function teamName(tournament: Tournament, teamId: string): string {
  return tournament.teams[teamId]?.name || teamId;
}

function CardList(props: {
  block: Block;
  station: StationState;
  tournament: Tournament;
  onSelect: (cardKey: string) => void;
}) {
  const { block, station, tournament, onSelect } = props;
  const cards = [...block.cards].sort((a, b) => {
    const ai = station.sequence.indexOf(a.key);
    const bi = station.sequence.indexOf(b.key);
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi) || b.round - a.round;
  });
  return (
    <div className="card-list">
      {cards.map((card) => {
        const wins = winsInOrder(station.cards[card.key], card.teamIds);
        return (
          <button key={card.key} aria-current={station.current === card.key} onClick={() => onSelect(card.key)}>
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

function GraphicUrl({ station }: { station: number }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const url = graphicUrl(station);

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

function SequenceList(props: { station: StationState; tournament: Tournament; onSelect: (cardKey: string) => void }) {
  const { station, tournament, onSelect } = props;
  return (
    <div className="card-list">
      {station.sequence.map((key, i) => {
        const card = station.cards[key];
        if (!card) return null;
        return (
          <button key={key} aria-current={station.current === key} onClick={() => onSelect(key)}>
            <span>{i + 1} 試合目</span>
            <span className="muted">配信</span>
            <span>
              {teamName(tournament, card.teamIds[0])} 対 {teamName(tournament, card.teamIds[1])}
            </span>
            <span>
              {card.wins[0]}-{card.wins[1]}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function StationHeader({ station, children }: { station: number; children: ReactNode }) {
  const stations = useReplicant('stations');
  const tournament = useReplicant('tournament');
  const finals = useReplicant('finals');
  const state = stations?.[String(station)];
  const block = tournament?.blocks.find((b) => b.id === state?.blockId);
  const finalSet = finals?.sets.find((set) => set.key === (state?.current ?? state?.sequence[0]));
  const label = block ? `ブロック ${block.name}` : finalSet ? finalsLabel(finalSet) : 'ブロック未割り当て';

  return (
    <div className="station-title">
      {children}
      <span className="muted"> {label}</span>
    </div>
  );
}

function StationPanel({ station, source }: { station: number; source: StationCommandMessage['source'] }) {
  const stations = useReplicant('stations');
  const tournament = useReplicant('tournament');
  const settings = useReplicant('settings');
  const stationLogs = useReplicant('stationLogs');
  const [error, setError] = useState('');
  const [blockChoice, setBlockChoice] = useState('');
  const [customTeams, setCustomTeams] = useState<[string, string]>(['', '']);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [lastCard, setLastCard] = useState<string | null>(null);

  const state = stations?.[String(station)];
  const winTarget = winTargetOf(settings ?? DEFAULT_SETTINGS);
  const finals = useReplicant('finals');
  const view = resolveStationView(state, tournament, winTarget, finals?.sets);
  const remaining = useRemainingSeconds(state?.advanceAt);

  const shownCard = view && [view.cardKey, view.alpha.team.id, view.bravo.team.id].join();
  if (shownCard !== lastCard) {
    setLastCard(shownCard);
    setEditing(null);
  }

  if (!state || !tournament) return <p className="muted">読み込み中</p>;

  const send = (command: StationCommand) => {
    setEditing(null);
    setError('');
    untilDisconnected(nodecg.sendMessage('stationCommand', { station, source, command, seen: shownState(state) })).catch((e: unknown) =>
      setError(e instanceof Error ? e.message : String(e)),
    );
  };

  const block = tournament.blocks.find((b) => b.id === state.blockId);
  const teams = Object.values(tournament.teams);
  const canPrev = state.cursor > 0 || (state.sequence.length > 0 && state.current !== state.sequence[0]);
  const canNext = state.current !== null || state.cursor < state.sequence.length;

  return (
    <>
      <div className="error">{error}</div>

      <section className="section">
        <h2>現在のカード</h2>
        {view ? (
          <CardPanel
            station={station}
            source={source}
            view={view}
            winTarget={winTarget}
            editing={editing}
            onEdit={setEditing}
            send={send}
            onError={setError}
          />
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
          <CardList block={block} station={state} tournament={tournament} onSelect={(cardKey) => send({ type: 'selectCard', cardKey })} />
        ) : state.sequence.length > 0 ? (
          <SequenceList station={state} tournament={tournament} onSelect={(cardKey) => send({ type: 'selectCard', cardKey })} />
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

      <GraphicUrl station={station} />

      <section className="section">
        <h2>履歴</h2>
        <Logs entries={stationLogs?.[String(station)] ?? []} />
      </section>
    </>
  );
}

export function App() {
  const stationNumbers = useMemo(() => streamStations(bundleConfigSchema.parse(nodecg.bundleConfig).streamStationCount), []);
  const fixedStation = useMemo(() => stationParam(), []);
  const [station, setSelected] = useState(fixedStation ?? 1);

  if (!stationNumbers.includes(station)) {
    return (
      <div className="app">
        <p className="error">
          Station {station} は配信する Station ではありません。配信する Station は {stationNumbers.join(', ')} です。URL の station を確かめてください。
        </p>
      </div>
    );
  }

  return (
    <div className="app">
      <StationHeader station={station}>
        {fixedStation === null ? (
          <label>
            Station{' '}
            <select value={station} onChange={(e) => setSelected(Number(e.target.value))}>
              {stationNumbers.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        ) : (
          `Station ${station}`
        )}
      </StationHeader>
      <StationPanel key={station} station={station} source={fixedStation === null ? 'dashboard' : 'station'} />
    </div>
  );
}
