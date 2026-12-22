import type { GraphicStatus, Settings, SheetData, TableLogs, Tables, Tournament, WavePlan } from '../schemas';

export type ReplicantMap = {
  tournament: Tournament;
  settings: Settings;
  tables: Tables;
  tableLogs: TableLogs;
  wavePlan: WavePlan;
  graphicStatus: GraphicStatus;
  sheetData: SheetData;
};
