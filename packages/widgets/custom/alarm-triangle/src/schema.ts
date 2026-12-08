import { z } from 'zod';

export const PropsSchema = z.object({
  level: z.string().default('unknown'),
  criticalColor: z.string().default('#dc2626'),
  warningColor: z.string().default('#eab308'),
  normalColor: z.string().default('#16a34a'),
});

export type Props = z.infer<typeof PropsSchema>;
