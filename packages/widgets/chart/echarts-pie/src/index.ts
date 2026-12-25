/**
 * ECharts 饼图主入口 (极致精简版 + 数据驱动)
 */

import * as echarts from 'echarts';
import { metadata } from './metadata';
import { PropsSchema, getDefaultProps, type Props } from './schema';
import { controls } from './controls';
import {
    defineWidget,
    statusKind,
    resolveLayeredColor,
    type WidgetOverlayContext,
    resolveWidgetColors,
    scaledChartFontSize,
    type WidgetColors,
} from '@thingsvis/widget-sdk';

import zh from './locales/zh.json';
import en from './locales/en.json';

function normalizePieData(data: Props['data']) {
    if (!Array.isArray(data)) return [];
    return data.flatMap((entry) => {
        if (entry && typeof entry === 'object') {
            const record = entry as Record<string, unknown>;
            const name = record.name ?? record.label;
            const value = typeof record.value === 'number' ? record.value : Number(record.value);
            if (name != null && Number.isFinite(value) && value >= 0) {
                return [{ name: String(name), value }];
            }
        }
        return [];
    });
}

const LEGACY_DEFAULT_PRIMARY = '#6965db';
const SAMPLE_PIE_SERIES = [
    { name: '设备在线', value: 68 },
    { name: '设备离线', value: 18 },
    { name: '设备告警', value: 14 },
];

/**
 * 根据 Props 和 Theme 生成 ECharts Option
 */
