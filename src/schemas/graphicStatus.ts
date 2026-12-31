import { z } from 'zod';

export const graphicStatusSchema = z.record(z.string(), z.boolean()).default({});

export type GraphicStatus = z.infer<typeof graphicStatusSchema>;
