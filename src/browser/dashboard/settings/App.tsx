import { useMemo, useState } from 'react';
import { useReplicant } from '@/browser/hooks/useReplicant';
import type { SettingsPatch, TeamOverride } from '@/domain/settingsCommands';
import { duplicateNames } from '@/domain/sheetColumns';
import { streamStations } from '@/domain/stationNumbers';
import { winTargetOf } from '@/domain/stationState';
import { matchTeams } from '@/domain/teamMatching';
import { isInProgress } from '@/domain/waves';
import { bundleConfigSchema } from '@/schemas';
import type { Settings, SheetData, Stations, Team, TeamMatch, Tournament } from '@/schemas';

const MATCH_LABEL: Record<TeamMatch, string> = {
  exact: '一致',
  normalized: '推定(注記や記号を除いて一致)',
  similar: '推定(似た名前と選手名)',
  manual: '手動',
  none: '対応なし',
};

const AUTO = '__auto__';
const NONE = '__none__';

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function useSender() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = (action: () => Promise<unknown>) => {
    setError('');
    setBusy(true);
    return action()
      .catch((e: unknown) => setError(errorText(e)))
      .finally(() => setBusy(false));
  };
  return { error, busy, run };
}

function MatchSettings({ settings }: { settings: Settings }) {
  const [draft, setDraft] = useState<SettingsPatch>({});
  const { error, busy, run } = useSender();
  const value = { ...settings, ...draft };
  const dirty = Object.keys(draft).length > 0;
  const update = (patch: SettingsPatch) => setDraft({ ...draft, ...patch });

  return (
    <section className="section">
      <h2>試合の設定</h2>
      <div className="form">
        <span>先取数</span>
        <div className="choices">
          {([3, 5] as const).map((bestOf) => (
            <label key={bestOf}>
              <input type="radio" checked={value.bestOf === bestOf} onChange={() => update({ bestOf })} /> BO{bestOf}(
              {(bestOf + 1) / 2} 本先取)
            </label>
          ))}
        </div>
        <label htmlFor="hold">決着後の保持秒数</label>
        <input id="hold" type="number" min={0} value={value.holdSeconds} onChange={(e) => update({ holdSeconds: Number(e.target.value) })} />
        <label htmlFor="ignore">二重検出の無視秒数</label>
        <input id="ignore" type="number" min={0} value={value.ignoreSeconds} onChange={(e) => update({ ignoreSeconds: Number(e.target.value) })} />
        <label htmlFor="order">ブロック内の消化順</label>
        <select id="order" value={value.roundOrder} onChange={(e) => update({ roundOrder: e.target.value as Settings['roundOrder'] })}>
          <option value="descending">R3 → R2 → R1</option>
          <option value="ascending">R1 → R2 → R3</option>
        </select>
      </div>
      <p className="muted" style={{ marginTop: 8 }}>
        消化順は、次に WAVE を反映したりブロックを切り替えたりした Station から使われます。
      </p>
      <div className="row">
        <button disabled={!dirty || busy} onClick={() => void run(() => nodecg.sendMessage('updateSettings', draft).then(() => setDraft({})))}>
          保存
        </button>
        {dirty && <span className="warning">未保存の変更があります</span>}
        {error && <span className="error">{error}</span>}
      </div>
    </section>
  );
}

function ScoreReset({ settings, stations }: { settings: Settings; stations: Stations }) {
  const stationNumbers = useMemo(() => streamStations(bundleConfigSchema.parse(nodecg.bundleConfig).streamStationCount), []);
  const [done, setDone] = useState(false);
  const { error, busy, run } = useSender();

  const reset = () => {
    setDone(false);
    const playing = stationNumbers.filter((n) => isInProgress(stations[String(n)], winTargetOf(settings)));
    const warning = playing.length > 0 ? `進行中の Station が ${playing.length} あります(Station ${playing.join(', ')})。\n\n` : '';
    const question = 'すべての Station の、すべてのカードの勝利数を 0 に戻します。アルファ・ブラボーの入れ替えも元に戻ります。取り消しはできません。リセットしますか?';
    if (!window.confirm(warning + question)) return;
    void run(() => nodecg.sendMessage('resetScores').then(() => setDone(true)));
  };

  return (
    <section className="section">
      <h2>勝利数のリセット</h2>
      <p className="muted">
        リハーサルで付いた勝利数を消すときに使います。すべての Station の、すべてのカードの勝利数を 0
        に戻します。ブロックの割り当てと、いま表示しているカードは変わりません。
      </p>
      <div className="row">
        <button disabled={busy} onClick={reset}>
          リセット
        </button>
        {done && <span className="ok">勝利数をリセットしました</span>}
        {error && <span className="error">{error}</span>}
      </div>
    </section>
  );
}

