export type JsonObject = Record<string, unknown>;

export type MarketDashboardSnapshot = {
  name: string;
  schemaVersion: string;
  canvasConfig: JsonObject;
  nodes: unknown[];
  dataSources: unknown[];
  variables: unknown[];
};

export type DashboardDeviceReference = {
  sourceDeviceId: string;
  sourceDeviceName?: string;
  dataSourceIds: string[];
  fieldIdentifiers: string[];
};

export type DashboardDeviceRole = {
  sourceDeviceId: string;
  bindingKey: string;
  displayName?: string;
};

export type InstalledDeviceBinding = {
  bindingKey: string;
  localDeviceId: string;
};

const PLATFORM_DATA_SOURCE_ID = /^__platform_(.+)__$/;
// Accept legacy underscores on the internal boundary during rolling upgrades.
// New publishers emit the contract-canonical hyphen form.
const BINDING_DATA_SOURCE_ID = /^__platform_binding_([a-z][a-z0-9_-]*)__$/;
const BINDING_KEY = /^[a-z][a-z0-9_-]{2,63}$/;
const FIELD_EXPRESSION =
  /\{\{\s*ds\.(__platform_.+?__)\.data(?:\.([A-Za-z][A-Za-z0-9_]*)(?:__history)?)?/g;
const HISTORY_FIELD_SUFFIX = '__history';

function isRecord(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function platformDeviceId(dataSourceId: unknown): string | null {
  if (typeof dataSourceId !== 'string') return null;
  if (BINDING_DATA_SOURCE_ID.test(dataSourceId)) return null;
  return PLATFORM_DATA_SOURCE_ID.exec(dataSourceId)?.[1] ?? null;
}

function platformBindingDataSourceId(bindingKey: string): string {
  return `__platform_binding_${bindingKey}__`;
}

function canonicalPlatformDataSourceId(deviceId: string): string {
  return `__platform_${deviceId}__`;
}

function visitStrings(value: unknown, visitor: (value: string) => void): void {
  if (typeof value === 'string') {
    visitor(value);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry) => visitStrings(entry, visitor));
    return;
  }
  if (isRecord(value)) {
    Object.values(value).forEach((entry) => visitStrings(entry, visitor));
  }
}

function collectConfiguredFields(config: JsonObject | undefined): string[] {
  if (!config) return [];
  const fields = new Set<string>();

  if (Array.isArray(config.requestedFields)) {
    config.requestedFields.forEach((field) => {
      if (typeof field === 'string' && field) fields.add(field);
    });
  }

  if (isRecord(config.fieldMappings)) {
    Object.values(config.fieldMappings).forEach((field) => {
      if (typeof field === 'string' && field) fields.add(field);
    });
  }

  return [...fields];
}

export function analyzeMarketDashboard(
  snapshot: MarketDashboardSnapshot,
): DashboardDeviceReference[] {
  const references = new Map<
    string,
    {
      sourceDeviceName?: string;
      dataSourceIds: Set<string>;
      fieldIdentifiers: Set<string>;
    }
  >();
  const dataSourceToDevice = new Map<string, string>();

  for (const value of snapshot.dataSources) {
    if (!isRecord(value)) continue;
    const config = isRecord(value.config) ? value.config : undefined;
    const idDevice = platformDeviceId(value.id);
    const configDevice =
      typeof config?.deviceId === 'string' &&
      config.deviceId !== '' &&
      config.deviceId !== '__template__'
        ? config.deviceId
        : null;
    const deviceId = configDevice ?? idDevice;
    if (!deviceId) continue;

    const entry = references.get(deviceId) ?? {
      dataSourceIds: new Set<string>(),
      fieldIdentifiers: new Set<string>(),
    };
    if (typeof value.name === 'string' && value.name) entry.sourceDeviceName = value.name;
    if (typeof value.id === 'string') {
      entry.dataSourceIds.add(value.id);
      dataSourceToDevice.set(value.id, deviceId);
    }
    collectConfiguredFields(config).forEach((field) => entry.fieldIdentifiers.add(field));
    references.set(deviceId, entry);
  }

  visitStrings(snapshot, (input) => {
    FIELD_EXPRESSION.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = FIELD_EXPRESSION.exec(input)) !== null) {
      const dataSourceId = match[1];
      if (!dataSourceId) continue;
      const deviceId = dataSourceToDevice.get(dataSourceId) ?? platformDeviceId(dataSourceId);
      if (!deviceId) continue;
      const entry = references.get(deviceId) ?? {
        dataSourceIds: new Set<string>(),
        fieldIdentifiers: new Set<string>(),
      };
      entry.dataSourceIds.add(dataSourceId);
      if (match[2]) {
        const fieldIdentifier = match[2].endsWith(HISTORY_FIELD_SUFFIX)
          ? match[2].slice(0, -HISTORY_FIELD_SUFFIX.length)
          : match[2];
        entry.fieldIdentifiers.add(fieldIdentifier);
      }
      references.set(deviceId, entry);
    }
  });

  return [...references.entries()]
    .map(([sourceDeviceId, reference]) => ({
      sourceDeviceId,
      sourceDeviceName: reference.sourceDeviceName,
      dataSourceIds: [...reference.dataSourceIds].sort(),
      fieldIdentifiers: [...reference.fieldIdentifiers].sort(),
    }))
    .sort((left, right) => left.sourceDeviceId.localeCompare(right.sourceDeviceId));
}

