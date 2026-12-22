import type { GraphicStatus, Settings, SheetData, StationLogs, Stations, Tournament, WavePlan } from '../schemas';

export type ReplicantMap = {
  tournament: Tournament;
  settings: Settings;
  stations: Stations;
  stationLogs: StationLogs;
  wavePlan: WavePlan;
  graphicStatus: GraphicStatus;
  sheetData: SheetData;
};
