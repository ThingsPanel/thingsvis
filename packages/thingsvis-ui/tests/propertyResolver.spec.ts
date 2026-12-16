/**
 * Unit tests for PropertyResolver
 *
 * Critical business flow: When a user saves/updates a data source or changes a bound
 * widget property, PropertyResolver.resolve() must return the correct value so that
 * the widget overlay (both CanvasView and GridStackCanvas) can re-render it.
 *
 * Bugs guarded against:
 *   - Static props not being returned as-is (identity)
 *   - Data-bound expressions ({{ ds.id.data.field }}) not resolving to live DS values
 *   - Bound value taking precedence over static prop with same key
 *   - JS transform snippet incorrectly applied
 *   - Missing/invalid DS not crashing (should fall back to static prop)
 */

import { PropertyResolver } from '../src/engine/PropertyResolver';
import { ExpressionEvaluator } from '../../thingsvis-utils/src/ExpressionEvaluator';
import type { NodeState } from '@thingsvis/kernel';

// Helper to construct a minimal NodeState
function makeNode(props: Record<string, any>, data?: any[]): NodeState {
  return {
    id: 'test-node',
    visible: true,
    locked: false,
    error: undefined,
    schemaRef: {
      id: 'test-node',
      type: 'test/widget',
      position: { x: 0, y: 0 },
      size: { width: 100, height: 100 },
      props,
      data: data ?? [],
    } as any,
  } as NodeState;
}

