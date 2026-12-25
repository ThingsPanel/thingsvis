import { describe, expect, it } from 'vitest';
import { DEFAULT_DASHBOARD_CONFIGS } from '@/constants/default-dashboards';
import { CanvasConfigSchema } from '@/lib/validators/dashboard';
import { resolveHomeTemplate } from './home-template';

type Rect = { x: number; y: number; w: number; h: number };
type Tile = {
  id: string;
  grid: Rect & { layouts: { mobile: Rect; tablet: Rect } };
  data: { expression: string }[];
};

describe.each(Object.entries(DEFAULT_DASHBOARD_CONFIGS))('%s homepage', (_role, template) => {
  const nodes: Tile[] = JSON.parse(template.nodes);
  const canvas = CanvasConfigSchema.parse(JSON.parse(template.canvasConfig));

  it('keeps every widget in the layer order and binds only declared sources', () => {
    const sources: { id: string }[] = JSON.parse(template.dataSources);
    const ids = sources.map((source) => source.id);
    expect(canvas.layerOrder).toEqual(nodes.map((node) => node.id));
    const used = new Set<string>();
    for (const { data } of nodes) {
      for (const { expression } of data) {
        const id = expression.split('.')[1];
        expect(ids).toContain(id);
        used.add(id);
      }
    }
    expect(used).toEqual(new Set(ids));
  });

  it.each(['desktop', 'tablet', 'mobile'] as const)(
    'keeps %s panels in bounds without overlap',
    (size) => {
      const boxes = nodes.map(({ grid }) => (size === 'desktop' ? grid : grid.layouts[size]));
      boxes.forEach((box, i) => {
        expect(box.x + box.w).toBeLessThanOrEqual(canvas.gridCols!);
        for (const other of boxes.slice(i + 1)) {
          expect(
            box.x >= other.x + other.w ||
              box.y >= other.y + other.h ||
              other.x >= box.x + box.w ||
              other.y >= box.y + box.h,
          ).toBe(true);
        }
      });
    },
  );

  it('keeps the count, unit and secondary information in the same card', () => {
    const cards = JSON.parse(template.nodes).filter(
      (node: { type: string }) => node.type === 'interaction/value-card',
    );
    expect(cards).toHaveLength(4);
    for (const card of cards) {
      expect(card.props.iconPosition).toBe('topRight');
      expect(card.props.suffix).toBe(card.id === 'sa-tenant-total' ? '户' : '台');
      expect(card.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ targetProp: 'value' }),
          expect.objectContaining({ targetProp: 'subtitle' }),
        ]),
      );
    }
  });

  it('keeps the four counters aligned in two rows on mobile', () => {
    const counters = nodes.slice(0, 4).map(({ grid }) => grid.layouts.mobile);
    expect(counters).toEqual([
      { x: 0, y: 0, w: 12, h: 3 },
      { x: 12, y: 0, w: 12, h: 3 },
      { x: 0, y: 3, w: 12, h: 3 },
      { x: 12, y: 3, w: 12, h: 3 },
    ]);
  });

  it('leaves a custom layout untouched even with the old default name and revision', () => {
    const saved = {
      ...template,
      version: template.version - 1,
      homeFlag: true,
      name: template.dashboardName,
      nodes: '[{"id":"custom"}]',
    };
    expect(resolveHomeTemplate(saved)).toBe(saved);
  });
});
