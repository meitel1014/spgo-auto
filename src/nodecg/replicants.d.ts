import type { Settings, TableLogs, Tables, Tournament } from '../schemas';

export type ReplicantMap = {
  tournament: Tournament;
  settings: Settings;
  tables: Tables;
  tableLogs: TableLogs;
};
