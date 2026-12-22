import {
  OnlineWidgetSchema,
  type OnlineWidget,
  type OnlineWidgetRecord,
  type WidgetControls,
} from '@thingsvis/schema';
import { makeFieldBindingExpression } from '../RightPanel/bindingStorage';

export const ONLINE_TYPE = 'custom/online';
export const propKey = (key: string) => 'tv_' + key;
export function definitionOf(snapshot: unknown) {
  if (typeof snapshot !== 'string' || snapshot.length > 800000) return null;
  try {
    return OnlineWidgetSchema.parse(JSON.parse(decodeURIComponent(snapshot)));
  } catch {
    return null;
  }
}

export function widgetControls(def: OnlineWidget): WidgetControls {
  return {
    groups: [
      {
        id: 'online',
        label: def.name,
        fields: def.fields.map((f) => ({
          path: propKey(f.key),
          kind: f.kind,
          label: f.label,
          default: f.value,
          ...(f.bind
            ? {
                binding: {
                  enabled: true,
                  modes: ['static', 'field', 'expr'] as ('static' | 'field' | 'expr')[],
                },
              }
            : {}),
        })),
      },
    ],
  };
}

export function snapshotBindings(bindings: OnlineWidgetRecord['bindings']) {
  return Object.entries(bindings)
    .filter(([, b]) => b.fieldPath)
    .map(([key, b]) => ({
      targetProp: propKey(key),
      expression: makeFieldBindingExpression(b),
      ...(b.transform ? { transform: b.transform } : {}),
      ...(b.historyConfig ? { historyConfig: b.historyConfig } : {}),
    }));
}
export function snippet(record: OnlineWidgetRecord) {
  const { definition: d, bindings } = record;
  return {
    type: ONLINE_TYPE,
    name: d.name,
    size: { width: d.width, height: d.height },
    props: {
      // Keep code opaque to the host template resolver, including nested {{ ... }}.
      tvSnapshot: encodeURIComponent(JSON.stringify(d)),
      tvId: record.widgetId,
      tvRevision: record.version,
      ...Object.fromEntries(
        d.fields.map((f) => [propKey(f.key), bindings[f.key] ? null : f.value]),
      ),
    },
    data: snapshotBindings(bindings),
  };
}

export function inputs(def: OnlineWidget, props?: Record<string, unknown>) {
  return Object.fromEntries(
    def.fields.map((f) => {
      const v = props ? props[propKey(f.key)] : f.value;
      if (Array.isArray(v))
        return [
          f.key,
          v.slice(-500).map((point) => {
            const n = point?.value ?? point;
            return typeof n === 'number' || typeof n === 'boolean'
              ? n
              : typeof n === 'string'
                ? n.slice(0, 128)
                : null;
          }),
        ];
      return [
        f.key,
        typeof v === 'number' || typeof v === 'boolean'
          ? v
          : typeof v === 'string'
            ? v.slice(0, 4096)
            : null,
      ];
    }),
  );
}