function assertRoleMappings(
  references: DashboardDeviceReference[],
  roles: DashboardDeviceRole[],
): Map<string, string> {
  const sourceToBinding = new Map<string, string>();
  const bindingKeys = new Set<string>();

  for (const role of roles) {
    if (!BINDING_KEY.test(role.bindingKey)) {
      throw new Error(`Invalid bindingKey "${role.bindingKey}"`);
    }
    if (sourceToBinding.has(role.sourceDeviceId)) {
      throw new Error(`Duplicate source device mapping "${role.sourceDeviceId}"`);
    }
    if (bindingKeys.has(role.bindingKey)) {
      throw new Error(`Duplicate bindingKey "${role.bindingKey}"`);
    }
    sourceToBinding.set(role.sourceDeviceId, role.bindingKey);
    bindingKeys.add(role.bindingKey);
  }

  for (const reference of references) {
    if (!sourceToBinding.has(reference.sourceDeviceId)) {
      throw new Error(`Missing role mapping for device "${reference.sourceDeviceId}"`);
    }
  }

  const referencedDeviceIds = new Set(references.map((reference) => reference.sourceDeviceId));
  for (const role of roles) {
    if (!referencedDeviceIds.has(role.sourceDeviceId)) {
      throw new Error(`Role maps unknown device "${role.sourceDeviceId}"`);
    }
  }

  return sourceToBinding;
}

function replaceKnownString(input: string, replacements: Map<string, string>): string {
  let result = input;
  for (const [source, replacement] of replacements) {
    result = result.split(source).join(replacement);
  }
  return result;
}

function replaceKnownDataSourceIds(value: unknown, replacements: Map<string, string>): unknown {
  if (typeof value === 'string') {
    return replaceKnownString(value, replacements);
  }
  if (Array.isArray(value)) {
    return value.map((entry) => replaceKnownDataSourceIds(entry, replacements));
  }
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        replaceKnownString(key, replacements),
        replaceKnownDataSourceIds(entry, replacements),
      ]),
    );
  }
  return value;
}

function roleMarker(bindingKey: string): JsonObject {
  return { $deviceBinding: bindingKey };
}

function rawDeviceBindingToken(bindingKey: string): string {
  return `__device_binding_${bindingKey}__`;
}