function StartggSettings({ settings, tournament }: { settings: Settings; tournament: Tournament }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [fetched, setFetched] = useState('');
  const { error, busy, run } = useSender();
  const value = draft ?? settings.startggUrl;

  const fetchNow = () => {
    setFetched('');
    void run(async () => {
      await nodecg.sendMessage('updateSettings', { startggUrl: value });
      setDraft(null);
      const summary = await nodecg.sendMessage('fetchTournament');
      const fallback =
        summary.fallbackBlocks > 0 ? `。うち ${summary.fallbackBlocks} ブロックは試合が取れず、シードからカードを組み立てました` : '';
      setFetched(
        `予選 ${summary.blocks} ブロック、${summary.teams} チーム、決勝トーナメント ${summary.finalSets} 試合を取得しました${fallback}`,
      );
    });
  };

  return (
    <section className="section">
      <h2>start.gg(ブロックと対戦カード)</h2>
      <div className="form">
        <label htmlFor="startgg">URL</label>
        <input
          id="startgg"
          type="url"
          placeholder="https://www.start.gg/tournament/.../event/..."
          value={value}
          onChange={(e) => setDraft(e.target.value)}
        />
      </div>
      <div className="row">
        <button disabled={!value.trim() || busy} onClick={fetchNow}>
          start.ggから取得
        </button>
        {busy && <span className="muted">取得中</span>}
      </div>
      {error && <p className="error">{error}</p>}
      {fetched && <p className="ok">{fetched}</p>}
      <p className="muted">
        いまのデータ: {tournament.blocks.length} ブロック、{Object.keys(tournament.teams).length} チーム
        {tournament.fetchedAt ? `(${new Date(tournament.fetchedAt).toLocaleString('ja-JP')} に取得)` : '(start.gg からは未取得)'}
      </p>
      <p className="muted">
        大会かイベントのページの URL を貼ります。イベントが 1 つの大会は、大会のページの URL でも読めます。「start.ggから取得」を押すと、この URL
        を保存して、ブロックと対戦カードを読み込みます。スプレッドシートも読み直します。
      </p>
    </section>
  );
}

function SheetSettings({ settings, sheetData }: { settings: Settings; sheetData: SheetData }) {
  const [draft, setDraft] = useState<Settings['sheet'] | null>(null);
  const { error, busy, run } = useSender();
  const value = draft ?? settings.sheet;

  const load = () => {
    void run(async () => {
      const changed = value.url !== settings.sheet.url || value.sheetTitle !== settings.sheet.sheetTitle;
      await (changed ? nodecg.sendMessage('updateSettings', { sheet: value }) : nodecg.sendMessage('reloadSheet'));
      setDraft(null);
    });
  };

  return (
    <section className="section">
      <h2>スプレッドシート(チーム名と選手名)</h2>
      <div className="form">
        <label htmlFor="url">URL</label>
        <input
          id="url"
          type="url"
          placeholder="https://docs.google.com/spreadsheets/d/..."
          value={value.url}
          onChange={(e) => setDraft({ ...value, url: e.target.value })}
        />
        <label htmlFor="title">シート名</label>
        <input
          id="title"
          type="text"
          placeholder="空欄なら先頭のシート"
          value={value.sheetTitle}
          onChange={(e) => setDraft({ ...value, sheetTitle: e.target.value })}
        />
      </div>
      <div className="row">
        <button disabled={busy} onClick={load}>
          スプレッドシートを読み込み
        </button>
        {busy && <span className="muted">読み込み中</span>}
      </div>
      {error && <p className="error">{error}</p>}
      {!error && sheetData.error && <p className="error">{sheetData.error}</p>}
      {sheetData.loadedAt && sheetData.columns && (
        <p className="muted">
          {new Date(sheetData.loadedAt).toLocaleString('ja-JP')} に {sheetData.teams.length} チームを読み込みました。チーム名の列:
          「{sheetData.columns.team}」、選手名の列: {sheetData.columns.players.map((c) => `「${c}」`).join('')}
        </p>
      )}
      <p className="muted">
        「スプレッドシートを読み込み」を押すと、この URL とシート名を保存して読み込みます。シートは data/credentials/ の鍵 JSON
        のサービスアカウントで読みます。非公開のシートは、そのアカウントに閲覧者として共有してください。
      </p>
    </section>
  );
}

