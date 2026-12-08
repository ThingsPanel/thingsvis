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
      expect(fields.map((field) => field.path)).toEqual(Object.keys(palette));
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
