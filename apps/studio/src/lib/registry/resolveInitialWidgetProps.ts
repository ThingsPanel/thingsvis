import i18n from 'i18next';
import { resolveEditorServiceConfig } from '../embedded/service-config';
import { extractDefaults } from './schemaUtils';

type ResolveInitialWidgetPropsInput = {
  componentType?: string;
  schema?: unknown;
  standaloneDefaults?: Record<string, unknown>;
  previewDefaults?: Record<string, unknown>;
  sampleData?: Record<string, unknown>;
  fallbackDefaults?: Record<string, unknown>;
};

/**
 * Resolve initial widget props with a fixed priority chain.
 *
 * Priority (highest → lowest):
 *   1. Canonical schema defaults — extracted from the widget's Zod schema
 *      via `extractDefaults()`. This is the ground truth for every field
 *      that has a `.default()` in its Zod definition.
 *
 *   2. standaloneDefaults — demo / standalone-only overrides declared by
 *      the widget author in `WidgetMainModule.standaloneDefaults`.
 *      These are merged **over** schema defaults ONLY when
 *      `mode === 'standalone'`. Embedded hosts ignore them.
 *
 *   3. fallbackDefaults (migration layer) — used ONLY when no Zod schema
 *      is available (legacy widgets). Will be removed once all widgets
 *      provide a schema.
 */
function resolveDefaults({
  schema,
  standaloneDefaults,
  previewDefaults,
  sampleData,
  fallbackDefaults,
}: ResolveInitialWidgetPropsInput): Record<string, unknown> {
  // Priority 1: canonical schema defaults (or migration fallback if no schema)
  const schemaDefaults = schema != null ? extractDefaults(schema) : { ...(fallbackDefaults ?? {}) };

  if (resolveEditorServiceConfig().mode !== 'standalone') {
    const hasEmbeddedDefaults = sampleData != null || previewDefaults != null;

    return {
      ...schemaDefaults,
      ...(hasEmbeddedDefaults ? {} : (standaloneDefaults ?? {})),
      ...(sampleData ?? {}),
      ...(previewDefaults ?? {}),
    };
  }

  // Priority 2: merge standaloneDefaults over schema defaults (standalone only)
  return {
    ...schemaDefaults,
    ...(standaloneDefaults ?? {}),
  };
}

