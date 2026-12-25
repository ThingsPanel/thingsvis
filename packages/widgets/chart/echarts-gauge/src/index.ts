/**
 * ECharts 仪表盘主入口 (极致精简版 + 数据驱动)
 */

import * as echarts from 'echarts';
import { metadata } from './metadata';
import { PropsSchema, getDefaultProps, type Props } from './schema';
import { controls } from './controls';
import {
  defineWidget,
  resolveLayeredColor,
  type WidgetOverlayContext,
  resolveWidgetColors,
  scaledChartFontSize,
  type WidgetColors,
} from '@thingsvis/widget-sdk';

import zh from './locales/zh.json';
import en from './locales/en.json';

const LEGACY_DEFAULT_PRIMARY = '#6965db';
const STANDALONE_GAUGE_SERIES = [{ name: 'CPU', value: 67 }];

type GaugeThreshold = { value: number; label: string; color: string };

function parseGaugeData(
  raw: Props['data'],
  fallbackName: string,
): { value: number; name: string } | null {
  const entry = Array.isArray(raw) ? raw[raw.length - 1] : raw;

  if (typeof entry === 'number' || typeof entry === 'string') {
    const value = typeof entry === 'number' ? entry : Number(entry);
    if (!Number.isFinite(value)) return null;
    return { value, name: fallbackName };
  }

  if (!entry || typeof entry !== 'object') return null;
  const record = entry as Record<string, unknown>;
  const valueRaw = record.value ?? record.y ?? record.current ?? record.score;
  const value = typeof valueRaw === 'number' ? valueRaw : Number(valueRaw);
  if (!Number.isFinite(value)) return null;
  return {
    value,
    name:
      typeof record.name === 'string'
        ? record.name
        : typeof record.label === 'string'
          ? record.label
          : fallbackName,
  };
}

/**
 * 根据 Props 和 Theme 生成 ECharts Option
 */
