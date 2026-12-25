/**
 * ECharts 柱状图主入口 (极致精简版 + 数据驱动)
 */

import * as echarts from 'echarts';
import { metadata } from './metadata';
import { PropsSchema, getDefaultProps, type Props } from './schema';
import { controls } from './controls';
import {
  defineWidget,
  resolveLayeredColor,
  resolveWidgetColors,
  scaledChartFontSize,
  shouldShowChartLegend,
  type WidgetColors,
  type WidgetOverlayContext,
} from '@thingsvis/widget-sdk';

import zh from './locales/zh.json';
import en from './locales/en.json';

const LEGACY_DEFAULT_PRIMARY = '#6965db';
const CHART_PADDING = 16;
const LEGEND_BLOCK_HEIGHT = 20;
const STANDALONE_BAR_SERIES = [
  { name: '08:00', value: 18 },
  { name: '10:00', value: 24 },
  { name: '12:00', value: 31 },
  { name: '14:00', value: 27 },
];

function withAlpha(color: string, alpha: number): string {
  const clamped = Math.max(0, Math.min(1, alpha));
  const normalized = color.trim();

  const hexMatch = normalized.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
  if (hexMatch && hexMatch[1]) {
    const hex = hexMatch[1];
    const fullHex =
      hex.length === 3
        ? hex
            .split('')
            .map((c) => c + c)
            .join('')
        : hex;
    const num = Number.parseInt(fullHex, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${clamped})`;
  }

  const rgbMatch = normalized.match(/^rgba?\(([^)]+)\)$/i);
  if (rgbMatch && rgbMatch[1]) {
    const parts = rgbMatch[1].split(',').map((part) => part.trim());
    if (parts.length >= 3) {
      return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${clamped})`;
    }
  }

  const hslMatch = normalized.match(/^hsla?\(([^)]+)\)$/i);
  if (hslMatch && hslMatch[1]) {
    const parts = hslMatch[1].split(',').map((part) => part.trim());
    if (parts.length >= 3) {
      return `hsla(${parts[0]}, ${parts[1]}, ${parts[2]}, ${clamped})`;
    }
  }

  return normalized;
}

function formatCategoryLabel(raw: unknown): string {
  if (raw instanceof Date) {
    return raw.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  if (typeof raw === 'number') {
    if (raw > 1e9) {
      const ms = raw > 1e11 ? raw : raw * 1000;
      const date = new Date(ms);
      if (Number.isFinite(date.getTime())) {
        return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      }
    }
    return String(raw);
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return '';

    const asNum = Number(trimmed);
    if (Number.isFinite(asNum) && asNum > 1e9) {
      return formatCategoryLabel(asNum);
    }

    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed)) {
      return formatCategoryLabel(parsed);
    }

    return trimmed;
  }

  return '';
}

function normalizeCategoryData(data: Props['data']) {
  if (Array.isArray(data)) {
    return data.flatMap((entry, index) => {
      if (Array.isArray(entry)) {
        const [nameRaw, valueRaw] = entry;
        const numericValue = typeof valueRaw === 'number' ? valueRaw : Number(valueRaw);
        if (Number.isFinite(numericValue)) {
          return [{ name: formatCategoryLabel(nameRaw) || `项 ${index + 1}`, value: numericValue }];
        }
        return [];
      }

      if (entry && typeof entry === 'object') {
        const record = entry as Record<string, unknown>;
        const name =
          record.name ??
          record.label ??
          record.x ??
          record.category ??
          record.time ??
          record.timestamp ??
          record.ts;
        const value = record.value ?? record.y;
        const numericValue = typeof value === 'number' ? value : Number(value);
        if (name != null && Number.isFinite(numericValue)) {
          return [{ name: formatCategoryLabel(name) || `项 ${index + 1}`, value: numericValue, statusColor: record.statusColor }];
        }
      }

      const numericValue = typeof entry === 'number' ? entry : Number(entry);
      if (Number.isFinite(numericValue)) {
        return [{ name: `项 ${index + 1}`, value: numericValue }];
      }

      return [];
    });
  }

  if (data && typeof data === 'object') {
    return Object.entries(data as Record<string, unknown>).flatMap(([key, value]) => {
      const numericValue = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(numericValue)) {
        return [];
      }
      return [{ name: key, value: numericValue }];
    });
  }

  return [];
}

