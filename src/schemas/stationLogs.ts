import { z } from 'zod';

export const logSourceSchema = z.enum(['station', 'dashboard', 'detection', 'auto', 'wave']);

export const logEntrySchema = z.object({
  at: z.number(),
  source: logSourceSchema,
  message: z.string(),
  ignored: z.boolean().optional(),
});

export const stationLogsSchema = z.record(z.string(), z.array(logEntrySchema)).default({});

export type LogSource = z.infer<typeof logSourceSchema>;
export type LogEntry = z.infer<typeof logEntrySchema>;
export type StationLogs = z.infer<typeof stationLogsSchema>;
