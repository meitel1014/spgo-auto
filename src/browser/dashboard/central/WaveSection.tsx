import { useState } from 'react';
import { untilDisconnected } from '@/browser/utils/untilDisconnected';
import { isReady } from '@/domain/finals';
import { autoFinalsWaveName, finalsTabs, tabSets, type FinalsTab } from '@/domain/finalsWaves';
import type { WaveCommand, WaveSelection } from '@/domain/waveCommands';
import { autoWaveName, isInProgress, waveName } from '@/domain/waves';
import type { FinalSet, FinalsOverrides, FinalsWave, Stations, Tournament, WavePlan } from '@/schemas';
import { BlocksPanel } from './BlocksPanel';
import { FinalsPanel } from './FinalsPanel';
import { WaveNameField } from './WaveNameField';

export function WaveSection(props: {
  stationNumbers: number[];
  tournament: Tournament;
  plan: WavePlan;
  stations: Stations;
  finalSets: FinalSet[];
  finalsOverrides: FinalsOverrides;
  finalsWaves: FinalsWave[];
  winTarget: number;
}) {
  const { stationNumbers, tournament, plan, stations, finalSets, finalsOverrides, finalsWaves, winTarget } = props;
  const [selection, setSelection] = useState<WaveSelection>({ row: 'blocks', wave: 0 });
  const [justAdded, setJustAdded] = useState(false);
  const [error, setError] = useState('');
  const [started, setStarted] = useState('');

  const tabs = finalsTabs(finalSets, finalsWaves);
  const tab = selection.row === 'finals' ? tabs.find((t) => t.id === selection.tab) : undefined;
  // 追加の応答は、追加した WAVE がレプリカントに届くより先に来る
  const lost = selection.row === 'finals' && !tab && !justAdded;
  const waveIndex = Math.min(selection.row === 'blocks' ? selection.wave : 0, Math.max(plan.waves.length - 1, 0));
  const wave = selection.row === 'blocks' ? plan.waves[waveIndex] : undefined;
  const edited = tab?.kind === 'round' && Object.keys(finalsOverrides[tab.id] ?? {}).length > 0;

  const select = (next: WaveSelection, added = false) => {
    setSelection(next);
    setJustAdded(added);
    setError('');
    setStarted('');
  };

  const send = (command: WaveCommand, onSuccess?: (added: WaveSelection | null) => void) => {
    setError('');
    setStarted('');
    void untilDisconnected(nodecg.sendMessage('waveCommand', command))
      .then((added) => onSuccess?.(added))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };

  const add = (type: 'addWave' | 'addFinalsWave') => send({ type }, (added) => added && select(added, true));

  const rename = (command: WaveCommand) => send(command, () => setJustAdded(false));

  const start = (name: string, target: string, command: WaveCommand, isEmpty: (station: number) => boolean) => {
    const busy = stationNumbers.filter((n) => isInProgress(stations[String(n)], winTarget));
    const cleared = busy.filter(isEmpty);
    const clearing = cleared.length > 0 ? `ただし、進行中の Station のうち ${cleared.join(', ')} は空表示になります。` : '';
    const warning = `進行中の Station が ${busy.length} あります(Station ${busy.join(', ')})。${name} を開始すると、すべての Station が${target}から始まります。${clearing}開始しますか?`;
    if (busy.length > 0 && !window.confirm(warning)) return;
    send(command, () => setStarted(`${name} を開始しました`));
  };

  const remove = (name: string, command: WaveCommand, next: WaveSelection) => {
    if (window.confirm(`${name} を削除しますか?`)) send(command, () => select(next));
  };

  const removeTab = (removed: FinalsTab) => {
    const index = tabs.indexOf(removed);
    const neighbor = tabs[index - 1] ?? tabs[index + 1];
    const next: WaveSelection = neighbor ? { row: 'finals', tab: neighbor.id } : { row: 'blocks', wave: 0 };
    remove(removed.fullName, { type: 'removeFinalsWave', id: removed.id }, next);
  };

  return (
    <section className="section">
      <h2>WAVE と Station の割り当て</h2>
      <div className="wave-rows">
        <h3>予選トーナメント</h3>
        <div className="row wave-tabs" role="tablist">
          {plan.waves.map((w, index) => (
            <button key={index} role="tab" aria-selected={w === wave} onClick={() => select({ row: 'blocks', wave: index })}>
              {waveName(w)}
            </button>
          ))}
          <button onClick={() => add('addWave')}>WAVE を追加</button>
          {wave && (
            <button
              onClick={() =>
                remove(`予選の ${waveName(wave)}`, { type: 'removeWave', wave: waveIndex }, { row: 'blocks', wave: waveIndex })
              }
            >
              この WAVE を削除
            </button>
          )}
          <button
            onClick={() => {
              const warning = '予選の WAVE を最初の状態に作り直しますか? 割り当ての変更、追加した WAVE、入力した名前は消えます。';
              if (window.confirm(warning)) send({ type: 'resetPlan' });
            }}
          >
            割り当てを初期化
          </button>
        </div>
        <h3>決勝トーナメント</h3>
        <div className="row wave-tabs" role="tablist">
          {tabs.map((t) => (
            <button key={t.id} role="tab" aria-selected={t === tab} onClick={() => select({ row: 'finals', tab: t.id })}>
              {t.name}
            </button>
          ))}
          {finalSets.length === 0 && <span className="muted">試合がありません。「設定」で start.gg から取得すると出ます</span>}
          <button disabled={finalSets.length === 0} onClick={() => add('addFinalsWave')}>
            WAVE を追加
          </button>
          {tab?.kind === 'wave' && (
            <button onClick={() => removeTab(tab)}>この WAVE を削除</button>
          )}
        </div>
      </div>
      {error && <p className="error">{error}</p>}

      {tab && (
        <>
          {tab.kind === 'wave' && (
            <WaveNameField
              key={`${tab.id}:${tab.wave.name ?? ''}`}
              name={tab.wave.name}
              autoName={autoFinalsWaveName(tab.wave.label)}
              autoFocus={justAdded}
              onSave={(name) => rename({ type: 'renameFinalsWave', id: tab.id, name })}
            />
          )}
          <FinalsPanel
            tab={tab}
            allSets={finalSets}
            overrides={finalsOverrides}
            waves={finalsWaves}
            stationNumbers={stationNumbers}
            tournament={tournament}
            stations={stations}
            send={send}
          />
          <div className="row" style={{ marginTop: 12 }}>
            <button
              onClick={() =>
                start(
                  tab.fullName,
                  '割り当てた試合に切り替わり、決着していない最初の試合',
                  { type: 'startFinals', tab: tab.id },
                  (n) => !tabSets(tab, n, finalSets, finalsOverrides).some(isReady),
                )
              }
            >
              {tab.name} を開始
            </button>
            {edited && (
              <button
                onClick={() => {
                  if (window.confirm(`${tab.fullName} の試合の割り振りを start.gg のものに戻しますか?`)) send({ type: 'resetFinals', group: tab.id });
                }}
              >
                start.gg の割り振りに戻す
              </button>
            )}
            {started && <span className="ok">{started}</span>}
          </div>
        </>
      )}

      {wave && (
        <>
          <WaveNameField
            key={`${waveIndex}:${wave.label}:${wave.name ?? ''}`}
            name={wave.name}
            autoName={autoWaveName(wave.label)}
            autoFocus={justAdded}
            onSave={(name) => rename({ type: 'renameWave', wave: waveIndex, name })}
          />
          <BlocksPanel
            waveIndex={waveIndex}
            plan={plan}
            stationNumbers={stationNumbers}
            tournament={tournament}
            stations={stations}
            send={send}
          />
          <div className="row" style={{ marginTop: 12 }}>
            <button
              onClick={() =>
                start(
                  waveName(wave),
                  '割り当てたブロックに切り替わり、決着していない最初のカード',
                  { type: 'reflect', wave: waveIndex, stations: stationNumbers },
                  (n) => !wave.assignments[String(n)],
                )
              }
            >
              {waveName(wave)} を開始
            </button>
            {started && <span className="ok">{started}</span>}
          </div>
        </>
      )}

      {lost && <p className="warning">選んでいた WAVE が見つかりません。ボタンを選び直してください</p>}

      {selection.row === 'blocks' && !wave && (
        <p className="muted">WAVE がありません。「設定」で start.gg から取得すると、ブロックを配信 Station の数ずつ区切って作ります</p>
      )}
    </section>
  );
}
