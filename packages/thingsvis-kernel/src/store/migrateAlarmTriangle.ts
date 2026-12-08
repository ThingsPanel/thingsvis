import type { DataBinding, NodeSchemaType } from '@thingsvis/schema';

const activeField = 'device_alarm_active';
const severityField = 'device_alarm_highest_level';
const latestField = 'latest_device_alarm_level';
export const alarmTriangleFields = { current: [activeField, severityField], latest: [latestField] };
export type AlarmTriangleMode = keyof typeof alarmTriangleFields;

function readDeviceField(binding?: DataBinding) {
  if (
    !binding ||
    typeof binding.expression !== 'string' ||
    binding.transform?.trim() ||
    binding.historyConfig
  )
    return;
  const match =
    /^\{\{\s*ds\.(__platform_[^.\s]+__)\.data(?:\.(\w+)|\[['"](\w+)['"]\])\s*\}\}$/.exec(
      binding.expression.trim(),
    );
  if (match?.[1]) return { sourceId: match[1], field: match[2] ?? match[3] };
}

export function getAlarmTriangleSource(bindings?: DataBinding[]) {
  const source = readDeviceField(bindings?.find((item) => item.targetProp === 'level'));
  if (!source) return;
  const { sourceId, field } = source;
  if (field === latestField) return { sourceId, mode: 'latest' as const };
  if (field === severityField || field === activeField || field === 'device_alarm_count')
    return { sourceId, mode: 'current' as const };
}

/** Select the device once. The status and severity share one platform snapshot. */
export function setAlarmTriangleSource(
  bindings: DataBinding[] | undefined,
  sourceId?: string,
  mode: AlarmTriangleMode = 'current',
) {
  const data = (bindings ?? []).filter(
    (b) => b.targetProp !== 'level' && b.targetProp !== 'active',
  );
  if (sourceId) {
    for (const field of alarmTriangleFields[mode]) {
      const dataSourcePath = 'ds.' + sourceId + '.data';
      const binding = {
        targetProp: field === activeField ? 'active' : 'level',
        dataSourcePath,
        expression: '{{ ' + dataSourcePath + '.' + field + ' }}',
      };
      data.push(binding);
    }
  }
  return {
    data,
    props: {
      level: 'unknown',
      active: null,
      useAlarmStatus: !!sourceId && mode === 'current',
      useLatest: mode === 'latest',
    },
  };
}

export function migrateAlarmTriangle(node: NodeSchemaType): NodeSchemaType {
  if (node.type !== 'custom/alarm-triangle') return node;
  const props = node.props ?? {};
  const oldPalette = typeof props.useLatest !== 'boolean';
  const source = getAlarmTriangleSource(node.data);
  const binding = node.data?.find((item) => item.targetProp === 'level');
  // V1 dashboards could also bind the historical field on a non-platform source.
  const useLatest = source
    ? source.mode === 'latest'
    : oldPalette
      ? /\.data(?:\.latest_device_alarm_level|\[['"]latest_device_alarm_level['"]\])\s*\}\}$/.test(
          binding?.expression.trim() ?? '',
        )
      : props.useLatest;
  let data = node.data;
  let nextProps = props;
  if (oldPalette || props.useLatest !== useLatest) {
    nextProps = { ...props, useLatest, ...(binding ? { level: 'unknown' } : {}) };
  }
  if (oldPalette && typeof props.warningColor === 'string') {
    nextProps.infoColor ??= props.warningColor;
    if (useLatest) {
      nextProps.latestInfoColor ??= props.warningColor;
      nextProps.latestWarningColor ??= props.warningColor;
    }
  }
  if (oldPalette && useLatest && typeof props.criticalColor === 'string') {
    nextProps.latestCriticalColor ??= props.criticalColor;
  }
  if (source) {
    const activeBinding = data?.find((b) => b.targetProp === 'active');
    const active = readDeviceField(activeBinding);
    const current = source.mode === 'current';
    const correctBindings = current
      ? readDeviceField(binding)?.field === severityField &&
        active?.field === activeField &&
        active.sourceId === source.sourceId
      : !activeBinding;
    if (
      !correctBindings ||
      props.useAlarmStatus !== current ||
      props.level !== 'unknown' ||
      props.active != null
    ) {
      const selection = setAlarmTriangleSource(data, source.sourceId, source.mode);
      if (!correctBindings) data = selection.data;
      nextProps = { ...nextProps, ...selection.props };
    }
  }
  if (data === node.data && nextProps === props) return node;
  return { ...node, props: nextProps, data };
}