function replaceDeviceIdFields(
  value: unknown,
  sourceToBinding: Map<string, string>,
  path = 'snapshot',
): unknown {
  if (Array.isArray(value)) {
    return value.map((entry, index) =>
      replaceDeviceIdFields(entry, sourceToBinding, `${path}[${index}]`),
    );
  }
  if (!isRecord(value)) return value;

  const result: JsonObject = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key === 'deviceId' || key === 'device_id') {
      if (typeof entry !== 'string') {
        throw new Error(`Unsupported ${key} field at "${path}.${key}"`);
      }
      // Unconfigured widgets use empty IDs. Omit them because marketplace
      // snapshots must not contain device identity fields, even when empty.
      if (entry === '') continue;
      const bindingKey = sourceToBinding.get(entry);
      if (!bindingKey) {
        throw new Error(`Unmapped device ID "${entry}" at "${path}.${key}"`);
      }
      if ('deviceBinding' in value || 'deviceBinding' in result) {
        throw new Error(`Conflicting device binding fields at "${path}"`);
      }
      result.deviceBinding = roleMarker(bindingKey);
      continue;
    }
    result[key] = replaceDeviceIdFields(entry, sourceToBinding, `${path}.${key}`);
  }
  return result;
}

function exportDataSources(
  dataSources: unknown[],
  sourceToBinding: Map<string, string>,
): { dataSources: unknown[]; dataSourceIdReplacements: Map<string, string> } {
  const replacements = new Map<string, string>();
  const exported = dataSources.map((value) => {
    if (!isRecord(value)) return value;
    const config = isRecord(value.config) ? { ...value.config } : undefined;
    const sourceDeviceId =
      (typeof config?.deviceId === 'string' && config.deviceId !== '' ? config.deviceId : null) ??
      platformDeviceId(value.id);
    if (!sourceDeviceId) return { ...value, ...(config ? { config } : {}) };

    const bindingKey = sourceToBinding.get(sourceDeviceId);
    if (!bindingKey) throw new Error(`Missing role mapping for device "${sourceDeviceId}"`);

    const nextId =
      typeof value.id === 'string' ? platformBindingDataSourceId(bindingKey) : value.id;
    if (typeof value.id === 'string') replacements.set(value.id, String(nextId));

    if (config) {
      delete config.deviceId;
      config.deviceBinding = roleMarker(bindingKey);
    }

    return {
      ...value,
      id: nextId,
      ...(config ? { config } : {}),
    };
  });

  return { dataSources: exported, dataSourceIdReplacements: replacements };
}

function assertNoSourceDeviceIds(value: unknown, sourceDeviceIds: Iterable<string>): void {
  const serialized = JSON.stringify(value);
  for (const sourceDeviceId of sourceDeviceIds) {
    if (serialized.includes(sourceDeviceId)) {
      throw new Error(`Export still contains source device ID "${sourceDeviceId}"`);
    }
  }
}

export function exportMarketDashboard(
  snapshot: MarketDashboardSnapshot,
  roles: DashboardDeviceRole[],
): {
  snapshot: MarketDashboardSnapshot;
  deviceReferences: DashboardDeviceReference[];
} {
  const references = analyzeMarketDashboard(snapshot);
  const sourceToBinding = assertRoleMappings(references, roles);
  const { dataSources, dataSourceIdReplacements } = exportDataSources(
    snapshot.dataSources,
    sourceToBinding,
  );
  const replacements = new Map(dataSourceIdReplacements);
  for (const [sourceDeviceId, bindingKey] of sourceToBinding) {
    replacements.set(sourceDeviceId, rawDeviceBindingToken(bindingKey));
  }

  const withDeviceBindings = replaceDeviceIdFields(
    {
      ...snapshot,
      dataSources,
    },
    sourceToBinding,
  );
  const exported = replaceKnownDataSourceIds(
    withDeviceBindings,
    replacements,
  ) as MarketDashboardSnapshot;

  assertNoSourceDeviceIds(exported, sourceToBinding.keys());
  return { snapshot: exported, deviceReferences: references };
}

function assertInstalledBindings(bindings: InstalledDeviceBinding[]): Map<string, string> {
  const bindingToDevice = new Map<string, string>();
  for (const binding of bindings) {
    if (!BINDING_KEY.test(binding.bindingKey)) {
      throw new Error(`Invalid bindingKey "${binding.bindingKey}"`);
    }
    if (!binding.localDeviceId) {
      throw new Error(`Missing local device for binding "${binding.bindingKey}"`);
    }
    if (bindingToDevice.has(binding.bindingKey)) {
      throw new Error(`Duplicate bindingKey "${binding.bindingKey}"`);
    }
    bindingToDevice.set(binding.bindingKey, binding.localDeviceId);
  }
  return bindingToDevice;
}