/**
 * Build ECharts option from props and theme colors
 */
function buildOption(props: Props, colors: WidgetColors, scale: number = 1, standard = false): echarts.EChartsOption {
  const {
    data,
    primaryColor,
    axisLabelColor,
    showLegend,
    showXAxis,
    showYAxis,
    xAxisFontSize,
    yAxisFontSize,
    legendFontSize,
  } = props;
  const normalizedData = normalizeCategoryData(data);
  const hasData = normalizedData.length > 0;
  const statusColors = new Map([
    ['critical', colors.statusCritical],
    ['warning', colors.statusWarning],
    ['info', colors.statusInfo],
  ]);
  const barColors = normalizedData.map((entry) =>
    'statusColor' in entry ? statusColors.get(String(entry.statusColor)) : undefined,
  );
  const hasStatus = barColors.some(Boolean);

  const resolvedAxisLabelColor = resolveLayeredColor({
    instance: axisLabelColor,
    theme: colors.fg,
    fallback: colors.fg,
  });
  const splitLineColor = colors.axis;
  const seriesColor = resolveLayeredColor({
    instance: primaryColor,
    theme: colors.series[0] ?? colors.primary,
    fallback: LEGACY_DEFAULT_PRIMARY,
    inheritValues: [LEGACY_DEFAULT_PRIMARY],
  });
  const padding = standard ? 4 : Math.round(CHART_PADDING * scale);
  const showSeriesLegend = props.seriesName ? showLegend !== false : shouldShowChartLegend(showLegend, 1);
  const legendSpace = showSeriesLegend ? Math.round(LEGEND_BLOCK_HEIGHT * scale) + padding : 0;
  const xLabelFontSize = scaledChartFontSize(xAxisFontSize, scale);
  const yLabelFontSize = scaledChartFontSize(yAxisFontSize, scale);
  const legendTextFontSize = scaledChartFontSize(legendFontSize, scale);

  const gradientColor = new echarts.graphic.LinearGradient(0, 0, 0, 1, [
    { offset: 0, color: seriesColor },
    { offset: 1, color: withAlpha(seriesColor, 0.25) },
  ]);

  return {
    backgroundColor: 'transparent',
    color: colors.series,
    graphic: hasData
      ? undefined
      : {
          type: 'text',
          left: 'center',
          top: 'middle',
          silent: true,
          style: {
            text: '暂无数据',
            fill: resolvedAxisLabelColor,
            opacity: 0.65,
            fontSize: scaledChartFontSize(xAxisFontSize, scale),
          },
        },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
    },
    title: props.chartTitle ? {
      text:props.chartTitle+(props.chartUnit ? '  / '+props.chartUnit : ''),
      left:0,top:0,padding:0,
      textStyle:{color:colors.textPrimary,fontSize:16,fontWeight:600},
    } : undefined,
    legend: {
      show: showSeriesLegend,
      data: props.seriesName ? [props.seriesName] : [],
      ...(props.chartTitle ? {top:0,right:0,itemWidth:10,itemHeight:10} : {bottom:padding,left:'center' as const}),
      selectedMode: true,
      icon: 'roundRect',
      textStyle: { color: resolvedAxisLabelColor, fontSize: legendTextFontSize },
    },
    grid: {
      left: padding,
      right: padding,
      bottom: props.chartTitle ? 4 : padding + legendSpace,
      top: props.chartTitle ? 42 : hasStatus ? padding + 16 : Math.max(10, padding),
      containLabel: true,
    },
    dataset: hasData
      ? {
          dimensions: ['name', 'value'],
          source: normalizedData,
        }
      : undefined,
    xAxis: {
      show: showXAxis !== false,
      type: 'category',
      axisLabel: { color: resolvedAxisLabelColor, fontSize: xLabelFontSize },
      axisLine: { lineStyle: { color: splitLineColor } },
      axisTick: { show: !standard, alignWithLabel: true, lineStyle: { color: splitLineColor } },
    },
    yAxis: {
      show: showYAxis !== false,
      type: 'value',
      minInterval: hasStatus ? 1 : undefined,
      splitLine: { lineStyle: { color: splitLineColor, type: standard ? 'dashed' as const : 'solid' as const } },
      axisLabel: { color: resolvedAxisLabelColor, fontSize: yLabelFontSize },
      axisLine: { show: !standard, lineStyle: { color: splitLineColor } },
      axisTick: { show: !standard, lineStyle: { color: splitLineColor } },
    },
    series: hasData
      ? [
          {
            type: 'bar',
            name:props.seriesName,
            encode: { x: 'name', y: 'value', tooltip: ['value'] },
            barMaxWidth: hasStatus ? 38 : undefined,
            label: { show: hasStatus, position: 'top', color: resolvedAxisLabelColor },
            itemStyle: {
              color: hasStatus ? ({ dataIndex }) => barColors[dataIndex] ?? seriesColor : standard ? seriesColor : gradientColor,
              borderRadius: [4, 4, 0, 0],
            },
          },
        ]
      : [],
  };
}

