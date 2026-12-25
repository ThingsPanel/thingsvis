import { z } from 'zod';

export const PropsSchema = z.object({
  outlined: z.boolean().optional(),
  level: z.union([z.string(), z.number(), z.boolean()]).nullish().default('unknown'),
  active: z.union([z.boolean(), z.number(), z.string()]).nullish(),
  useAlarmStatus: z.boolean().default(false),
  useLatest: z.boolean().default(false),
  criticalColor: z.string().default('#dc2626'),
  activeColor: z.string().default('#dc2626'),
  warningColor: z.string().default('#eab308'),
  infoColor: z.string().default('#eab308'),
  normalColor: z.string().default('#16a34a'),
  unknownColor: z.string().default('#94a3b8'),
  latestCriticalColor: z.string().default('#dc2626'),
  latestWarningColor: z.string().default('#eab308'),
  latestInfoColor: z.string().default('#eab308'),
  noHistoryColor: z.string().default('#94a3b8'),
  latestUnknownColor: z.string().default('#94a3b8'),
});

export type Props = z.infer<typeof PropsSchema>;
