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
  switch (input.componentType) {
    case 'interaction/basic-button':
    case 'interaction/basic-input':
    case 'interaction/basic-select':
    case 'interaction/toggle-button':
      return { ...props, borderRadius: 4 };
    case 'basic/rectangle':
    case 'basic/circle':
    case 'basic/triangle':
      return { ...props, fill: 'var(--w-selected, #dbeafe)' };
    case 'basic/straight-line':
      return { ...props, stroke: 'var(--w-text-muted, #94a3b8)' };
    case 'basic/list':
      return { ...props, rowGap: 0 };
    case 'basic/badge':
      return { ...props, borderWidth: 0, fontWeight: '500', paddingX: 8 };
    case 'basic/card':
      return {
        ...props,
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
      return { ...props, detailFontSize: 13, timeFontSize: 12, autoScroll: false };
    case 'custom/device-status-card':
      return { ...props, valueFontSize: 28 };
    case 'interaction/quick-entry-list':
      return {
        ...props,
        iconSize: 32,
        itemPadding: 8,
        titleFontSize: 16,
        itemTitleFontSize: 14,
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
      return props;
    case 'interaction/basic-progress':
      return {
        ...props,
        borderRadius: 3,
        thresholds: [
          { at: 80, color: 'var(--w-status-warning, #f59e0b)' },
          { at: 95, color: 'var(--w-status-critical, #ef4444)' },
        ],
      };
    case 'chart/echarts-gauge':
      return { ...props, lowColor: '', mediumColor: '', highColor: '' };
    default:
      return props;
  }
}
