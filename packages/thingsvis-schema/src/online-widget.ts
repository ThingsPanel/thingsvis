import { z } from 'zod';
import { NodeSchema } from './node-schema';

const field = z
  .object({
    key: z
      .string()
      .regex(/^[A-Za-z][A-Za-z0-9_]{0,47}$/)
      .refine((k) => !(k in Object.prototype) && k !== 'prototype'),
    label: z.string().trim().min(1).max(64),
    kind: z.enum(['number', 'string', 'boolean', 'color']),
    value: z.union([z.string().max(1024), z.number().finite(), z.boolean()]),
    bind: z.boolean(),
  })
  .refine(
    (f) =>
      f.kind === 'color' ? /^#[a-f0-9]{6}$/i.test(String(f.value)) : typeof f.value === f.kind,
    '属性值与类型不匹配',
  );

const widgetIcon = z
  .string()
  .regex(/^[a-z][a-z0-9-]{0,31}$/)
  .optional();

export const OnlineWidgetSchema = z.object({
  name: z.string().trim().min(1).max(64),
  icon: widgetIcon,
  width: z.number().int().min(48).max(4096),
  height: z.number().int().min(48).max(4096),
  fields: z
    .array(field)
    .max(48)
    .refine((fs) => new Set(fs.map((f) => f.key)).size === fs.length, '属性名重复'),
  source: z.string().trim().min(1).max(50000),
});
export const OnlineWidgetSaveSchema = z
  .object({
    widgetId: z.string().uuid(),
    baseVersion: z.number().int().min(0).max(2147483646),
    definition: OnlineWidgetSchema,
    // Field selections are user-owned metadata. They never go to the model or the VM.
    bindings: z
      .record(
        z.string().regex(/^[A-Za-z]\w{0,47}$/),
        z.object({
          dataSourceId: z.string().min(1).max(256),
          fieldPath: z.string().min(1).max(512),
          transform: z.string().max(8192).optional(),
          historyConfig: z.object({ timeRange: z.string().max(50) }).optional(),
        }),
      )
      .default({}),
  })
  .refine(
    (v) =>
      Object.keys(v.bindings).every((k) => v.definition.fields.some((f) => f.bind && f.key === k)),
    '绑定目标无效',
  );
export type OnlineWidget = z.infer<typeof OnlineWidgetSchema>;
export type OnlineWidgetSave = z.infer<typeof OnlineWidgetSaveSchema>;
export type OnlineWidgetRecord = Omit<OnlineWidgetSave, 'baseVersion'> & {
  version: number;
  createdAt: string;
};

// A preset contains editable canvas nodes, never the project's data-source configuration.
export const WidgetPresetSchema = z.object({
  name: z.string().trim().min(1).max(64),
  icon: widgetIcon,
  nodes: z
    .array(NodeSchema.omit({ events: true }))
    .min(1)
    .max(64)
    .refine(
      (nodes) =>
        new Set(nodes.map((n) => n.id)).size === nodes.length &&
        nodes.every(
          (n) => n.id && n.type && (!n.parentId || nodes.some((p) => p.id === n.parentId)),
        ) &&
        JSON.stringify(nodes).length <= 600000,
    ),
});
export const LibrarySaveSchema = z.union([
  OnlineWidgetSaveSchema,
  z.object({
    widgetId: z.string().uuid(),
    baseVersion: z.number().int().min(0).max(2147483646),
    definition: WidgetPresetSchema,
    bindings: z.object({}).default({}),
  }),
]);
export type LibrarySave = z.infer<typeof LibrarySaveSchema>;
export type LibraryRecord = Omit<LibrarySave, 'baseVersion'> & {
  version: number;
  createdAt: string;
};

// Model output is a layout proposal. No JS, expressions, widget URLs or node props.
const caption = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[^{}<>]+$/);
export const BoardPlanSchema = z.object({
  title: caption,
  cards: z
    .array(
      z.object({
        kind: z.enum(['metric', 'gauge', 'line', 'bar']),
        title: caption,
        unit: z
          .string()
          .max(16)
          .regex(/^[^{}<>]*$/)
          .default(''),
        field: z
          .string()
          .regex(/^f\d+$/)
          .nullish(),
        value: z.number().finite().default(0),
        max: z.number().finite().positive().optional(),
        series: z.array(z.number().finite()).max(32).optional(),
      }),
    )
    .min(1)
    .max(12),
});
export type BoardPlan = z.infer<typeof BoardPlanSchema>;
