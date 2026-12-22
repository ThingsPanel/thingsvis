import { describe, expect, it } from 'vitest';
import {
  OnlineWidgetSaveSchema,
  OnlineWidgetSchema,
  WidgetControlsSchema,
  NodeSchema,
} from '@thingsvis/schema';
import { PropertyResolver } from '../../../../../packages/thingsvis-ui/src/engine/PropertyResolver';
import { blank, pump } from './starter';
import { definitionOf, inputs, snippet, widgetControls } from './model';
import { documentFor, frameFor } from './runtime';

const record = {
  definition: pump,
  widgetId: '6be11949-5d88-41ee-b9eb-a78dce7168cc',
  version: 3,
  createdAt: '2026-12-22',
  bindings: { speed: { dataSourceId: 'pump', fieldPath: 'rpm' } },
};

describe('online widget snapshots', () => {
  it('builds ordinary panel controls and keeps each saved revision self-contained', () => {
    const node = snippet(record);
    expect(NodeSchema.safeParse({ ...node, id: 'one', position: { x: 1, y: 2 } }).success).toBe(
      true,
    );
    expect(node.props.tvRevision).toBe(3);
    expect(definitionOf(node.props.tvSnapshot)).toEqual(OnlineWidgetSchema.parse(pump));
    expect(definitionOf('%broken')).toBeNull();
    const controls = WidgetControlsSchema.parse(widgetControls(pump));
    expect(controls.groups[0]?.fields.find((f) => f.path === 'tv_speed')?.binding?.enabled).toBe(
      true,
    );
    expect(controls.groups[0]?.fields.find((f) => f.path === 'tv_title')?.binding).toBeUndefined();
  });
  it('rejects duplicate and unsafe fields, incompatible values, orphan fields and excessive code', () => {
    const field = blank.fields[0];
    if (!field) throw Error('Missing fixture');
    for (const fields of [
      [field, field],
      [{ ...field, key: 'constructor' }],
      [{ ...field, key: 'p.x' }],
      [{ ...field, value: 2 }],
    ]) {
      expect(OnlineWidgetSchema.safeParse({ ...blank, fields }).success).toBe(false);
    }
    expect(OnlineWidgetSchema.safeParse({ ...blank, source: '   ' }).success).toBe(false);
    expect(OnlineWidgetSchema.safeParse({ ...blank, source: 'a'.repeat(50001) }).success).toBe(
      false,
    );
    expect(
      OnlineWidgetSaveSchema.safeParse({ ...record, baseVersion: 0, definition: blank }).success,
    ).toBe(false);
    expect(OnlineWidgetSaveSchema.safeParse({ ...record, baseVersion: 0 }).success).toBe(true);
  });
  it('passes only declared values, keeps template text literal and clears missing bindings', () => {
    const node = snippet(record);
    const state = {
      id: 'one',
      visible: true,
      locked: false,
      schemaRef: {
        ...node,
        id: 'one',
        position: { x: 1, y: 2 },
        props: { ...node.props, tv_title: '{{ var.secret }}', tv_speed: 1450 },
      },
    };
    const resolve = (sources: Record<string, unknown>) =>
      inputs(pump, PropertyResolver.resolve(state, sources, { secret: 'unrelated' }));
    expect(resolve({ pump: { data: { rpm: 1876 } } })).toMatchObject({
      title: '{{ var.secret }}',
      speed: 1876,
    });
    expect(resolve({}).speed).toBeNull();
    expect(resolve({})).not.toHaveProperty('tvSnapshot');
    expect(inputs(pump, { tv_history: [{ value: 12 }, { value: 25 }] }).history).toEqual([12, 25]);
  });
  it('isolates display content and strips active markup', async () => {
    const frame = document.createElement('iframe');
    frameFor(frame);
    expect(frame.getAttribute('sandbox')).toBe('');
    const html = await documentFor(
      '<meta http-equiv="refresh"><script>alert(1)</script><div onclick="x()">OK</div>',
    );
    expect(html).toContain("default-src 'none'");
    expect(html).toContain('<div>OK</div>');
    expect(html).not.toMatch(/onclick|<script|refresh/);
  });
});
