import type { NodeSchemaType } from '@thingsvis/schema';

/** V1 used one warning color for both low and medium, and stored only the field binding. */
export function migrateAlarmTriangle(node: NodeSchemaType): NodeSchemaType {
  if (node.type !== 'custom/alarm-triangle' || typeof node.props?.useLatest === 'boolean') {
    return node;
  }
  const props = node.props ?? {};
  const binding = node.data?.find((item) => item.targetProp === 'level');
  const useLatest =
    /\.data(?:\.latest_device_alarm_level|\[['"]latest_device_alarm_level['"]\])\s*\}\}$/.test(
      binding?.expression.trim() ?? '',
    );
  return {
    ...node,
    props: {
      ...props,
      useLatest,
      ...(binding ? { level: 'unknown' } : {}),
      ...(props.infoColor === undefined && typeof props.warningColor === 'string'
        ? { infoColor: props.warningColor }
        : {}),
      ...(useLatest && typeof props.warningColor === 'string'
        ? { latestInfoColor: props.warningColor, latestWarningColor: props.warningColor }
        : {}),
      ...(useLatest && typeof props.criticalColor === 'string'
        ? { latestCriticalColor: props.criticalColor }
        : {}),
    },
  };
}
