import { afterEach, describe, it, expect, vi } from 'vitest';
import { BoardPlanSchema, LibrarySaveSchema, WidgetPresetSchema } from '@thingsvis/schema';
import { boardNodes, rowsFor } from './board';
import { editableCopy, preset } from './reuse';
import { snippet } from './model';
import { blank } from './starter';
import { widgetIcon } from './WidgetIcon';
import { BatteryCharging, Layers, Zap } from 'lucide-react';
import { usePlatformDeviceStore } from '@/lib/stores/platformDeviceStore';
import { usePlatformFieldStore } from '@/lib/stores/platformFieldStore';
import { availableFields, describeFields, registerDevices } from './context';
import { getDeviceDataSourceId } from '@/lib/embedded/platformDeviceDataSource';
import { TEMPLATE_DEVICE_ID } from '@/lib/embedded/hostDataSourcePolicy';

const register = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('@/lib/store', () => ({
  store: { getState: () => ({ dataSources: { sourceA: { data: { rpm: 1876 } } } }) },
  dataSourceManager: { getAllConfigs: () => [], registerDataSource: register },
}));
const widgetId = 'e92fa856-c845-4ad7-b2ee-b63565f4fb03';
const plan = BoardPlanSchema.parse({
  title: '机房',
  cards: [
    { kind: 'metric', title: '转速', field: 'f0', unit: 'rpm' },
    { kind: 'metric', title: '温度', value: 32 },
    { kind: 'gauge', title: '负载率', value: 80 },
    { kind: 'bar', title: '耗电量', series: [3, 2, 1] },
  ],
});
describe('model fields', () => {
  afterEach(() => {
    usePlatformDeviceStore.setState({ devices: [] });
    usePlatformFieldStore.setState({ fields: [] });
    window.history.replaceState(null, '', '/');
    vi.clearAllMocks();
  });
  it('projects metadata only and leaves existing field keys intact', () => {
    usePlatformDeviceStore.setState({
      devices: [
        {
          deviceId: 'private-id',
          deviceName: 'private-name',
          fields: [
            { id: 'temp', name: '温度', unit: '℃', type: 'number', dataType: 'telemetry' },
            { id: 'cmd', name: '开机', type: 'boolean', dataType: 'command' },
            { id: 'status', name: '运行', type: 'boolean', dataType: 'attribute' },
          ],
        },
      ],
    });
    const fields = availableFields();
    expect(describeFields(fields, ['f0', 'f2'])).toEqual([
      { key: 'f1', label: '温度', kind: 'number', unit: '℃' },
      { key: 'f3', label: '运行', kind: 'boolean', unit: '' },
      { key: 'f4', label: 'rpm', kind: 'number', unit: '' },
    ]);
    expect(fields[0]?.binding).toEqual({
      dataSourceId: getDeviceDataSourceId('private-id'),
      fieldPath: 'temp',
    });
    expect(register).not.toHaveBeenCalled();
    registerDevices(fields);
    expect(register).toHaveBeenCalledTimes(1);
  });
  it('maps device templates to the same identifier as the property panel', () => {
    window.history.replaceState(null, '', '/?mode=embedded&context=device-template');
    usePlatformFieldStore.setState({ fields: [{ id: 'pressure', name: '压力', type: 'number' }] });
    expect(availableFields()[0]?.binding.dataSourceId).toBe(
      getDeviceDataSourceId(TEMPLATE_DEVICE_ID),
    );
  });
});

