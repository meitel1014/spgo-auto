import { z } from 'zod';

export const graphicStatusSchema = z.record(z.boolean()).default({});

export type GraphicStatus = z.infer<typeof graphicStatusSchema>;
