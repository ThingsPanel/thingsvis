import { describe, expect, it } from 'vitest';
import { mountWidget } from '../../../test-utils/widgetLifecycle';
import { Main } from '../src';

describe('alarm triangle', () => {
  it('uses the same triangle for every device state and distinguishes missing data from recovery', () => {
    const widget = mountWidget(Main, { locale: 'zh' });
    const svg = widget.element.querySelector('svg')!;
    const face = svg.querySelector('path')!;
    expect(svg.getAttribute('aria-label')).toBe('待接入数据');
    for (const [level, color, name] of [
      ['critical', '#dc2626', '严重告警'],
      ['H', '#dc2626', '严重告警'],
      ['M', '#eab308', '预警'],
      ['info', '#eab308', '预警'],
      ['L', '#eab308', '预警'],
      ['', '#16a34a', '正常'],
      ['N', '#16a34a', '正常'],
      ['bad-value', '#94a3b8', '待接入数据'],
    ] as const) {
      widget.update({ props: { level } });
      expect(widget.element.querySelectorAll('svg')).toHaveLength(1);
      expect(widget.element.querySelector('path')).toBe(face);
      expect(face.getAttribute('fill')).toBe(color);
      expect(svg.getAttribute('aria-label')).toBe(name);
    }
    widget.update({ props: { level: 'warning', warningColor: '#ffaa00' }, locale: 'en' });
    expect(face.getAttribute('fill')).toBe('#ffaa00');
    expect(svg.querySelector('title')?.textContent).toBe('Warning');
    widget.destroy();
    expect(widget.element.querySelector('svg')).toBeNull();
  });
});