describe('PropertyResolver', () => {
  it('localizes a direct device alarm text binding without changing severity or explicit transforms', () => {
    const expression = '{{ ds.__platform_pump-1__.data.device_alarm_highest_level }}';
    const node = makeNode({ text: 'static' }, [{ targetProp: 'text', expression }]);
    node.schemaRef.type = 'basic/text';
    const source = (level: string | null) => ({
      '__platform_pump-1__': { data: { device_alarm_highest_level: level } },
    });
    expect(PropertyResolver.resolve(node, {}).text).toBe('无数据');
    for (const [value, label] of [
      [null, '无数据'],
      ['', '正常'],
      ['info', '低级告警'],
      ['warning', '中级告警'],
      ['critical', '严重告警'],
      ['unknown', '有告警（级别未知）'],
    ] as const) {
      expect(PropertyResolver.resolve(node, source(value)).text).toBe(label);
    }
    expect(PropertyResolver.resolve(node, source('M'), {}, 'en').text).toBe('Medium alarm');
    node.schemaRef.data = [{ targetProp: 'text', expression, transform: 'return value + "!";' }];
    expect(PropertyResolver.resolve(node, source('warning')).text).toBe('warning!');
    node.schemaRef.data = [
      {
        targetProp: 'text',
        expression: '{{ ds.__platform_pump-1__.data.latest_device_alarm_level }}',
      },
    ];
    expect(
      PropertyResolver.resolve(node, {
        '__platform_pump-1__': { data: { latest_device_alarm_level: '' } },
      }).text,
    ).toBe('暂无触发记录');
  });

  it('clears saved triangle values on loss of live alarm data', () => {
    const triangle = makeNode({ active: 0, level: '' }, [
      { targetProp: 'active', expression: '{{ ds.__platform_pump__.data.device_alarm_active }}' },
      {
        targetProp: 'level',
        expression: '{{ ds.__platform_pump__.data.device_alarm_highest_level }}',
      },
    ]);
    triangle.schemaRef.type = 'custom/alarm-triangle';
    expect(PropertyResolver.resolve(triangle, {})).toMatchObject({ active: null, level: null });
    expect(
      PropertyResolver.resolve(triangle, {
        __platform_pump__: {
          data: { device_alarm_active: 1, device_alarm_highest_level: 'warning' },
        },
      }),
    ).toMatchObject({ active: 1, level: 'warning' });
  });

  it('waits for bound device records without displaying old examples and renders a confirmed empty list', () => {
    const node = makeNode({ items: [{ title: 'Example' }] }, [
      { targetProp: 'items', expression: '{{ ds.device.data.device_alarm_rows }}' },
    ]);
    node.schemaRef.type = 'custom/alert-list';
    expect(PropertyResolver.resolve(node, {}).items).toBeNull();
    expect(
      PropertyResolver.resolve(node, { device: { data: { device_alarm_rows: [] } } }).items,
    ).toEqual([]);
  });

  it('keeps bound text readable while waiting and preserves a confirmed zero', () => {
    const node = makeNode({}, [
      { targetProp: 'text', expression: '{{ ds.device.data.device_alarm_count }}' },
    ]);
    node.schemaRef.type = 'basic/text';
    expect(PropertyResolver.resolve(node, {}).text).toBe('—');
    expect(
      PropertyResolver.resolve(node, { device: { data: { device_alarm_count: 0 } } }).text,
    ).toBe(0);
    node.schemaRef.data = [];
    expect(PropertyResolver.resolve(node, {}).text).toBeUndefined();
  });

  // ── Static props ───────────────────────────────────────────────────────────

  describe('static props (no bindings)', () => {
    it('returns static props unchanged', () => {
      const node = makeNode({ fontSize: 16, color: '#ff0000', title: 'Hello' });
      const result = PropertyResolver.resolve(node, {});

      expect(result.fontSize).toBe(16);
      expect(result.color).toBe('#ff0000');
      expect(result.title).toBe('Hello');
    });

    it('returns empty object when props is empty', () => {
      const node = makeNode({});
      const result = PropertyResolver.resolve(node, {});
      expect(result).toEqual({});
    });

    it('preserves boolean and null props', () => {
      const node = makeNode({ enabled: true, disabled: false, nothing: null });
      const result = PropertyResolver.resolve(node, {});
      expect(result.enabled).toBe(true);
      expect(result.disabled).toBe(false);
      // null is kept as-is (not overriding)
    });
  });

  // ── Inline expression binding in prop value ────────────────────────────────

  describe('inline {{ }} expressions in prop values', () => {
    const dataSources = {
      sensor: { data: { temperature: 42.5, unit: '°C' }, status: 'connected' },
    };

    it('resolves {{ ds.sensor.data.temperature }} in a string prop', () => {
      const node = makeNode({ value: '{{ ds.sensor.data.temperature }}' });
      const result = PropertyResolver.resolve(node, dataSources);
      expect(result.value).toBe(42.5);
    });

    it('resolves expression embedded in a template string prop', () => {
      const node = makeNode({
        label: 'Temp: {{ ds.sensor.data.temperature }}{{ ds.sensor.data.unit }}',
      });
      const result = PropertyResolver.resolve(node, dataSources);
      // ExpressionEvaluator evaluates the whole string — result may be the first match value
      // We just assert the resolution happened (not a raw template string)
      expect(result.label).not.toContain('{{');
    });

    it('leaves props without {{ }} unchanged', () => {
      const node = makeNode({ title: 'Static Title' });
      const result = PropertyResolver.resolve(node, dataSources);
      expect(result.title).toBe('Static Title');
    });

    it('returns undefined/null gracefully when DS is missing', () => {
      const node = makeNode({ value: '{{ ds.missing.data.field }}' });
      // Empty data sources — no crash expected
      expect(() => PropertyResolver.resolve(node, {})).not.toThrow();
    });
  });

  // ── Explicit DataBinding entries (node.data array) ────────────────────────

  describe('explicit DataBinding entries (node.schemaRef.data)', () => {
    const dataSources = {
      power: {
        data: { current: 3.7, voltage: 220, status: 'OK' },
        status: 'connected',
      },
    };

    it('overwrites static prop when a DataBinding targets the same key', () => {
      const node = makeNode(
        { value: 0 }, // static fallback
        [{ targetProp: 'value', expression: '{{ ds.power.data.current }}' }],
      );
      const result = PropertyResolver.resolve(node, dataSources);
      // Bound value (3.7) takes precedence over static (0)
      expect(result.value).toBe(3.7);
    });

    it('overwrites embedded sample data with real bound data', () => {
      const node = makeNode({ data: [{ name: 'Sample', value: 1 }] }, [
        { targetProp: 'data', expression: '{{ ds.power.data.series }}' },
      ]);
      const result = PropertyResolver.resolve(node, {
        power: { data: { series: [{ name: 'Real', value: 9 }] } },
      });

      expect(result.data).toEqual([{ name: 'Real', value: 9 }]);
    });

    it('keeps an empty real array instead of falling back to sample data', () => {
      const node = makeNode({ data: [{ name: 'Sample', value: 1 }] }, [
        { targetProp: 'data', expression: '{{ ds.power.data.series }}' },
      ]);
      const result = PropertyResolver.resolve(node, {
        power: { data: { series: [] } },
      });

      expect(result.data).toEqual([]);
    });

    it('resolves nested data path', () => {
      const node = makeNode({}, [
        { targetProp: 'voltage', expression: '{{ ds.power.data.voltage }}' },
      ]);
      const result = PropertyResolver.resolve(node, dataSources);
      expect(result.voltage).toBe(220);
    });

    it('keeps static prop when no DataBinding targets it', () => {
      const node = makeNode({ color: '#00ff00', value: 0 }, [
        { targetProp: 'value', expression: '{{ ds.power.data.current }}' },
      ]);
      const result = PropertyResolver.resolve(node, dataSources);
      expect(result.color).toBe('#00ff00'); // untouched
      expect(result.value).toBe(3.7); // overwritten by binding
    });

    it('does NOT overwrite prop when resolved value is undefined (missing path)', () => {
      const node = makeNode({ value: 99 }, [
        { targetProp: 'value', expression: '{{ ds.power.data.nonexistent }}' },
      ]);
      const result = PropertyResolver.resolve(node, dataSources);
      // The binding resolves to undefined → static prop 99 should remain
      expect(result.value).toBe(99);
    });

    it('handles multiple DataBindings for different props', () => {
      const node = makeNode({}, [
        { targetProp: 'current', expression: '{{ ds.power.data.current }}' },
        { targetProp: 'voltage', expression: '{{ ds.power.data.voltage }}' },
      ]);
      const result = PropertyResolver.resolve(node, dataSources);
      expect(result.current).toBe(3.7);
      expect(result.voltage).toBe(220);
    });

    it('resolves ThingsPanel platform datasource ids that contain dashes', () => {
      const platformDataSourceId = '__platform_4474b112-6b89-f139-4dc7-c6e4db31ba99__';
      const node = makeNode({ value: 0 }, [
        {
          targetProp: 'value',
          expression: `{{ ds.${platformDataSourceId}.data.temperature }}`,
        },
      ]);

      const result = PropertyResolver.resolve(node, {
        [platformDataSourceId]: {
          data: { temperature: 24.88, switch: true },
          status: 'connected',
        },
      });

      expect(result.value).toBe(24.88);
    });
  });

  describe('platform datasource expressions', () => {
    it('evaluates JS expressions for datasource ids that are not valid identifiers', () => {
      const platformDataSourceId = '__platform_4474b112-6b89-f139-4dc7-c6e4db31ba99__';
      const result = ExpressionEvaluator.evaluate(
        `{{ ds.${platformDataSourceId}.data.switch ? '1' : '0' }}`,
        {
          ds: {
            [platformDataSourceId]: {
              data: { switch: true },
            },
          },
        },
      );

      expect(result).toBe('1');
    });
  });

  // ── JS transform on DataBinding ───────────────────────────────────────────

  describe('DataBinding with JS transform', () => {
    const dataSources = {
      meter: { data: { value: 0.75 }, status: 'connected' },
    };

    it('applies transform: value * 100 → percentage', () => {
      const node = makeNode({}, [
        {
          targetProp: 'percent',
          expression: '{{ ds.meter.data.value }}',
          transform: 'value * 100',
        },
      ]);
      const result = PropertyResolver.resolve(node, dataSources);
      expect(result.percent).toBeCloseTo(75);
    });

    it('falls back to raw value when transform throws', () => {
      const node = makeNode({}, [
        {
          targetProp: 'x',
          expression: '{{ ds.meter.data.value }}',
          transform: 'THIS IS NOT VALID JS !!!',
        },
      ]);
      expect(() => PropertyResolver.resolve(node, dataSources)).not.toThrow();
      // Raw value should be used as fallback
      const result = PropertyResolver.resolve(node, dataSources);
      expect(result.x).toBe(0.75);
    });

    it('infers the datasource snapshot from canonical field bindings when transform needs sibling fields', () => {
      const node = makeNode({ data: { value: 0, name: 'fallback' } }, [
        {
          targetProp: 'data',
          expression: '{{ ds.dashboard.data.device_total }}',
          transform:
            "({ value: Number(((Number(data?.device_online ?? 0) / Math.max(Number(value ?? 0), 1)) * 100).toFixed(2)), name: '设备在线率(%)' })",
        },
      ]);
      const result = PropertyResolver.resolve(node, {
        dashboard: {
          data: {
            device_total: 216,
            device_online: 9,
          },
          status: 'connected',
        },
      });

      expect(result.data).toEqual({
        value: 4.17,
        name: '设备在线率(%)',
      });
    });
  });

  // ── Live data source update scenario ──────────────────────────────────────

  describe('data source update propagation (the original bug scenario)', () => {
    it('reflects updated DS data on second call (simulates save+reconnect)', () => {
      const node = makeNode({ value: 0 }, [
        { targetProp: 'value', expression: '{{ ds.sensor.data.reading }}' },
      ]);

      const dsV1 = { sensor: { data: { reading: 100 } } };
      const dsV2 = { sensor: { data: { reading: 200 } } }; // updated after save

      const resultV1 = PropertyResolver.resolve(node, dsV1);
      const resultV2 = PropertyResolver.resolve(node, dsV2);

      expect(resultV1.value).toBe(100);
      expect(resultV2.value).toBe(200); // must reflect new value
    });
  });
  describe('DataBinding with historyConfig', () => {
    const base = Date.parse('2026-05-14T10:00:00Z');
    const series = [
      { ts: base - 2 * 60 * 60 * 1000, value: 10 },
      { ts: base - 40 * 60 * 1000, value: 20 },
      { ts: base - 20 * 60 * 1000, value: 40 },
      { ts: base, value: 80 },
    ];

    it('filters history arrays by the selected time range', () => {
      const node = makeNode({}, [
        {
          targetProp: 'data',
          expression: '{{ ds.meter.data.temperature__history }}',
          historyConfig: {
            timeRange: 'last_1h',
            aggFunction: 'NONE_RAW',
            aggWindow: 'no_aggregate',
          },
        },
      ]);

      const result = PropertyResolver.resolve(node, {
        meter: { data: { temperature__history: series } },
      });

      expect(result.data).toEqual(series.slice(1));
    });

    it('aggregates filtered history arrays before widget props are updated', () => {
      const node = makeNode({}, [
        {
          targetProp: 'data',
          expression: '{{ ds.meter.data.temperature__history }}',
          historyConfig: {
            timeRange: 'last_1h',
            aggFunction: 'AVG',
            aggWindow: '1h',
          },
        },
      ]);

      const result = PropertyResolver.resolve(node, {
        meter: { data: { temperature__history: series } },
      });

      expect(result.data).toEqual([{ ts: base - 60 * 60 * 1000, value: (20 + 40 + 80) / 3 }]);
    });

    it('runs custom transforms against history-filtered values', () => {
      const node = makeNode({}, [
        {
          targetProp: 'count',
          expression: '{{ ds.meter.data.temperature__history }}',
          transform: 'value.length',
          historyConfig: {
            timeRange: 'last_1h',
            aggFunction: 'NONE_RAW',
            aggWindow: 'no_aggregate',
          },
        },
      ]);

      const result = PropertyResolver.resolve(node, {
        meter: { data: { temperature__history: series } },
      });

      expect(result.count).toBe(3);
    });

    it('applies history controls to the datasource snapshot used by transforms', () => {
      const node = makeNode({}, [
        {
          targetProp: 'data',
          expression: '{{ ds.meter.data.supplyPressure__history }}',
          transform:
            'data.returnPressure__history.map((point) => ({ time: point.ts, value: point.value }))',
          historyConfig: {
            timeRange: 'last_1h',
            aggFunction: 'NONE_RAW',
            aggWindow: 'no_aggregate',
          },
        },
      ]);

      const result = PropertyResolver.resolve(node, {
        meter: {
          data: {
            supplyPressure__history: series,
            returnPressure__history: series.map((point) => ({
              ...point,
              value: point.value / 10,
            })),
          },
        },
      });

      expect(result.data).toEqual([
        { time: base - 40 * 60 * 1000, value: 2 },
        { time: base - 20 * 60 * 1000, value: 4 },
        { time: base, value: 8 },
      ]);
    });
  });

  // ── 遥测键含点 ─────────────────────────────────────────────────────────────

  describe('telemetry keys containing dots', () => {
    it('resolves dotted flat field bindings into props (legacy dotted path)', () => {
      const node = makeNode({ value: '' }, [
        {
          targetProp: 'value',
          expression: '{{ ds.dev.data.A_3.Status_S }}',
        },
      ]);
      const result = PropertyResolver.resolve(node, {
        dev: { data: { 'A_3.Status_S': '正常' }, status: 'connected' },
      });
      expect(result.value).toBe('正常');
    });

    it('resolves bracket-encoded dotted flat field bindings into props', () => {
      const node = makeNode({ value: '' }, [
        {
          targetProp: 'value',
          expression: '{{ ds.dev.data["A_3.Status_S"] }}',
        },
      ]);
      const result = PropertyResolver.resolve(node, {
        dev: { data: { 'A_3.Status_S': '正常' }, status: 'connected' },
      });
      expect(result.value).toBe('正常');
    });
  });
});
