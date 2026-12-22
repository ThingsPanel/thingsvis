import {
  WidgetPresetSchema,
  type NodeSchemaType,
  type OnlineWidgetRecord,
  type LibraryRecord,
} from '@thingsvis/schema';
import { definitionOf, ONLINE_TYPE, propKey } from './model';
import { parseFieldBindingExpression } from '../RightPanel/bindingStorage';
import type { Draft } from './Inspector';

export function isSource(r: LibraryRecord): r is OnlineWidgetRecord {
  return 'source' in r.definition;
}
export function duplicate({ definition, bindings }: Draft): Draft {
  return { definition: { ...definition, name: definition.name.slice(0, 59) + ' 副本' }, bindings };
}
export function editableCopy(node: NodeSchemaType): Draft | null {
  const d = node.type === ONLINE_TYPE ? definitionOf(node.props?.tvSnapshot) : null;
  if (!d) return null;
  const bindings: Draft['bindings'] = {};
  for (const field of d.fields) {
    const key = propKey(field.key);
    const entry = node.data?.find((b) => b.targetProp === key);
    if (entry) {
      const binding = parseFieldBindingExpression(entry.expression);
      if (!binding) return null;
      bindings[field.key] = {
        ...binding,
        transform: entry.transform,
        historyConfig: entry.historyConfig,
      };
    } else {
      const v = node.props?.[key];
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') field.value = v;
    }
  }
  if (node.size) {
    d.width = Math.max(48, Math.min(4096, Math.round(node.size.width)));
    d.height = Math.max(48, Math.min(4096, Math.round(node.size.height)));
  }
  return duplicate({ definition: d, bindings });
}

export function preset(name: string, nodes: NodeSchemaType[]) {
  const ids = new Set(nodes.map((n) => n.id));
  return WidgetPresetSchema.parse({
    name,
    nodes: nodes.map((n) => ({
      ...n,
      parentId: n.parentId && ids.has(n.parentId) ? n.parentId : undefined,
    })),
  });
}
