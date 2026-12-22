import type { TableCommandMessage } from '../domain/commands';

export type MessageMap = {
  tableCommand: { data: TableCommandMessage; result: null; error: string };
};