function TeamMatching({ tournament, sheetData }: { tournament: Tournament; sheetData: SheetData }) {
  const [showAll, setShowAll] = useState(false);
  const { error, run } = useSender();
  const teams = Object.values(tournament.teams);
  const counts = teams.reduce<Record<string, number>>((acc, team) => ({ ...acc, [team.match]: (acc[team.match] ?? 0) + 1 }), {});
  const teamEdits = useReplicant('teamEdits');
  const isEdited = (team: Team) => Boolean(teamEdits?.[team.id]);
  const visible = teams.filter((team) => showAll || team.match !== 'exact' || isEdited(team));

  const matched = matchTeams(teams, sheetData.teams, sheetData.overrides);
  const rowOf = (team: Team): number | null => {
    const index = matched[team.id]?.sheetIndex ?? null;
    return index === null ? null : sheetData.teams[index].row;
  };
  const duplicates = duplicateNames(sheetData.teams);

  const overrideValue = (team: Team): string => {
    if (!(team.id in sheetData.overrides)) return AUTO;
    const row = sheetData.overrides[team.id];
    return row === null ? NONE : String(row);
  };

  const change = (team: Team, selected: string) => {
    const command: TeamOverride =
      selected === AUTO
        ? { teamId: team.id, mode: 'auto' }
        : selected === NONE
          ? { teamId: team.id, mode: 'none' }
          : { teamId: team.id, mode: 'sheet', row: Number(selected) };
    void run(() => nodecg.sendMessage('setTeamOverride', command));
  };

  return (
    <section className="section">
      <h2>チームの対応づけ</h2>
      <p>
        {teams.length} チーム中、一致 {counts.exact ?? 0}、推定 {(counts.normalized ?? 0) + (counts.similar ?? 0)}、手動 {counts.manual ?? 0}、
        <span className={counts.none ? 'warning' : ''}>対応なし {counts.none ?? 0}</span>
      </p>
      <p className="muted">
        対応なしのチームは、start.gg のチーム名とゲーマータグで表示します。「各Station設定」で手動で修正したチームも、ここに出ます。
      </p>
      <label>
        <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> 一致したチームも表示する
      </label>
      {error && <p className="error">{error}</p>}
      {duplicates.length > 0 && (
        <p className="warning">
          シートに同じチーム名の行があります: {duplicates.map((d) => `${d.name}(${d.rows.map((row) => `${row} 行目`).join('、')})`).join('、')}
          。自動では先に出てくる行を使います。違う行を使うときは、下の表で行を指定してください。
        </p>
      )}
      {visible.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>start.gg のチーム名</th>
              <th>対応</th>
              <th>表示するチーム名</th>
              <th>シートの行</th>
              <th>シートの行を指定</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((team) => (
              <tr key={team.id}>
                <td>{team.startggName}</td>
                <td className={team.match === 'none' ? 'warning' : ''}>{MATCH_LABEL[team.match]}</td>
                <td>
                  {team.name}
                  {isEdited(team) && <span className="muted">(手動で修正)</span>}
                </td>
                <td>{rowOf(team) === null ? <span className="muted">なし</span> : `${rowOf(team)} 行目`}</td>
                <td>
                  <select value={overrideValue(team)} onChange={(e) => change(team, e.target.value)}>
                    <option value={AUTO}>自動</option>
                    <option value={NONE}>対応なしにする</option>
                    {sheetData.teams.map((sheetTeam) => (
                      <option key={sheetTeam.row} value={sheetTeam.row}>
                        {sheetTeam.row} 行目: {sheetTeam.name}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function App() {
  const settings = useReplicant('settings');
  const sheetData = useReplicant('sheetData');
  const tournament = useReplicant('tournament');
  const stations = useReplicant('stations');

  if (!settings || !sheetData || !tournament || !stations) return <p className="muted">読み込み中</p>;

  return (
    <div className="app">
      <MatchSettings settings={settings} />
      <StartggSettings settings={settings} tournament={tournament} />
      <SheetSettings settings={settings} sheetData={sheetData} />
      <TeamMatching tournament={tournament} sheetData={sheetData} />
      <ScoreReset settings={settings} stations={stations} />
    </div>
  );
}
