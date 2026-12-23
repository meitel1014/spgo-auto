import { useEffect } from 'react';
import { FitText } from '@/browser/components/FitText';
import { useReplicant } from '@/browser/hooks/useReplicant';
import { stationParam } from '@/browser/utils/stationParam';
import { winTargetOf } from '@/domain/stationState';
import { resolveStationView, type SideView } from '@/domain/view';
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
  const station = stationParam();
  const stations = useReplicant('stations');
  const tournament = useReplicant('tournament');
  const settings = useReplicant('settings');
  const finals = useReplicant('finals');

  useEffect(() => {
    if (!station) return;
    const beat = () => void nodecg.sendMessage('graphicHeartbeat', { station });
    beat();
    const id = setInterval(beat, HEARTBEAT_INTERVAL_MS);
    return () => clearInterval(id);
  }, [station]);
  const view = station
    ? resolveStationView(stations?.[String(station)], tournament, winTargetOf(settings ?? DEFAULT_SETTINGS), finals?.sets)
    : null;

  if (!view) return <div className="battle-container" />;

  return (
    <div className="battle-container">
      <FitText className="battle-match-stage" text={view.label ?? ''} />
      <div className="battle-team-names">
        <TeamName side="alpha" view={view.alpha} />
        <TeamName side="bravo" view={view.bravo} />
      </div>
      <Players side="alpha" view={view.alpha} />
      <Players side="bravo" view={view.bravo} />
    </div>
  );
}