export const Main = defineWidget({
  id: metadata.id,
  name: metadata.name,
  category: metadata.category,
  icon: metadata.icon,
  version: metadata.version,
  defaultSize: metadata.defaultSize,
  constraints: metadata.constraints,
  resizable: metadata.resizable,
  locales: { zh, en },
  schema: PropsSchema,
  sampleData: { data: STANDALONE_BAR_SERIES },
  standaloneDefaults: { data: STANDALONE_BAR_SERIES },
  previewDefaults: { data: STANDALONE_BAR_SERIES },
  controls,
  render: (element: HTMLElement, props: Props, ctx: WidgetOverlayContext) => {
    let currentProps = props;
    let colors: WidgetColors = resolveWidgetColors(element);

    // Initialize ECharts
    const chart = echarts.init(element);
    chart.setOption(buildOption(currentProps, colors, 1));

    const scheduleResize = () => {
      try {
        requestAnimationFrame(() => {
          if (!chart.isDisposed()) {
            chart.resize();
            const cw = element.clientWidth || 300;
            const ch = element.clientHeight || 200;
            const minDim = Math.min(cw, ch);
            const standard = !!element.closest('[data-widget-density]');
            const scale = standard ? 1 : Math.max(0.6, Math.min(1.5, minDim / 300));
            chart.setOption(buildOption(currentProps, colors, scale, standard), {
              replaceMerge: ['dataset', 'series', 'xAxis', 'yAxis', 'graphic'],
            });
          }
        });
      } catch {
        if (!chart.isDisposed()) chart.resize();
      }
    };

    scheduleResize();

    let ro: ResizeObserver | null = null;
    let themeObserver: MutationObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => scheduleResize());
      ro.observe(element);
    }

    const themeTarget = element.closest('[data-canvas-theme]');
    if (themeTarget && typeof MutationObserver !== 'undefined') {
      themeObserver = new MutationObserver(() => {
        colors = resolveWidgetColors(element);
        scheduleResize();
      });
      themeObserver.observe(themeTarget, {
        attributes: true,
        attributeFilter: ['data-canvas-theme'],
      });
    }

    return {
      update: (newProps: Props, newCtx: WidgetOverlayContext) => {
        currentProps = newProps;
        colors = resolveWidgetColors(element);

        // scheduleResize handles setOption with scale logic
        if (newCtx.size || !newCtx.size) {
          scheduleResize();
        }
      },
      destroy: () => {
        ro?.disconnect();
        themeObserver?.disconnect();
        chart.dispose();
      },
    };
  },
});

export default Main;