function collectRequiredBindingKeys(value: unknown): Set<string> {
  const keys = new Set<string>();
  visitStrings(value, (input) => {
    const match = BINDING_DATA_SOURCE_ID.exec(input);
    if (match?.[1]) keys.add(match[1]);
  });

  const visitMarkers = (entry: unknown): void => {
    if (Array.isArray(entry)) {
      entry.forEach(visitMarkers);
      return;
    }
    if (!isRecord(entry)) return;
    if (typeof entry.$deviceBinding === 'string') keys.add(entry.$deviceBinding);
    Object.values(entry).forEach(visitMarkers);
  };
  visitMarkers(value);
  return keys;
}

function importBindingMarkers(value: unknown, bindingToDevice: Map<string, string>): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => importBindingMarkers(entry, bindingToDevice));
  }
  if (!isRecord(value)) return value;

  if (Object.keys(value).length === 1 && typeof value.$deviceBinding === 'string') {
    const deviceId = bindingToDevice.get(value.$deviceBinding);
    if (!deviceId) throw new Error(`Missing device binding "${value.$deviceBinding}"`);
    return deviceId;
  }

  const result: JsonObject = {};
  for (const [key, entry] of Object.entries(value)) {
    result[key] = importBindingMarkers(entry, bindingToDevice);
  }
  return result;
}

function importDeviceBindingFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(importDeviceBindingFields);
  if (!isRecord(value)) return value;

  const result: JsonObject = {};
  for (const [key, entry] of Object.entries(value)) {
    result[key] = importDeviceBindingFields(entry);
  }

  if (typeof result.deviceBinding === 'string') {
    if ('deviceId' in result) {
      throw new Error('Dashboard import contains conflicting device binding fields');
    }
    result.deviceId = result.deviceBinding;
    delete result.deviceBinding;
  }
  return result;
}

export function importMarketDashboard(
  snapshot: MarketDashboardSnapshot,
  bindings: InstalledDeviceBinding[],
): MarketDashboardSnapshot {
  const bindingToDevice = assertInstalledBindings(bindings);
  const requiredBindingKeys = collectRequiredBindingKeys(snapshot);
  for (const bindingKey of requiredBindingKeys) {
    if (!bindingToDevice.has(bindingKey)) {
      throw new Error(`Missing device binding "${bindingKey}"`);
    }
  }
  for (const bindingKey of bindingToDevice.keys()) {
    if (!requiredBindingKeys.has(bindingKey)) {
      throw new Error(`Unknown device binding "${bindingKey}"`);
    }
  }
  const replacements = new Map<string, string>();
  for (const [bindingKey, deviceId] of bindingToDevice) {
    replacements.set(rawDeviceBindingToken(bindingKey), deviceId);
  }

  visitStrings(snapshot, (input) => {
    const match = BINDING_DATA_SOURCE_ID.exec(input);
    if (!match?.[1]) return;
    const deviceId = bindingToDevice.get(match[1]);
    if (!deviceId) throw new Error(`Missing device binding "${match[1]}"`);
    replacements.set(match[0], canonicalPlatformDataSourceId(deviceId));
  });

  const withDeviceIds = importBindingMarkers(snapshot, bindingToDevice);
  const withConfigDeviceIds = importDeviceBindingFields(withDeviceIds);
  const imported = replaceKnownDataSourceIds(
    withConfigDeviceIds,
    replacements,
  ) as MarketDashboardSnapshot;
  const serialized = JSON.stringify(imported);

  if (
    serialized.includes('$deviceBinding') ||
    serialized.includes('__platform_binding_') ||
    serialized.includes('__device_binding_')
  ) {
    throw new Error('Dashboard import contains unresolved device bindings');
  }

  return imported;
}
