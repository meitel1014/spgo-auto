import './CardPanel.css';
import type { KeyboardEvent } from 'react';
import { useReplicant } from '@/browser/hooks/useReplicant';
import { untilDisconnected } from '@/browser/utils/untilDisconnected';
import type { Side, StationCommand, StationCommandMessage } from '@/domain/commands';
import { PLAYER_SLOTS, type TeamFieldEdit } from '@/domain/teamEdits';
import type { SideView, StationView } from '@/domain/view';

type Target = { side: Side; field: 'name' } | { side: Side; field: 'player'; index: number };

export type Editing = { target: Target; draft: string };

const SIDES: Side[] = ['alpha', 'bravo'];
const SIDE_LABEL: Record<Side, string> = { alpha: 'アルファ', bravo: 'ブラボー' };

function sameTarget(a: Target, b: Target): boolean {
  if (a.side !== b.side || a.field !== b.field) return false;
  return a.field === 'name' || (b.field === 'player' && a.index === b.index);
}

export function CardPanel(props: {
  station: number;
  source: StationCommandMessage['source'];
  view: StationView;
  winTarget: number;
  editing: Editing | null;
  onEdit: (editing: Editing | null) => void;
  send: (command: StationCommand) => void;
  onError: (message: string) => void;
}) {
  const { station, source, view, winTarget, editing, onEdit, send, onError } = props;
  const teamEdits = useReplicant('teamEdits');

  const sideView = (side: Side): SideView => (side === 'alpha' ? view.alpha : view.bravo);

  const submit = (side: Side, edit: TeamFieldEdit) => {
    onEdit(null);
    onError('');
    untilDisconnected(nodecg.sendMessage('editTeam', { station, source, teamId: sideView(side).team.id, edit })).catch((e: unknown) =>
      onError(e instanceof Error ? e.message : String(e)),
    );
  };

  const toEdit = (target: Target, value: string | null): TeamFieldEdit =>
    target.field === 'name' ? { field: 'name', value } : { field: 'player', index: target.index, value };

  const save = ({ target, draft }: Editing, current: string) => {
    const value = draft.trim();
    if (value !== current) submit(target.side, toEdit(target, value));
    else onEdit(null);
  };

  const cells = (side: Side, label: string, target: Target, current: string, edited: boolean) => {
    const active = editing && sameTarget(editing.target, target) ? editing : null;
    const onKeyDown = (e: KeyboardEvent) => {
      // Safari では、変換を確定する Enter が isComposing にならず、keyCode 229 で届く
      if (!active || e.nativeEvent.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter') save(active, current);
      if (e.key === 'Escape') onEdit(null);
    };
    return (
      <>
        <th className="card-row-label">{label}</th>
        <td>
          {active ? (
            <input
              className="edit-input"
              value={active.draft}
              onChange={(e) => onEdit({ target, draft: e.target.value })}
              onKeyDown={onKeyDown}
              autoFocus
            />
          ) : (
            <span className="field-value">
              {current || <span className="muted">(空欄)</span>}
              {edited && <span className="field-edited">手動</span>}
            </span>
          )}
        </td>
        <td className="action-cell">
          {active ? (
            <>
              <button className="btn-sm btn-save" onClick={() => save(active, current)}>
                保存
              </button>
              <button className="btn-sm btn-cancel" onClick={() => onEdit(null)}>
                取消
              </button>
            </>
          ) : (
            <>
              {edited && (
                <button className="btn-sm btn-revert" onClick={() => submit(side, toEdit(target, null))}>
                  戻す
                </button>
              )}
              <button className="btn-sm btn-edit" onClick={() => onEdit({ target, draft: current })}>
                編集
              </button>
            </>
          )}
        </td>
      </>
    );
  };

  const row = (key: string, render: (side: Side) => React.ReactNode) => (
    <tr key={key}>
      {render('alpha')}
      <td className="card-spacer" />
      {render('bravo')}
    </tr>
  );

  return (
    <table className="card-table">
      <colgroup>
        {SIDES.map((side, i) => (
          <SideColumns key={side} spacer={i === 0} />
        ))}
      </colgroup>
      <thead>
        <tr>
          <th colSpan={3} className="card-header alpha">
            {SIDE_LABEL.alpha} <small>{view.alpha.team.startggName}</small>
          </th>
          <th className="card-spacer" />
          <th colSpan={3} className="card-header bravo">
            {SIDE_LABEL.bravo} <small>{view.bravo.team.startggName}</small>
          </th>
        </tr>
      </thead>
      <tbody>
        {row('name', (side) => {
          const { team } = sideView(side);
          return cells(side, 'チーム名', { side, field: 'name' }, team.name, Boolean(teamEdits?.[team.id]?.name));
        })}
        {Array.from({ length: PLAYER_SLOTS }, (_, index) =>
          row(`player-${index}`, (side) => {
            const { team } = sideView(side);
            const edited = Boolean(teamEdits?.[team.id]?.players[index]);
            return cells(side, `プレイヤー${index + 1}`, { side, field: 'player', index }, team.players[index] ?? '', edited);
          }),
        )}
        {row('wins', (side) => {
          const { wins } = sideView(side);
          return (
            <>
              <th className="card-row-label">本数</th>
              <td colSpan={2}>
                <div className="win-stepper">
                  <button className="btn-sm btn-win" onClick={() => send({ type: 'adjustWin', side, delta: -1 })} disabled={wins <= 0}>
                    −
                  </button>
                  <span className="win-count">{wins}</span>
                  <button className="btn-sm btn-win" onClick={() => send({ type: 'adjustWin', side, delta: 1 })} disabled={wins >= winTarget}>
                    ＋
                  </button>
                </div>
              </td>
            </>
          );
        })}
      </tbody>
    </table>
  );
}

function SideColumns({ spacer }: { spacer: boolean }) {
  return (
    <>
      <col className="card-col-label" />
      <col />
      <col className="card-col-action" />
      {spacer && <col className="card-col-spacer" />}
    </>
  );
}
