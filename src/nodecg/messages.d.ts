import type { StationCommandMessage } from '../domain/commands';
import type { SettingsPatch, TeamOverride } from '../domain/settingsCommands';
import type { TeamEditMessage } from '../domain/teamEdits';
import type { WaveCommand, WaveSelection } from '../domain/waveCommands';

export type FetchSummary = {
  blocks: number;
  teams: number;
  seededBlocks: number;
  emptyBlocks: string[];
  finalSets: number;
  skippedFinals: number;
  finalsError: string | null;
};

export type MessageMap = {
  stationCommand: { data: StationCommandMessage; result: null; error: string };
  waveCommand: { data: WaveCommand; result: WaveSelection | null; error: string };
  fetchTournament: { result: FetchSummary; error: string };
  resetScores: { result: null; error: string };
  graphicHeartbeat: { data: { station: number } };
  updateSettings: { data: SettingsPatch; result: null; error: string };
  reloadSheet: { result: null; error: string };
  setTeamOverride: { data: TeamOverride; result: null; error: string };
  editTeam: { data: TeamEditMessage; result: null; error: string };
};