function withAlpha(color: string, alpha: number): string {
  const clamped = Math.max(0, Math.min(1, alpha));
  const normalized = color.trim();
  const hexMatch = normalized.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
  if (hexMatch?.[1]) {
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
  if (rgbMatch?.[1]) {
    const parts = rgbMatch[1].split(',').map((part) => part.trim());
    if (parts.length >= 3) {
      return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${clamped})`;
    }
  }
  return normalized;
}

function normalizeThresholds(thresholds: GaugeThreshold[], min: number, max: number): GaugeThreshold[] {
  if (!(max > min)) return [];
  return thresholds
    .filter((item) => Number.isFinite(item.value) && item.color.trim())
    .map((item) => ({ ...item, value: Math.max(min, Math.min(max, item.value)) }))
    .sort((left, right) => left.value - right.value);
}

function buildThresholdColors(
  thresholds: GaugeThreshold[], min: number, max: number, fallbackColor: string,
): Array<[number, string]> {
  const normalized = normalizeThresholds(thresholds, min, max);
  if (normalized.length === 0) return [[1, fallbackColor]];
  const span = max - min;
  const result: Array<[number, string]> = normalized.map((item) => [
    (item.value - min) / span,
    item.color,
  ]);
  const last = result[result.length - 1];
  if (last && last[0] < 1) result.push([1, fallbackColor]);
  return result;
}

function resolveThreshold(
  value: number, thresholds: GaugeThreshold[], min: number, max: number,
): GaugeThreshold | null {
  const normalized = normalizeThresholds(thresholds, min, max);
  return normalized.find((item) => value <= item.value) ?? normalized[normalized.length - 1] ?? null;
}

function pm25ToAqi(concentration: number): number {
  const concentrationBreakpoints = [0, 35, 75, 115, 150, 250, 350, 500];
  const indexBreakpoints = [0, 50, 100, 150, 200, 300, 400, 500];
  const value = Math.max(0, concentration);

  for (let index = 0; index < concentrationBreakpoints.length - 1; index += 1) {
    const lowConcentration = concentrationBreakpoints[index];
    const highConcentration = concentrationBreakpoints[index + 1];
    if (lowConcentration === undefined || highConcentration === undefined || value > highConcentration) continue;
    const lowIndex = indexBreakpoints[index] ?? 0;
    const highIndex = indexBreakpoints[index + 1] ?? 500;
    return Math.round(
      ((highIndex - lowIndex) / (highConcentration - lowConcentration)) * (value - lowConcentration) + lowIndex,
    );
  }

  return 500;
}

export function buildOption(props: Props, colors: WidgetColors, scale: number = 1, minDimension = 300, standard = false): echarts.EChartsOption {
  const {
    data, primaryColor, axisLabelColor, tickColor, detailColor, min, max, unit, precision,
    startAngle, endAngle, splitNumber, showProgress, showPointer, showAxisTicks,
    showSplitLines, showAxisLabels,
    colorMode, aqiInputType, lowMax, mediumMax, lowColor, mediumColor, highColor,
    axisLabelFontSize, titleFontSize, detailFontSize,
  } = props;

  // A full, ungraduated gauge is a progress ring. Keep the regular dial layout otherwise.
  const ring =
    startAngle - endAngle === 360 &&
    !showPointer &&
    !showAxisLabels &&
    !showAxisTicks &&
    !showSplitLines &&
    showProgress &&
    colorMode === 'single';
  const accentColor = resolveLayeredColor({
    instance: primaryColor,
    theme: ring || standard ? colors.primary : colors.series[0] ?? colors.primary,
    fallback: LEGACY_DEFAULT_PRIMARY,
    inheritValues: [LEGACY_DEFAULT_PRIMARY],
  });
  const accentTailColor = (primaryColor ?? '').trim()
    ? withAlpha(accentColor, 0.55)
    : (colors.series[1] ?? accentColor);
  const resolvedAxisLabelColor = resolveLayeredColor({
    instance: axisLabelColor,
    theme: colors.fg,
    fallback: colors.fg,
  });
  const resolvedDetailColor = resolveLayeredColor({
    instance: detailColor,
    theme: colors.fg,
    fallback: colors.fg,
  });
  const resolvedTickColor = resolveLayeredColor({
    instance: tickColor,
    theme: colors.axis,
    fallback: colors.axis,
  });
  const axisLineColor = colors.axis;
  const gaugeAxisFontSize = scaledChartFontSize(axisLabelFontSize, scale);
  const gaugeTitleFontSize = scaledChartFontSize(titleFontSize, scale);
  const gaugeDetailFontSize = scaledChartFontSize(detailFontSize, scale);

  // Extract current value and name
  const dataEntry = parseGaugeData(data, '');
  const rawValue = dataEntry?.value ?? 0;
  const val = colorMode === 'aqi' && aqiInputType === 'pm25' ? pm25ToAqi(rawValue) : rawValue;
  const rangeMin = colorMode === 'aqi' ? 0 : min;
  const rangeMax = colorMode === 'aqi' ? 500 : max;
  const displayUnit = colorMode === 'aqi' ? ' AQI' : unit;
  const itemName = dataEntry?.name ?? '';
  const hasData = dataEntry !== null;
  const simpleThresholds: GaugeThreshold[] = [
    { value: lowMax, label: '', color: lowColor || colors.statusOnline },
    { value: mediumMax, label: '', color: mediumColor || colors.statusWarning },
    { value: rangeMax, label: '', color: highColor || colors.statusCritical },
  ];
  const aqiThresholds: GaugeThreshold[] = [
    { value: 50, label: '优', color: '#00e400' },
    { value: 100, label: '良', color: '#ffff00' },
    { value: 150, label: '轻度污染', color: '#ff7e00' },
    { value: 200, label: '中度污染', color: '#ff0000' },
    { value: 300, label: '重度污染', color: '#99004c' },
    { value: 500, label: '严重污染', color: '#7e0023' },
  ];
  const effectiveThresholds = colorMode === 'aqi'
    ? aqiThresholds
    : colorMode === 'three'
      ? simpleThresholds
      : [];
  const thresholdColors = buildThresholdColors(effectiveThresholds, rangeMin, rangeMax, axisLineColor);
  const activeThreshold = hasData ? resolveThreshold(val, effectiveThresholds, rangeMin, rangeMax) : null;
  const currentColor = colorMode !== 'single' && activeThreshold ? activeThreshold.color : accentColor;
  const compact = !ring && minDimension < 180;
  const progressWidth = Math.round((ring ? 18 : 12) * scale);
  const detailFormatter = (value: number) => {
    const formatted = precision === null ? String(value) : value.toFixed(precision);
    return `${formatted}${displayUnit}`;
  };
  const displayName = colorMode === 'aqi' ? (activeThreshold?.label ?? '') : itemName;
  const titleColor = colorMode === 'aqi' && activeThreshold ? activeThreshold.color : resolvedAxisLabelColor;

  return {
    backgroundColor: 'transparent',
    animation: false,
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
            fontSize: gaugeTitleFontSize,
          },
        },
    series: hasData
      ? [
          {
            type: 'gauge',
            center: ['50%', ring ? '50%' : '54%'],
            radius: ring ? '78%' : compact ? '86%' : '76%',
            startAngle,
            endAngle,
            min: rangeMin,
            max: rangeMax,
            splitNumber,
            axisLine: {
              lineStyle: {
                width: ring ? progressWidth : Math.round(8 * scale),
                color: thresholdColors,
              },
            },
            progress: {
              show: showProgress,
              width: progressWidth,
              roundCap: ring && val > rangeMin && val < rangeMax,
              itemStyle: {
                color: ring || (standard && colorMode === 'single') ? accentColor : new echarts.graphic.LinearGradient(0, 0, 1, 0, [
                  { offset: 0, color: currentColor },
                  { offset: 1, color: colorMode !== 'single' && activeThreshold ? activeThreshold.color : accentTailColor },
                ]),
                borderRadius: Math.round(6 * scale),
              },
            },
            pointer: {
              show: showPointer,
              length: '60%',
              width: Math.round(4 * scale),
              offsetCenter: [0, '5%'],
              itemStyle: {
                color: currentColor,
              },
            },
            axisTick: {
              show: showAxisTicks && !compact,
              distance: Math.round(-15 * scale),
              lineStyle: {
                color: resolvedTickColor,
                width: 1,
              },
            },
            splitLine: {
              show: showSplitLines && !compact,
              distance: Math.round(-15 * scale),
              length: Math.round(10 * scale),
              lineStyle: {
                color: resolvedTickColor,
                width: 2,
              },
            },
            axisLabel: {
              show: showAxisLabels && !compact,
              distance: standard ? 14 : Math.round(-30 * scale),
              color: resolvedAxisLabelColor,
              fontSize: gaugeAxisFontSize,
              formatter: (value: number) => String(value),
            },
            anchor: {
              show: showPointer,
              showAbove: true,
              size: Math.round((standard ? 8 : 14) * scale),
              itemStyle: {
                borderWidth: Math.round(3 * scale),
                borderColor: currentColor,
                color: standard ? currentColor : '#fff',
                shadowBlur: standard ? 0 : 10,
                shadowColor: 'rgba(0,0,0,0.2)',
              },
            },
            title: {
              show: ring || minDimension >= 130,
              offsetCenter: [0, ring ? '23%' : standard ? '78%' : compact ? '40%' : '48%'],
              fontSize: gaugeTitleFontSize,
              color: ring ? colors.textSecondary : titleColor,
              ...(ring ? { width: Math.round(175 * scale), overflow: 'truncate' as const } : {}),
              fontWeight: colorMode === 'aqi' ? 'bold' : 'normal',
              opacity: 1,
            },
            detail: {
              valueAnimation: false,
              offsetCenter: [0, ring ? (displayName ? '-12%' : '0%') : standard ? '39%' : minDimension < 130 ? '56%' : '76%'],
              formatter: detailFormatter,
              color: colorMode !== 'single' && activeThreshold ? activeThreshold.color : resolvedDetailColor,
              fontSize: gaugeDetailFontSize,
              fontWeight: 'bold',
            },
            data: [{ value: val, name: displayName }],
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
  sampleData: { data: STANDALONE_GAUGE_SERIES },
  standaloneDefaults: { data: STANDALONE_GAUGE_SERIES },
  previewDefaults: { data: STANDALONE_GAUGE_SERIES },
  controls,
  render: (element: HTMLElement, props: Props, ctx: WidgetOverlayContext) => {
    let currentProps = props;
    let colors: WidgetColors = resolveWidgetColors(element);

    const chart = echarts.init(element);
    const applyOption = () => {
      const minDim = Math.min(element.clientWidth || 300, element.clientHeight || 200);
      const scale = Math.max(0.6, Math.min(1.5, minDim / 300));
      chart.setOption(buildOption(currentProps, colors, scale, minDim, !!element.closest('[data-widget-density]')), {
        replaceMerge: ['dataset', 'series', 'graphic'],
      });
    };
    applyOption();

    const scheduleResize = () => {
      try {
        requestAnimationFrame(() => {
          if (!chart.isDisposed()) {
            chart.resize();
            applyOption();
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

        applyOption();

        if (newCtx.size) {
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