export function buildOption(props: Props, colors: WidgetColors, width = 300, height = 200, standard = false, locale?: string): echarts.EChartsOption {
    const { data, primaryColor, labelColor, showLegend, isDoughnut, legendFontSize, labelFontSize } = props;
    const normalizedData = normalizePieData(data);
    const total = normalizedData.reduce((sum, item) => sum + item.value, 0);
    const doughnut = standard && isDoughnut;
    const hasData = normalizedData.length > 0 && (!doughnut || total > 0);
    const sideLegend = doughnut && showLegend && width >= 315 && height >= 130;
    const scale = Math.max(0.6, Math.min(1.5, Math.min(width, height) / 300));
    const compactMode = scale < 0.85 || normalizedData.length > 6;

    const resolvedLabelColor = resolveLayeredColor({
        instance: labelColor,
        theme: colors.fg,
        fallback: colors.fg,
    });
    const primarySliceColor = resolveLayeredColor({
        instance: primaryColor,
        theme: colors.series[0] ?? colors.primary,
        fallback: LEGACY_DEFAULT_PRIMARY,
        inheritValues: [LEGACY_DEFAULT_PRIMARY],
    });
    const palette = [primarySliceColor, ...colors.series.slice(1)];
    const statusPalette = {
        online: colors.statusOnline, offline: colors.statusOffline, warning: colors.statusWarning,
        critical: colors.statusCritical, maintenance: colors.statusMaintenance,
        info: colors.statusInfo, unknown: colors.textSecondary,
    };
    const legendTextFontSize = scaledChartFontSize(legendFontSize, standard ? 1 : scale);
    const plotHeight = Math.max(1, height - (showLegend && !sideLegend ? legendTextFontSize + 20 : 0));
    const radius = doughnut ? Math.max(1, Math.floor(Math.min(sideLegend ? width * .52 : width, plotHeight) * .45)) : Math.max(1, Math.floor(Math.min(width, plotHeight) * (compactMode ? 0.42 : 0.29)));
    const sliceLabelFontSize = scaledChartFontSize(labelFontSize, standard ? 1 : scale);

    const cx = width * (sideLegend ? .27 : .5);
    const sumText = total.toLocaleString(locale || 'zh', { maximumFractionDigits: 3 });
    const fontSize = Math.min(24, Math.floor(radius * 1.8 / Math.max(3, sumText.length)));
    const centerText = doughnut && fontSize >= 11 ? [{
        type: 'text' as const, x: cx, y: plotHeight / 2, silent: true,
        style: {
            align: 'center' as const, verticalAlign: 'middle' as const,
            text: radius > 47 ? (locale?.startsWith('en') ? '{label|Total}\n' : '{label|合计}\n') + sumText : sumText,
            fontSize, fontWeight: 600, fill: resolvedLabelColor,
            rich: { label: { fontSize: 12, lineHeight: 21, fill: colors.textSecondary } },
        },
    }] : undefined;
    return {
        backgroundColor: 'transparent',
        color: doughnut ? normalizedData.map(({ name }, i) => {
            const kind = statusKind(name.replace(/^设备/, ''));
            if (!i && primaryColor && primaryColor !== LEGACY_DEFAULT_PRIMARY) return primarySliceColor;
            return (kind && statusPalette[kind]) || palette[i % palette.length] || primarySliceColor;
        }) : palette,
        graphic: hasData ? centerText : {
            type: 'text',
            left: 'center',
            top: 'middle',
            silent: true,
            style: {
                text: locale?.startsWith('en') ? 'No data' : '暂无数据',
                fill: resolvedLabelColor,
                opacity: 0.65,
                fontSize: sliceLabelFontSize,
            },
        },
        tooltip: {
            trigger: 'item',
        },
        legend: {
            show: showLegend,
            type: 'scroll',
            ...(sideLegend ? {
                orient: 'vertical' as const, left: '55%', top: 'middle' as const, height: '90%',
                formatter: (name: string) => {
                    const value = normalizedData.find(item => item.name === name)?.value || 0;
                    return name + '    ' + (total ? Math.round(value * 100 / total) : 0) + '%';
                },
            } : { bottom: 0, width: '94%', left: 'center' as const }),
            itemWidth: 12,
            itemHeight: 8,
            pageIconColor: resolvedLabelColor,
            pageTextStyle: { color: resolvedLabelColor },
            textStyle: {
                color: resolvedLabelColor, fontSize: legendTextFontSize,
                width: Math.max(25, width * (sideLegend ? .42 : .7) - 20), overflow: 'truncate',
            },
        },
        dataset: hasData ? {
            source: normalizedData
        } : undefined,
        series: hasData ? [
            {
                type: 'pie',
                radius: isDoughnut ? [Math.round(radius * (doughnut ? .74 : .62)), radius] : radius,
                center: [doughnut ? cx : '50%', plotHeight / 2],
                itemStyle: {
                    borderRadius: doughnut ? 0 : 5,
                    borderColor: colors?.bg ?? '#fff',
                    borderWidth: 2
                },
                encode: { value: 'value', itemName: 'name' }, // 明确指定 dataset 的字段映射
                labelLine: {
                    length: Math.round(10 * scale),
                    length2: Math.round(15 * scale),
                    smooth: true,
                },
                avoidLabelOverlap: true,
                minAngle: doughnut ? 0 : 10,
                label: {
                    color: resolvedLabelColor,
                    show: !doughnut && !compactMode,
                    fontSize: sliceLabelFontSize,
                    position: compactMode ? 'inside' : 'outer',
                    distanceToLabelLine: 5,
                    formatter: compactMode ? '{d}%' : '{b}: {d}%'
                }
            },
        ] : [],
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
    controls,
    sampleData: { data: SAMPLE_PIE_SERIES },
    standaloneDefaults: { data: SAMPLE_PIE_SERIES },
    previewDefaults: { data: SAMPLE_PIE_SERIES },
    render: (element: HTMLElement, props: Props, ctx: WidgetOverlayContext) => {
        let currentProps = props;
        let colors: WidgetColors = resolveWidgetColors(element);
        // Initialize ECharts
        const chart = echarts.init(element);
        const applyOption = () => chart.setOption(
            buildOption(currentProps, colors, element.clientWidth || 300, element.clientHeight || 200, !!element.closest('[data-widget-density]'), ctx.locale),
            { notMerge: true }
        );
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
            themeObserver.observe(themeTarget, { attributes: true, attributeFilter: ['data-canvas-theme'] });
        }

        return {
            update: (newProps: Props, newCtx: WidgetOverlayContext) => {
                currentProps = newProps;
                colors = resolveWidgetColors(element);

                applyOption();
                if (newCtx.size) scheduleResize();
            },
            destroy: () => {
                ro?.disconnect();
                themeObserver?.disconnect();
                chart.dispose();
            },
        };
    }
});

export default Main;