describe('editable dashboards', () => {
  it('builds independent native nodes within the canvas and never binds samples', () => {
    const nodes = boardNodes(plan, availableFields(), 1440, 900);
    expect(rowsFor(plan).map((r) => r.length)).toEqual([2, 2]);
    expect(nodes.map((n) => n.type)).toEqual([
      'basic/text',
      'interaction/value-card',
      'interaction/value-card',
      'chart/echarts-gauge',
      'chart/echarts-bar',
    ]);
    expect(nodes[1]?.data?.[0]?.expression).toContain('sourceA.data.rpm');
    expect(nodes[1]?.props?.value).toBeNull();
    expect(nodes[2]?.props?.title).toContain('示例');
    expect(nodes[2]?.data).toEqual([]);
    for (const n of nodes) {
      expect(n.position.x + (n.size?.width ?? 0)).toBeLessThanOrEqual(1440);
      expect(n.position.y + (n.size?.height ?? 0)).toBeLessThanOrEqual(900);
    }
    expect(() => boardNodes(plan, [], 1440, 900)).toThrow();
  });
  it('packs narrow grid layouts and assigns unique ids', () => {
    const nodes = boardNodes(plan, availableFields(), 800, 640, 1);
    expect(nodes.every((n) => n.grid?.w === 1)).toBe(true);
    expect(new Set(nodes.map((n) => n.grid?.y)).size).toBe(nodes.length);
    expect(new Set(nodes.map((n) => n.id)).size).toBe(nodes.length);
  });
  it('rejects executable markup and widget types outside the allowlist', () => {
    for (const card of [
      { kind: 'chart/url', title: 'foo' },
      { kind: 'metric', title: '{{secret}}' },
      { kind: 'line', field: 'ds.a', title: 'foo' },
    ]) {
      expect(BoardPlanSchema.safeParse({ title: 'foo', cards: [card] }).success).toBe(false);
    }
  });
});

describe('library reuse', () => {
  it('matches existing names and keeps a manual icon through saving and copying', () => {
    const definition = { ...blank, name: '储能电池电量', icon: 'power' };
    expect(widgetIcon(definition.name)).toBe(BatteryCharging);
    expect(widgetIcon(definition.name, definition.icon)).toBe(Zap);
    expect(widgetIcon('未命名', undefined, true)).toBe(Layers);
    const item = LibrarySaveSchema.parse({ widgetId, baseVersion: 0, definition, bindings: {} });
    expect(item.definition.icon).toBe('power');
    const node = snippet({ widgetId, definition, bindings: {}, version: 1, createdAt: '' });
    const copy = editableCopy({ ...node, id: 'a', position: { x: 0, y: 0 } });
    expect(copy?.definition.icon).toBe('power');
  });

  it('keeps the instance title and data binding when copying source', () => {
    const item = {
      widgetId,
      version: 1,
      definition: blank,
      bindings: { value: { dataSourceId: 'station', fieldPath: 't' } },
      createdAt: '',
    };
    const n = snippet(item);
    const copy = editableCopy({
      ...n,
      id: 'a',
      position: { x: 0, y: 0 },
      props: { ...n.props, tv_title: '出水温度' },
    });
    expect(copy?.bindings.value).toMatchObject(item.bindings.value);
    expect(copy?.definition.fields[0]?.value).toBe('出水温度');
    expect(item.definition.fields[0]?.value).toBe('温度');
  });
  it('removes detached parents, actions and source configs from presets', () => {
    const node = {
      id: 'a',
      type: 'basic/text',
      position: { x: 1, y: 2 },
      parentId: 'old',
      events: [{ action: 'navigate' }],
    };
    const definition = preset('组合', [node, { ...node, id: 'b', parentId: 'a' }]);
    expect(definition.nodes[0]?.parentId).toBeUndefined();
    expect(definition.nodes[1]?.parentId).toBe('a');
    expect(definition.nodes[0]).not.toHaveProperty('events');
    const saved = LibrarySaveSchema.parse({
      definition: { ...definition, dataSources: [{ secret: 1 }] },
      widgetId,
      baseVersion: 0,
    });
    expect(saved.definition).not.toHaveProperty('dataSources');
    expect(WidgetPresetSchema.safeParse({ ...definition, nodes: [node, node] }).success).toBe(
      false,
    );
  });
});
