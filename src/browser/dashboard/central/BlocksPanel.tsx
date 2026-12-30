import type { WaveCommand } from '@/domain/waveCommands';
import { isReflected, unassignedBlocks } from '@/domain/waves';
import type { Block, Stations, Tournament, WavePlan } from '@/schemas';

function blockLabel(tournament: Tournament, block: Block): string {
  const names = block.teamIds.map((id) => tournament.teams[id]?.name ?? id).join('、');
  return `ブロック ${block.name}(${names})`;
}

export function BlocksPanel(props: {
  waveIndex: number;
  plan: WavePlan;
  stationNumbers: number[];
  tournament: Tournament;
  stations: Stations;
  send: (command: WaveCommand) => void;
}) {
  const { waveIndex, plan, stationNumbers, tournament, stations, send } = props;
  const wave = plan.waves[waveIndex];
  const leftover = unassignedBlocks(plan.waves, tournament.blocks);

  return (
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
          {stationNumbers.map((n) => (
            <tr key={n}>
              <td className="number">{n}</td>
              <td>
                <select
                  value={wave.assignments[String(n)] ?? ''}
                  onChange={(e) => send({ type: 'setAssignment', wave: waveIndex, station: n, blockId: e.target.value || null })}
                >
                  <option value="">割り当てなし</option>
                  {tournament.blocks.map((block) => (
                    <option key={block.id} value={block.id}>
                      {blockLabel(tournament, block)}
                    </option>
                  ))}
                </select>
              </td>
              <td>{isReflected(wave, n, stations[String(n)]) ? <span className="ok">反映済み</span> : <span className="muted">未反映</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {leftover.length > 0 && (
        <p className="muted">どの WAVE にも割り当てていないブロック: {leftover.map((b) => b.name).join('、')}</p>
      )}
    </>
  );
}
