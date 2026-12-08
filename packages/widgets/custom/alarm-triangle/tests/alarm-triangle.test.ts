import { describe, expect, it } from 'vitest';
import { mountWidget } from '../../../test-utils/widgetLifecycle';
import { migrateAlarmTriangle } from '../../../../thingsvis-kernel/src/store/migrateAlarmTriangle';
import { controls } from '../src/controls';
import { Main } from '../src';

describe('alarm triangle', () => {
  it('uses the same triangle for every device state and distinguishes missing data from recovery', () => {
    const widget = mountWidget(Main, { locale: 'zh' });
    const svg = widget.element.querySelector('svg')!;
    const face = svg.querySelector('path')!;
    expect(svg.getAttribute('aria-label')).toBe('无数据');
    for (const [level, color, name] of [
      ['critical', '#dc2626', '严重告警'],
      ['H', '#dc2626', '严重告警'],
      ['M', '#eab308', '中级告警'],
      ['info', '#eab308', '低级告警'],
      ['L', '#eab308', '低级告警'],
      ['', '#16a34a', '无活动告警'],
      ['N', '#16a34a', '无活动告警'],
      ['bad-value', '#94a3b8', '无数据'],
    ] as const) {
      widget.update({ props: { level } });
      expect(widget.element.querySelectorAll('svg')).toHaveLength(1);
      expect(widget.element.querySelector('path')).toBe(face);
      expect(face.getAttribute('fill')).toBe(color);
      expect(svg.getAttribute('aria-label')).toBe(name);
    }
    widget.update({ props: { level: 'warning', warningColor: '#ffaa00' }, locale: 'en' });
    expect(face.getAttribute('fill')).toBe('#ffaa00');
    expect(svg.querySelector('title')?.textContent).toBe('Medium alarm');
    widget.destroy();
    expect(widget.element.querySelector('svg')).toBeNull();
  });

  it('renders each saved color independently for both fields, even when levels share a default', () => {
    const current = {
      normalColor: '#128260',
      infoColor: '#2563eb',
      warningColor: '#a47615',
      criticalColor: '#bb1144',
      unknownColor: '#71717a',
    };
    const latest = {
      noHistoryColor: '#776677',
      latestInfoColor: '#df66c1',
      latestWarningColor: '#a329de',
      latestCriticalColor: '#902020',
      latestUnknownColor: '#303030',
    };
    const widget = mountWidget(Main, { locale: 'zh', props: { ...current, ...latest } });
    for (const [useLatest, palette] of [
      [false, current],
      [true, latest],
    ] as const) {
      const fields = controls.groups.find((group) => group.showWhen?.value === useLatest)!.fields;
      expect(fields.map((field) => field.path)).toEqual(
        useLatest
          ? Object.keys(palette)
          : [
              'normalColor',
              'infoColor',
              'warningColor',
              'criticalColor',
              'activeColor',
              'unknownColor',
            ],
      );
      expect(fields.every((field) => field.kind === 'color' && !field.binding?.enabled)).toBe(true);
      for (const [i, level] of ['', 'info', 'warning', 'critical', undefined].entries()) {
        widget.update({ props: { level, useLatest } });
        expect(widget.element.querySelector('path')?.getAttribute('fill')).toBe(
          Object.values(palette)[i],
        );
      }
    }
    widget.update({ props: { level: '', useLatest: true } });
    expect(widget.element.querySelector('title')?.textContent).toBe('暂无触发记录');
    widget.update({ props: { level: 'info', useLatest: false } });
    expect(widget.element.querySelector('path')?.getAttribute('fill')).toBe(current.infoColor);
    widget.destroy();
  });

  it('lets the current device status decide before severity, including recovery and missing data', () => {
    const widget = mountWidget(Main, {
      locale: 'zh',
      props: {
        useAlarmStatus: true,
        normalColor: '#102030',
        infoColor: '#223344',
        warningColor: '#334455',
        criticalColor: '#445566',
        activeColor: '#556677',
        unknownColor: '#667788',
      },
    });
    for (const [active, level, color, label] of [
      [true, 'info', '#223344', '低级告警'],
      [1, 'M', '#334455', '中级告警'],
      ['1', 'critical', '#445566', '严重告警'],
      [true, '', '#556677', '有告警（级别未知）'],
      [1, 'N', '#556677', '有告警（级别未知）'],
      [1, 'unexpected', '#556677', '有告警（级别未知）'],
      [false, 'critical', '#102030', '无活动告警'],
      [0, 'warning', '#102030', '无活动告警'],
      ['0', '', '#102030', '无活动告警'],
      [null, 'critical', '#667788', '无数据'],
      [undefined, '', '#667788', '无数据'],
      ['bad', 'H', '#667788', '无数据'],
    ] as const) {
      widget.update({ props: { active, level } });
      expect(widget.element.querySelector('path')?.getAttribute('fill')).toBe(color);
      expect(widget.element.querySelector('svg')?.getAttribute('aria-label')).toBe(label);
    }
    widget.destroy();
  });

  it('also reads current status directly from a single binding made by an older editor', () => {
    const widget = mountWidget(Main, { props: { activeColor: '#ee1133', normalColor: '#008866' } });
    for (const [level, color] of [
      [0, '#008866'],
      [1, '#ee1133'],
      [false, '#008866'],
      [true, '#ee1133'],
      ['0', '#008866'],
      ['1', '#ee1133'],
      [null, '#94a3b8'],
    ] as const) {
      widget.update({ props: { level } });
      expect(widget.element.querySelector('path')?.getAttribute('fill')).toBe(color);
    }
    widget.destroy();
  });

  it.each(['device_alarm_active', 'device_alarm_highest_level', 'device_alarm_count'])(
    'upgrades a saved %s binding to current status and severity from the same device',
    (field) => {
      const device = '__platform_pump-1__';
      const other = { targetProp: 'opacity', expression: '{{ var.opacity }}' };
      const upgraded = migrateAlarmTriangle({
        id: 'old',
        type: 'custom/alarm-triangle',
        position: { x: 0, y: 0 },
        props: { useLatest: true, level: 'critical', infoColor: '#123abc' },
        data: [
          other,
          { targetProp: 'level', expression: '{{ ds.' + device + '.data["' + field + '"] }}' },
        ],
      });
      expect(upgraded.props).toMatchObject({
        useAlarmStatus: true,
        useLatest: false,
        level: 'unknown',
        infoColor: '#123abc',
      });
      expect(upgraded.data?.map((b) => [b.targetProp, b.expression])).toEqual([
        ['opacity', other.expression],
        ['active', '{{ ds.__platform_pump-1__.data.device_alarm_active }}'],
        ['level', '{{ ds.__platform_pump-1__.data.device_alarm_highest_level }}'],
      ]);
      expect(migrateAlarmTriangle(upgraded)).toBe(upgraded);
    },
  );

  it('follows a saved historical binding even with stale flags and preserves custom colors and expressions', () => {
    const saved = {
      id: 'old',
      type: 'custom/alarm-triangle',
      position: { x: 0, y: 0 },
      props: {
        useLatest: false,
        useAlarmStatus: true,
        latestInfoColor: '#232323',
        warningColor: '#abcdef',
      },
      data: [
        {
          targetProp: 'level',
          expression: '{{ ds.__platform_pump__.data.latest_device_alarm_level }}',
        },
        { targetProp: 'active', expression: '{{ ds.__platform_pump__.data.device_alarm_active }}' },
      ],
    };
    const normalized = migrateAlarmTriangle(saved);
    expect(normalized.props).toMatchObject({
      useLatest: true,
      useAlarmStatus: false,
      latestInfoColor: '#232323',
    });
    expect(normalized.data).toMatchObject([saved.data[0]!]);
    const transformed = { ...saved, data: [{ ...saved.data[0]!, transform: 'return value;' }] };
    expect(migrateAlarmTriangle(transformed)).toBe(transformed);
  });

  it('keeps the customized colors of a v1 dashboard when splitting the old warning state', () => {
    const migrated = migrateAlarmTriangle({
      id: 'old',
      type: 'custom/alarm-triangle',
      position: { x: 0, y: 0 },
      props: { level: 'critical', warningColor: '#123abc', criticalColor: '#c71351' },
      data: [
        {
          targetProp: 'level',
          expression: '{{ ds.__platform_pump__.data.latest_device_alarm_level }}',
        },
      ],
    });
    expect(migrated.props).toMatchObject({
      level: 'unknown',
      useLatest: true,
      infoColor: '#123abc',
      latestInfoColor: '#123abc',
      latestWarningColor: '#123abc',
      latestCriticalColor: '#c71351',
    });
    expect(migrateAlarmTriangle(migrated)).toBe(migrated);
  });
});
