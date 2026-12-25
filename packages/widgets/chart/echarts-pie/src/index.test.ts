import { describe, expect, it } from 'vitest';
import type { WidgetColors } from '@thingsvis/widget-sdk';
import { getDefaultProps } from './schema';
import { buildOption } from './index';

const colors = { fg: '#222', bg: '#fff', series: ['#625ada', '#123', '#456', '#789', '#abc', '#def'] } as WidgetColors;

describe('pie chart layout', () => {
  it.each([[90, 156], [219, 156], [360, 200]])('reserves the legend at %i × %i', (w, h) => {
    const props = { ...getDefaultProps(), showLegend: true, isDoughnut: false };
    const option = buildOption(props, colors, w, h);
    const pie = (option.series as Array<{ center: [string, number]; radius: number }>)[0]!;
    expect(option.legend).toMatchObject({ type: 'scroll', bottom: 0 });
    expect(pie.center[1] + pie.radius).toBeLessThan(h - 26);
    expect(pie.radius * 2).toBeLessThan(w);
    expect(buildOption({ ...props, showLegend: false }, colors, w, h).series)
      .toMatchObject([{ center: ['50%', h / 2] }]);
  });
});

it('adapts the total and legend to a narrow or wide doughnut', () => {
  const props = { ...getDefaultProps(), showLegend: true, isDoughnut: true,
    data: [{ name: '在线', value: 65 }, { name: '离线', value: 35 }] };
  const theme = { ...colors, statusOnline: '#43a047', statusOffline: '#9e9e9e' };
  const wide = buildOption(props, theme, 400, 200, true);
  expect(wide.color).toEqual([theme.statusOnline, theme.statusOffline]);
  expect(wide.legend).toMatchObject({ orient: 'vertical' });
  expect(JSON.stringify(wide.graphic)).toContain('100');
  expect(buildOption(props, theme, 190, 160, true).legend).toMatchObject({ bottom: 0 });
  expect(buildOption({ ...props, data: [{ name: '在线', value: 0 }] }, theme, 190, 160, true).series).toEqual([]);
});
