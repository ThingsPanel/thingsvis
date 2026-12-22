import { NodeSchema, type BoardPlan, type NodeSchemaType } from '@thingsvis/schema';
import type { InputField } from './context';
import { makeFieldBindingExpression } from '../RightPanel/bindingStorage';

export type Card = BoardPlan['cards'][number];
export function rowsFor(plan: BoardPlan, cols = 24) {
  const rows: Card[][] = [];
  for (const card of plan.cards) {
    const row = rows.at(-1);
    const metric = card.kind === 'metric';
    if (
      row &&
      row.length < Math.min(cols, metric ? 4 : 3) &&
      (row[0]?.kind === 'metric') === metric
    )
      row.push(card);
    else rows.push([card]);
  }
  return rows;
}

export function boardNodes(
  plan: BoardPlan,
  fields: InputField[],
  width: number,
  height: number,
  gridCols?: number,
): NodeSchemaType[] {
  const cols = gridCols || 24;
  const rows = rowsFor(plan, cols);
  const weights = rows.map((row) => (row[0]?.kind === 'metric' ? 4 : 7));
  const total = weights.reduce((s, w) => s + w, 2);
  const gap = Math.min(18, width / 60, height / (rows.length + 2) / 6);
  const nodes: NodeSchemaType[] = [];
  function add(node: Partial<NodeSchemaType>, x: number, y: number, w: number, h: number) {
    nodes.push(
      NodeSchema.parse({
        ...node,
        id: 'node-' + crypto.randomUUID(),
        position: { x: (width * x) / cols + gap, y: (height * y) / total + gap },
        size: {
          width: Math.max(1, (width * w) / cols - 2 * gap),
          height: Math.max(1, (height * h) / total - 2 * gap),
        },
        grid: gridCols ? { x, y, w, h } : undefined,
      }),
    );
  }
  const titleHeight = gridCols ? 80 : (height * 2) / total - 2 * gap;
  const fontSize = Math.max(
    14,
    Math.min(
      38,
      Math.floor(titleHeight * 0.48),
      Math.floor((width - 2 * gap) / (plan.title.length + 1)),
    ),
  );
  add(
    {
      type: 'basic/text',
      name: plan.title,
      baseStyle: {
        opacity: 1,
        background: { color: '#243554', opacity: 1 },
        border: { radius: 12, style: 'solid' },
      },
      props: {
        text: plan.title,
        textAlign: 'center',
        fill: '#ffffff',
        fontSize,
        lineHeight: Math.max(1, Math.min(5, titleHeight / fontSize)),
        fontWeight: 'bold',
        verticalAlign: 'middle',
        resizeMode: 'fixed',
      },
    },
    0,
    0,
    cols,
    2,
  );
  let y = 2;
  rows.forEach((row, i) => {
    const h = weights[i] ?? 7;
    row.forEach((card, j) => {
      const x = Math.floor((cols * j) / row.length);
      const w = Math.floor((cols * (j + 1)) / row.length) - x;
      const { kind, title, unit, field, value } = card;
      const metric = kind === 'metric';
      const binding = field ? fields[Number(field.slice(1))]?.binding : undefined;
      if (field && !binding) throw Error('字段不匹配，请重新生成');
      const label = title + (binding ? '' : ' · 示例');
      const props = metric
        ? {
            title: label,
            icon: ['i-lucide:activity', 'i-lucide:thermometer', 'i-lucide:gauge', 'i-lucide:zap'][
              j
            ],
            iconPosition: 'right',
            iconSize: 52,
            iconBackgroundColor: ['#e7f1ff', '#dcf7f3', '#ede7ff', '#fff0dd'][j],
            iconColor: ['#1473df', '#089789', '#7958d6', '#cf7917'][j],
            align: 'center',
            titleFontSize: 23,
            valueFontSize: 54,
            suffixFontSize: 21,
            value: binding ? null : value,
            suffix: unit,
            precision: Number.isInteger(value) ? 0 : 2,
          }
        : kind === 'gauge'
          ? {
              min: Math.min(value, 0),
              max: card.max ?? Math.max(value, 100),
              unit,
              data: binding ? null : value,
            }
          : {
              data: (card.series ?? []).map((v, k) => ({ name: 'P' + String(k + 1), value: v })),
              showLegend: false,
            };
      add(
        {
          name: title,
          type: metric ? 'interaction/value-card' : 'chart/echarts-' + kind,
          props,
          baseStyle: {
            opacity: 1,
            padding: 14,
            card: {
              enabled: true,
              appearance: 'auto',
              title: metric ? '' : label + (unit && kind !== 'gauge' ? ' (' + unit + ')' : ''),
              showSubtitle: false,
              titleFontSize: 21,
            },
          },
          data: binding
            ? [
                {
                  targetProp: metric ? 'value' : 'data',
                  expression: makeFieldBindingExpression(binding),
                },
              ]
            : [],
        },
        x,
        y,
        w,
        h,
      );
    });
    y += h;
  });
  return nodes;
}
