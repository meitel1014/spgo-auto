import { z } from 'zod';

export const logSourceSchema = z.enum(['table', 'dashboard', 'detection', 'auto', 'wave']);

export const logEntrySchema = z.object({
  at: z.number(),
  source: logSourceSchema,
  message: z.string(),
});

export const tableLogsSchema = z.record(z.array(logEntrySchema)).default({});

export type LogSource = z.infer<typeof logSourceSchema>;
export type LogEntry = z.infer<typeof logEntrySchema>;
export type TableLogs = z.infer<typeof tableLogsSchema>;
