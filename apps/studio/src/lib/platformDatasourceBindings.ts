import { type DataBinding, type DataSource, type PlatformFieldConfig } from '@thingsvis/schema';
import {
  alarmTriangleFields,
  getAlarmTriangleSource,
  type DataSourceManager,
  type KernelState,
} from '@thingsvis/kernel';
import { DEVICE_ALARM_STATUS_FIELD_IDS } from './embedded/providers/thingspanel.catalog';

const FIELD_BINDING_EXPR_RE = /\{\{\s*ds\.([^?.\s]+)\??\.data(?:\??\.([^}]+?))?\s*\}\}/g;
export const DEFAULT_HISTORY_BUFFER_SIZE = 100;

type PlatformBindingRequirement = {
  needsHistory: boolean;
  requestedFields: Set<string>;
};

function visitStringLeaves(value: unknown, visitor: (input: string) => void): void {
  if (typeof value === 'string') {
    visitor(value);
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((entry) => visitStringLeaves(entry, visitor));
    return;
  }

  if (value && typeof value === 'object') {
    Object.values(value).forEach((entry) => visitStringLeaves(entry, visitor));
  }
}

function isPlatformDataSourceId(dataSourceId: string): boolean {
  return /^__platform_(.+)__$/.test(dataSourceId);
}

function getPlatformDeviceId(dataSourceId: string): string | null {
  const match = /^__platform_(.+)__$/.exec(dataSourceId);
  return match?.[1] ?? null;
}

function getFieldRoot(fieldPath?: string): string | null {
  if (!fieldPath) return null;
  const [root] = fieldPath.split(/[.[\]\s?:+\-*/=!<>&|(),]/).filter(Boolean);
  return root?.trim() ? root.trim() : null;
}

function normalizePlatformFieldRequirement(fieldRoot: string): {
  fieldId: string;
  needsHistory: boolean;
} {
  const needsHistory = fieldRoot.endsWith('__history');
  return {
    fieldId: needsHistory ? fieldRoot.slice(0, -'__history'.length) : fieldRoot,
    needsHistory,
  };
}

export function collectPlatformBindingRequirements(
  nodes: Array<Record<string, unknown>>,
): Map<string, PlatformBindingRequirement> {
  const requirements = new Map<string, PlatformBindingRequirement>();

  const ensureRequirement = (dataSourceId: string): PlatformBindingRequirement => {
    const existing = requirements.get(dataSourceId);
    if (existing) return existing;

    const next: PlatformBindingRequirement = {
      needsHistory: false,
      requestedFields: new Set<string>(),
    };
    requirements.set(dataSourceId, next);
    return next;
  };

  nodes.forEach((node) => {
    // Embedded previews register subscriptions before the kernel upgrades saved nodes.
    if (node.type === 'custom/alarm-triangle' && Array.isArray(node.data)) {
      const source = getAlarmTriangleSource(node.data as DataBinding[]);
      if (source) {
        const fields = ensureRequirement(source.sourceId).requestedFields;
        for (const field of alarmTriangleFields[source.mode]) fields.add(field);
      }
    }
    visitStringLeaves(node, (input) => {
      FIELD_BINDING_EXPR_RE.lastIndex = 0;

      let match: RegExpExecArray | null;
      while ((match = FIELD_BINDING_EXPR_RE.exec(input)) !== null) {
        const dataSourceId = match[1];
        if (!dataSourceId || !isPlatformDataSourceId(dataSourceId)) continue;

        const fieldRoot = getFieldRoot(match[2]);
        if (!fieldRoot) continue;

        const { fieldId, needsHistory } = normalizePlatformFieldRequirement(fieldRoot);
        if (!fieldId) continue;

        const requirement = ensureRequirement(dataSourceId);
        requirement.requestedFields.add(fieldId);
        if (needsHistory) {
          requirement.needsHistory = true;
        }
      }
    });
  });

  return requirements;
}

function normalizeBufferSize(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function getRefreshFields(config: PlatformFieldConfig, requested?: Set<string>): string[] {
  return [
    ...(config.refreshFields ?? []).filter((id) => !DEVICE_ALARM_STATUS_FIELD_IDS.has(id)),
    ...Array.from(requested ?? []).filter((id) => DEVICE_ALARM_STATUS_FIELD_IDS.has(id)),
  ];
}

/** Reconcile all widgets sharing a device when a binding is edited, removed, or undone. */
export function syncPlatformAlarmBindings(
  manager: DataSourceManager,
  nodes: KernelState['nodesById'],
  previous?: KernelState['nodesById'],
): void {
  const current = Object.values(nodes);
  // Moving a widget changes its schema, but does not change its data subscriptions.
  if (
    previous &&
    current.length === Object.keys(previous).length &&
    current.every(({ id, schemaRef }) => {
      const before = previous[id]?.schemaRef;
      return before && before.data === schemaRef.data && before.props === schemaRef.props;
    })
  )
    return;

  const requirements = collectPlatformBindingRequirements(current.map((node) => node.schemaRef));
  for (const source of manager.getAllConfigs()) {
    if (source.type !== 'PLATFORM_FIELD' || !isPlatformDataSourceId(source.id)) continue;
    const fields = getRefreshFields(
      source.config as PlatformFieldConfig,
      requirements.get(source.id)?.requestedFields,
    );
    manager.setPlatformRefreshFields(source.id, fields);
  }
}

export function augmentPlatformDataSourcesForNodes(
  dataSources: DataSource[],
  nodes: Array<Record<string, unknown>>,
  defaultHistoryBufferSize: number = DEFAULT_HISTORY_BUFFER_SIZE,
): DataSource[] {
  const requirements = collectPlatformBindingRequirements(nodes);
  if (requirements.size === 0) return dataSources;

  const inferredBufferSize =
    dataSources
      .map((dataSource) =>
        normalizeBufferSize((dataSource.config as PlatformFieldConfig | undefined)?.bufferSize),
      )
      .filter((bufferSize) => bufferSize > 0)
      .reduce((max, current) => Math.max(max, current), 0) || defaultHistoryBufferSize;

  const nextById = new Map<string, DataSource>(
    dataSources.map((dataSource) => [dataSource.id, dataSource]),
  );

  requirements.forEach((requirement, dataSourceId) => {
    const baseDataSource = nextById.get(dataSourceId);
    const deviceId = getPlatformDeviceId(dataSourceId);
    if (!baseDataSource && !deviceId) return;

    const baseConfig = (baseDataSource?.config ?? {}) as PlatformFieldConfig;
    const existingBufferSize = normalizeBufferSize(baseConfig.bufferSize);
    const nextBufferSize = requirement.needsHistory
      ? Math.max(existingBufferSize, inferredBufferSize)
      : existingBufferSize;
    const refreshFields = getRefreshFields(baseConfig, requirement.requestedFields);

    nextById.set(dataSourceId, {
      ...(baseDataSource ?? {
        id: dataSourceId,
        name: `Device ${deviceId}`,
      }),
      type: 'PLATFORM_FIELD',
      config: {
        ...baseConfig,
        source: baseConfig.source ?? 'platform',
        fieldMappings: baseConfig.fieldMappings ?? {},
        ...(refreshFields.length || baseConfig.refreshFields ? { refreshFields } : {}),
        ...(deviceId && !baseConfig.deviceId ? { deviceId } : {}),
        requestedFields: Array.from(
          new Set([...(baseConfig.requestedFields ?? []), ...requirement.requestedFields]),
        ),
        bufferSize: nextBufferSize,
      },
    } as DataSource);
  });

  return Array.from(nextById.values());
}
