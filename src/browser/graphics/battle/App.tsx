import { useEffect } from 'react';
import { FitText } from '@/browser/components/FitText';
import { useReplicant } from '@/browser/hooks/useReplicant';
import { tableParam } from '@/browser/utils/tableParam';
import { winTargetOf } from '@/domain/tableState';
import { resolveTableView, type SideView } from '@/domain/view';
import { DEFAULT_SETTINGS } from '@/schemas';

const HEARTBEAT_INTERVAL_MS = 5000;

function TeamName({ side, view }: { side: 'alpha' | 'bravo'; view: SideView }) {
  return (
    <div className={`battle-team-name-wrapper team-${side}`}>
      <FitText text={view.team.name} className="battle-team-name" />
      <span className="battle-win-count">{view.wins}</span>
    </div>
  );
}

function Players({ side, view }: { side: 'alpha' | 'bravo'; view: SideView }) {
  return (
    <div className={`battle-${side}-players`}>
      {view.team.players.map((name, i) => (
        <div key={i} className="battle-player">
          {name}
        </div>
      ))}
    </div>
  );
}

export function App() {
  const table = tableParam();
  const tables = useReplicant('tables');
  const tournament = useReplicant('tournament');
  const settings = useReplicant('settings');

  useEffect(() => {
    if (!table) return;
    const beat = () => void nodecg.sendMessage('graphicHeartbeat', { table });
    beat();
    const id = setInterval(beat, HEARTBEAT_INTERVAL_MS);
    return () => clearInterval(id);
  }, [table]);
  const view = table
    ? resolveTableView(tables?.[String(table)], tournament, winTargetOf(settings ?? DEFAULT_SETTINGS))
    : null;

  if (!view) return <div className="battle-container" />;

  return (
    <div className="battle-container">
      <FitText className="battle-match-stage" text={view.blockName ? `予選 ${view.blockName}ブロック` : ''} />
      <div className="battle-team-names">
        <TeamName side="alpha" view={view.alpha} />
        <TeamName side="bravo" view={view.bravo} />
      </div>
      <Players side="alpha" view={view.alpha} />
      <Players side="bravo" view={view.bravo} />
    </div>
  );
}
