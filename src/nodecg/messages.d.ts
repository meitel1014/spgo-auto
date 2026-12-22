import type { TableCommandMessage } from '../domain/commands';
import type { WaveCommand } from '../domain/waveCommands';

export type FetchSummary = { blocks: number; teams: number; fallbackBlocks: number };

export type MessageMap = {
  tableCommand: { data: TableCommandMessage; result: null; error: string };
  waveCommand: { data: WaveCommand; result: null; error: string };
  fetchTournament: { result: FetchSummary; error: string };
  graphicHeartbeat: { data: { table: number } };
};