// Apply only at library insertion. Never merge these over a saved instance or snippet.
export function resolveInitialWidgetProps(
  input: ResolveInitialWidgetPropsInput,
): Record<string, unknown> {
  const props = resolveDefaults(input);
  const en = (i18n.resolvedLanguage ?? i18n.language ?? 'zh').startsWith('en');
  switch (input.componentType) {
    case 'interaction/basic-button':
      return { ...props, label: en ? 'View details' : '查看详情', borderRadius: 4 };
    case 'interaction/basic-input':
      return {
        ...props,
        ...(props.placeholder === '请输入...'
          ? {
              placeholder: en ? 'Device name' : '输入设备名称',
            }
          : {}),
        borderRadius: 4,
      };
    case 'interaction/toggle-button':
      return {
        ...props,
        onLabel: en ? 'On' : '开启',
        offLabel: en ? 'Off' : '关闭',
        borderRadius: 4,
      };
    case 'interaction/basic-switch':
      return {
        ...props,
        label: en ? 'Alarm notifications' : '告警通知',
        onColor: '',
        offColor: '',
        icon: '',
      };
    case 'interaction/basic-slider':
      return { ...props, label: en ? 'Warning temperature' : '预警温度', value: 35, unit: '℃' };
    case 'interaction/date-range-picker':
      return { ...props, fontSize: 14, compactTrigger: true };
    case 'interaction/basic-select':
      return {
        ...props,
        borderRadius: 4,
        label: en ? 'Device status' : '设备状态',
        placeholder: en ? 'Device status' : '设备状态',
        options: JSON.stringify([
          { label: en ? 'Online' : '在线', value: 'online' },
          { label: en ? 'Offline' : '离线', value: 'offline' },
          { label: en ? 'Warning' : '告警', value: 'warning' },
        ]),
      };
    case 'interaction/value-card':
      return {
        ...props,
        title: en ? 'Current reading' : '实时读数',
        value: null,
        suffix: '',
        titleFontSize: 16,
        subtitleFontSize: 13,
        suffixFontSize: 13,
        iconPosition: 'topRight',
        icon: 'i-lucide:zap',
        iconSize: 26,
        iconBackgroundColor: '',
      };
    case 'basic/glass-panel':
      return { ...props, tintColor: 'var(--w-primary)', tintStrength: 0.55 };
    case 'basic/icon':
      return { ...props, iconName: 'activity', color: 'var(--w-primary)' };
    case 'basic/text':
      return {
        ...props,
        text: en ? 'Site overview' : '园区运行总览',
        fontSize: 21,
        fontWeight: '600',
        fitWidth: true,
        fontFamily: 'var(--w-font, sans-serif)',
        textAlign: 'center',
        verticalAlign: 'middle',
      };
    case 'basic/digital-clock':
      return { ...props, dateFontSize: 13 };
    case 'decoration/border-corner':
      return { ...props, lineWidth: 2, cornerLength: 18, glowIntensity: 0 };
    case 'decoration/border-scanline':
      return { ...props, borderWidth: 1, glowWidth: 2, glowIntensity: 0.5 };
    case 'decoration/tech-border':
      return { ...props, borderWidth: 1, glowEnabled: false, backgroundColor: 'var(--w-hover)' };
    case 'decoration/section-divider':
      return { ...props, variant: 'dot-chain', useThemeColor: true };
    case 'basic/rectangle':
      return { ...props, fill: 'var(--w-selected, #eef0ff)' };
    case 'basic/circle':
    case 'basic/triangle':
      return { ...props, fill: 'var(--w-primary, #5b5bd6)' };
    case 'basic/straight-line':
      return { ...props, stroke: 'var(--w-text-secondary, #60646c)', strokeWidth: 1 };
    case 'basic/list':
      return {
        ...props,
        listMode: 'ordered',
        numberStyle: 'plain',
        rowGap: 0,
        itemsJson: JSON.stringify(
          (en ? ['Devices', 'Online', 'Offline'] : ['设备总数', '在线设备', '离线设备']).map(
            (left) => ({ icon: '', left, right: '—' }),
          ),
        ),
      };
    case 'basic/badge':
      return {
        ...props,
        text: en ? 'Unknown' : '未知',
        tone: 'default',
        borderWidth: 0,
        shape: 'rounded',
        fontWeight: '400',
        paddingX: 8,
      };
    case 'basic/card':
      return {
        ...props,
        title: en ? 'Shift handover' : '值班交接',
        subtitle: '',
        showSubtitle: false,
        body: en ? 'Check device status and open alerts.' : '核对设备状态与未处理告警。',
        fillColor: 'auto',
        fillOpacity: 1,
        borderColor: 'auto',
        cornerRadius: null,
        paddingSize: null,
        shadowEnabled: false,
      };
    case 'basic/table':
    case 'basic/paged-table':
      return { ...props, headerFontSize: 13, bodyFontSize: 14, cellPadding: 8 };
    case 'custom/alert-list':
      return { ...props, items: null, detailFontSize: 13, timeFontSize: 12, autoScroll: false };
    case 'custom/device-status-card':
      return {
        ...props,
        title: en ? 'Device status' : '设备状态',
        zone: '',
        status: 'unknown',
        statusLabel: '',
        primaryLabel: en ? 'Load' : '当前负载',
        primaryValue: '—',
        secondaryLabel: en ? 'Temperature' : '出口温度',
        secondaryValue: '—',
        progress: null,
        valueFontSize: 32,
        metaFontSize: 13,
      };
    case 'interaction/quick-entry-list':
      return {
        ...props,
        iconSize: 32,
        itemPadding: 4,
        title: en ? 'Quick links' : '快捷入口',
        titleFontSize: 16,
        itemTitleFontSize: 14,
        descriptionFontSize: 13,
        textColor: '',
        descriptionColor: '',
        dividerColor: '',
        hoverColor: '',
        ...(Array.isArray(props.items)
          ? {
              items: props.items.map((item) => ({
                ...item,
                iconColor: '',
                iconBackgroundColor: '',
              })),
            }
          : {}),
      };
    case 'custom/alarm-triangle':
      for (const key of Object.keys(props)) {
        if (key.endsWith('Color')) props[key] = '';
      }
      return { ...props, outlined: true };
    case 'interaction/basic-progress':
      return {
        ...props,
        borderRadius: 3,
        thresholds: [
          { at: 80, color: 'var(--w-status-warning, #f59e0b)' },
          { at: 95, color: 'var(--w-status-critical, #ef4444)' },
        ],
      };
    case 'chart/realtime-history-curve': {
      const config = props.config as { xAxis?: Record<string, unknown> } | undefined;
      if (!config?.xAxis) return props;
      return {
        ...props,
        config: {
          ...config,
          xAxis: {
            ...config.xAxis,
            showTicks: false,
            showGrid: false,
            labelStrategy: 'count',
            labelCount: 5,
          },
        },
      };
    }
    case 'chart/echarts-gauge':
      return {
        ...props,
        lowColor: '',
        mediumColor: '',
        highColor: '',
        unit: '%',
        splitNumber: 5,
        showAxisTicks: false,
        showSplitLines: false,
        axisLabelFontSize: 12,
      };
    case 'chart/echarts-pie':
      return { ...props, isDoughnut: true };
    case 'chart/echarts-line':
      return { ...props, showArea: true };
    case 'media/image':
      return { ...props, objectFit: 'contain', cornerRadius: 4 };
    case 'media/video-player':
      return { ...props, objectFit: 'contain', borderRadius: 4 };
    case 'media/camera-control':
      return { ...props, objectFit: 'contain' };
    case 'industrial/flow-meter':
      return { ...props, lineSymbol: true, baseColor: '', liquidColor: '' };
    case 'industrial/motor':
    case 'industrial/pump':
      return { ...props, lineSymbol: true, baseColor: '' };
    case 'industrial/pressure-gauge':
      return { ...props, lineSymbol: true, dialColor: '', pointerColor: '' };
    case 'industrial/tank':
      return {
        ...props,
        lineSymbol: true,
        tankColor: '',
        liquidColor: '',
        lowColor: '',
        highColor: '',
      };
    case 'industrial/valve':
      return { ...props, lineSymbol: true, openColor: '', closedColor: '' };
    case 'industrial/svg-symbol':
      return {
        ...props,
        selectedIconId: 'custom',
        svgContent:
          '<svg viewBox="0 0 64 64" width="100%" height="100%" stroke="var(--w-primary)" stroke-width="2.5" fill="var(--w-selected)" stroke-linejoin="round"><path d="M32 3L58 17V47L32 61L6 47V17Z"/><path d="M6 17L32 32L58 17M32 32V61" fill="none"/></svg>',
      };
    case 'industrial/pipe':
      return {
        ...props,
        strokeWidth: 8,
        pipeBackground: 'var(--w-primary)',
        pipeColor: 'var(--w-surface)',
        flowColor: 'var(--w-primary)',
        flowLength: 8,
        flowSpacing: 20,
      };
    default:
      return props;
  }
}
