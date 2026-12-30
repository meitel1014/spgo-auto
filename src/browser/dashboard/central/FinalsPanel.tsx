import { isReady, roundExtras, setsAtStation, SLOTS_PER_STATION, type FinalsGroup } from '@/domain/finals';
import { setsByRound, tabCandidates, tabSets, type FinalsTab } from '@/domain/finalsWaves';
import type { WaveCommand } from '@/domain/waveCommands';
import type { FinalSet, FinalsOverrides, FinalsWave, Stations, Tournament } from '@/schemas';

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

function sameSets(a: FinalSet[], b: FinalSet[]): boolean {
  return a.length === b.length && a.every((set, i) => set.key === b[i].key);
}

function SetOptions({ sets, tournament }: { sets: FinalSet[]; tournament: Tournament }) {
  return sets.map((set) => (
    <option key={set.key} value={set.key}>
      {matchText(tournament, set)}({originText(set)})
    </option>
  ));
}

function RoundExtras(props: {
  group: FinalsGroup;
  allSets: FinalSet[];
  overrides: FinalsOverrides;
  waves: FinalsWave[];
  stationNumbers: number[];
  tournament: Tournament;
}) {
  const { group, allSets, overrides, waves, stationNumbers, tournament } = props;
  const extras = roundExtras(allSets, group, stationNumbers, overrides, waves);
  const list = (sets: FinalSet[]) => sets.map((set) => matchText(tournament, set)).join('、');
  return (
    <>
      {extras.displaced.length > 0 && <p className="warning">選び直しで映らなくなった試合: {list(extras.displaced)}</p>}
      {extras.onStream.length > 0 && <p className="muted">配信台(メインステージ)の試合: {list(extras.onStream)}</p>}
      {extras.notStreamed.length > 0 && (
        <p className="muted">
          配信設備のない Station の試合:{' '}
          {extras.notStreamed.map((set) => `Station ${set.station}(${matchText(tournament, set)})`).join('、')}
        </p>
      )}
      {extras.unassigned.length > 0 && <p className="muted">Station が決まっていない試合: {list(extras.unassigned)}</p>}
    </>
  );
}

export function FinalsPanel(props: {
  tab: FinalsTab;
  allSets: FinalSet[];
  overrides: FinalsOverrides;
  waves: FinalsWave[];
  stationNumbers: number[];
  tournament: Tournament;
  stations: Stations;
  send: (command: WaveCommand) => void;
}) {
  const { tab, allSets, overrides, waves, stationNumbers, tournament, stations, send } = props;
  const candidates = tabCandidates(tab, allSets);
  const assigned = (n: number) => tabSets(tab, n, allSets, overrides);
  const pending = stationNumbers.flatMap(assigned).filter((set) => !isReady(set));

  return (
    <>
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
            const changed = tab.kind === 'round' && !sameSets(sets, setsAtStation(tab.group, n));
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
                        onChange={(e) => send({ type: 'setFinalsSlot', tab: tab.id, station: n, slot, setKey: e.target.value || null })}
                      >
                        <option value="">{slot === 0 ? '試合なし(空表示)' : 'なし'}</option>
                        {tab.kind === 'round' ? (
                          <SetOptions sets={candidates} tournament={tournament} />
                        ) : (
                          setsByRound(candidates).map((round) => (
                            <optgroup key={round.name} label={round.name}>
                              <SetOptions sets={round.sets} tournament={tournament} />
                            </optgroup>
                          ))
                        )}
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
      {tab.kind === 'round' && (
        <RoundExtras
          group={tab.group}
          allSets={allSets}
          overrides={overrides}
          waves={waves}
          stationNumbers={stationNumbers}
          tournament={tournament}
        />
      )}
      {pending.length > 0 && (
        <p className="warning">
          チームが決まっていない試合が {pending.length} あります。「設定」で start.gg から取得し直すと、前のラウンドの結果が入ります。このまま開始すると、その試合は映りません。
        </p>
      )}
    </>
  );
}
