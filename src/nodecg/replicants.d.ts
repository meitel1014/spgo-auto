import type {
  Finals,
  FinalsOverrides,
  GraphicStatus,
  Settings,
  SheetData,
  StationLogs,
  Stations,
  TeamEdits,
  Tournament,
  WavePlan,
} from '../schemas';

export type ReplicantMap = {
  tournament: Tournament;
  settings: Settings;
  stations: Stations;
  stationLogs: StationLogs;
  wavePlan: WavePlan;
  graphicStatus: GraphicStatus;
  sheetData: SheetData;
  teamEdits: TeamEdits;
  finals: Finals;
  finalsOverrides: FinalsOverrides;
};
