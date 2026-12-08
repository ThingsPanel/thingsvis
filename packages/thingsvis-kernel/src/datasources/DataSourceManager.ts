import { DataSource, DataSourceType } from '@thingsvis/schema';
import type { FieldMappingConfig, PlatformFieldConfig } from '@thingsvis/schema';
import { BaseAdapter, type WriteResult } from './BaseAdapter';
import { KernelStore } from '../store/KernelStore';
import { StaticAdapter } from './StaticAdapter';
import { WSAdapter } from './WSAdapter';
import { RESTAdapter } from './RESTAdapter';
import { PlatformFieldAdapter } from './PlatformFieldAdapter';
import { FieldMappingExecutor } from './FieldMappingExecutor';
import { set, del, keys } from 'idb-keyval';
import type { DataSourceSyncAdapter } from './DataSourceSync';
import { NoopSyncAdapter } from './DataSourceSync';

type AdapterConstructor = new () => BaseAdapter;

const STORAGE_KEY_PREFIX = 'thingsvis_ds_';

export type RegisterDataSourceOptions = {
  /**
   * When false, registration stores the config immediately and activates the
   * adapter in the background. This is intended for editor bootstrap so a slow
   * or failing external data source cannot block page initialization.
   */
  blocking?: boolean;
};

/**
 * Maps legacy or variant type strings to canonical DataSourceType values.
 * Handles case-insensitive matching and alternative names.
 */
const LEGACY_TYPE_MAP = new Map<string, DataSourceType>([
  ['static', 'STATIC'],
  ['rest', 'REST'],
  ['ws', 'WS'],
  ['websocket', 'WS'],
  ['mqtt', 'MQTT'],
  ['platform_field', 'PLATFORM_FIELD'],
  ['platform', 'PLATFORM_FIELD'],
]);

/**
 * Normalizes a raw type string to a canonical DataSourceType.
 * Handles lowercase, legacy names, and case-insensitive matching.
 */
function normalizeDataSourceType(raw: string): DataSourceType {
  const mapped = LEGACY_TYPE_MAP.get(raw.toLowerCase());
  if (mapped) {
    return mapped;
  }
  // Fallback: uppercase the raw value (covers already-correct types)
  return raw.toUpperCase() as DataSourceType;
}

/**
 * Storage mode determines persistence strategy:
 * - 'cloud': backend available → persist to cloud only, skip IndexedDB
 * - 'local': backend unavailable → persist to IndexedDB as fallback
 */
type StorageMode = 'cloud' | 'local';

/**
 * DataSourceManager: Manages the lifecycle of all data sources in the kernel.
 * Singleton registry for adapters and their states.
 *
 * Persistence strategy:
 *   cloud mode  → write to backend API via syncAdapter, skip IndexedDB
 *   local mode  → write to IndexedDB (offline / no backend)
 */
export class DataSourceManager {
  private static instance: DataSourceManager;
  private adapters: Map<string, BaseAdapter> = new Map();
  private configs: Map<string, DataSource> = new Map();
  private adapterRegistry: Map<DataSourceType, AdapterConstructor> = new Map();
  /** Resolved (inferred or explicit) trigger mode per data source. */
  private resolvedModes: Map<string, 'auto' | 'manual'> = new Map();
  /** Serializes page-level datasource replacement so adapters cannot overlap across dashboards. */
  private runtimeReplacementQueue: Promise<void> = Promise.resolve();
  private store?: KernelStore;
  private syncAdapter: DataSourceSyncAdapter = new NoopSyncAdapter();
  private storageMode: StorageMode = 'local';

  public constructor() {
    // Register built-in adapters
    this.registerAdapterType('STATIC', StaticAdapter);
    this.registerAdapterType('WS', WSAdapter);
    this.registerAdapterType('REST', RESTAdapter);
    this.registerAdapterType('PLATFORM_FIELD', PlatformFieldAdapter);
  }

  public static getInstance(): DataSourceManager {
    if (!DataSourceManager.instance) {
      console.warn(
        '[DataSourceManager] getInstance() is deprecated. Create a runtime-scoped instance via createRuntimeServices().',
      );
      DataSourceManager.instance = new DataSourceManager();
    }
    return DataSourceManager.instance;
  }

  /**
   * Set the sync adapter for cloud synchronization.
   * Automatically switches storage mode to 'cloud'.
   */
  public setSyncAdapter(adapter: DataSourceSyncAdapter): void {
    this.syncAdapter = adapter;
    this.storageMode = adapter instanceof NoopSyncAdapter ? 'local' : 'cloud';
  }

  /**
   * Query whether cloud backend is active.
   */
  public isCloudMode(): boolean {
    return this.storageMode === 'cloud';
  }

  /** Initializes the manager with the kernel store. */
  public async init(store: KernelStore): Promise<void> {
    this.store = store;

    // Subscribe to variable value changes so data sources that reference
    // {{ var.xxx }} expressions are automatically re-fetched (TASK-23 cascade refresh).
    store.subscribe((state, prevState) => {
      const curr = state.variableValues;
      const prev = prevState.variableValues;
      if (curr && curr !== prev) {
        this.onVariablesChanged(curr);
      }
    });
  }

  /**
   * Called when dashboard variable values change.
   * Notifies adapters whose configs reference {{ var.xxx }} / $var.xxx so they
   * can re-fetch with the updated values.
   */
  private onVariablesChanged(variableValues: Record<string, unknown>): void {
    for (const [id, adapter] of this.adapters.entries()) {
      const config = this.configs.get(id);
      if (!config) continue;
      // Quick check: does the serialised config reference any variable?
      const configJson = JSON.stringify(config.config ?? '');
      if (configJson.includes('var.') || configJson.includes('$var.')) {
        adapter.refreshWithVariables(variableValues).catch((err) => {
          console.error(`[DataSourceManager] refreshWithVariables failed for "${id}":`, err);
        });
      }
    }
  }

  /**
   * Reload all data sources from the cloud backend.
   * Called after authentication when ApiSyncAdapter is ready.
   * Replaces any locally loaded data sources with cloud versions.
   */
  public async reloadFromCloud(): Promise<void> {
    if (this.storageMode !== 'cloud') {
      return;
    }

    try {
      const cloudConfigs = await this.syncAdapter.loadAll();
      const cloudIds = new Set(cloudConfigs.map((c) => c.id));

      // Snapshot adapter ids before any mutations to avoid iterator invalidation
      const existingIds = Array.from(this.adapters.keys());
      const existingStoreIds = Object.keys(this.store?.getState().dataSources ?? {});

      // Disconnect all existing adapters first
      for (const id of existingIds) {
        const adapter = this.adapters.get(id);
        if (adapter) {
          try {
            await adapter.disconnect();
          } catch {
            /* ignore */
          }
        }
        this.adapters.delete(id);
        this.configs.delete(id);
      }

      // Clear from store after all adapters are disconnected to prevent
      // intermediate store mutations from triggering re-renders mid-loop
      for (const id of existingIds) {
        this.store?.getState().removeDataSourceFromStore(id);
      }

      // Also clear any orphan store entries that have no adapter (e.g. from previous sessions)
      for (const id of existingStoreIds) {
        if (!cloudIds.has(id)) {
          this.store?.getState().removeDataSourceFromStore(id);
        }
      }

      // Register all cloud data sources (persist=false, already in cloud)
      for (const config of cloudConfigs) {
        try {
          await this.registerDataSource(config, false);
        } catch (e) {
          console.error(`[DataSourceManager] Failed to load cloud data source ${config.id}:`, e);
        }
      }

      // Clear stale IndexedDB entries that are now managed by cloud
      this.clearLocalStorage().catch(() => {
        /* best effort */
      });
    } catch (e) {
      console.error('[DataSourceManager] Failed to reload from cloud:', e);
      throw e;
    }
  }

  /**
   * Clear all data source entries from IndexedDB.
   */
  private async clearLocalStorage(): Promise<void> {
    const allKeys = await keys();
    const dsKeys = (allKeys as string[]).filter((k) => k.startsWith(STORAGE_KEY_PREFIX));
    await Promise.all(dsKeys.map((k) => del(k)));
  }

  /**
   * Registers a constructor for a specific data source type.
   */
  public registerAdapterType(type: DataSourceType, constructor: AdapterConstructor): void {
    this.adapterRegistry.set(type, constructor);
  }

  /**
   * Determine the effective trigger mode for a data source.
   *
   * Only an explicit `mode: 'manual'` makes a source write-only/control.
   * Legacy configs without `mode` default to `auto`; inferring control from
   * REST method caused normal POST query sources to flip to control after save.
   */
  private resolveEffectiveMode(config: DataSource): 'auto' | 'manual' {
    // Explicit settings always win
    if ('mode' in config && config.mode === 'manual') return 'manual';
    if ('mode' in config && config.mode === 'auto') return 'auto';
    return 'auto';
  }

  /**
   * Initializes and connects a data source based on its configuration.
   * @param persist Whether to save this config to persistent storage (default: true).
   *               In cloud mode → saves to backend API only.
   *               In local mode → saves to IndexedDB only.
   */
  public async registerDataSource(
    config: DataSource,
    persist: boolean = true,
    options: RegisterDataSourceOptions = {},
  ): Promise<void> {
    // Normalize type to canonical uppercase form (handles legacy lowercase types)
    const normalizedType = normalizeDataSourceType(config.type);
    if (normalizedType !== config.type) {
      config = { ...config, type: normalizedType };
    }

    const existing = this.adapters.get(config.id);
    if (existing) {
      // If config hasn't changed, ignore (simple check)
      if (JSON.stringify(this.configs.get(config.id)) === JSON.stringify(config)) {
        return;
      }
      await existing.disconnect();
      // For PLATFORM_FIELD adapters, preserve existing store data during re-registration.
      // These adapters are driven by external push (tv:platform-data / WS), so the cached
      // value remains valid until the next push overwrites it. Clearing it here causes a
      // visible blank flash whenever tv:init updates requestedFields.
      if (normalizedType !== 'PLATFORM_FIELD') {
        this.store?.getState().removeDataSourceFromStore(config.id);
      }
    }

    const AdapterClass = this.adapterRegistry.get(config.type);
    if (!AdapterClass) {
      throw new Error(`[DataSourceManager] No adapter registered for type: ${config.type}`);
    }

    const adapter = new AdapterClass();
    this.adapters.set(config.id, adapter);
    this.configs.set(config.id, config);

    // Persist based on storage mode
    if (persist) {
      if (this.storageMode === 'cloud') {
        // Cloud mode: save to backend only, skip IndexedDB
        try {
          await this.syncAdapter.save(config);
        } catch (e) {
          console.error('[DataSourceManager] Failed to sync to cloud:', e);
          // Fallback: save locally so data is not lost
          set(`${STORAGE_KEY_PREFIX}${config.id}`, config).catch(() => {
            /* ignore */
          });
        }
      } else {
        // Local mode: save to IndexedDB
        set(`${STORAGE_KEY_PREFIX}${config.id}`, config).catch((e) => {
          console.error('[DataSourceManager] Failed to save to local storage:', e);
        });
      }
    }

    const existingStoreState = this.store?.getState().dataSources?.[config.id];
    const shouldWriteLifecycleState =
      Boolean(existingStoreState) || normalizedType !== 'PLATFORM_FIELD';
    // Avoid a synchronous "loading" write for first-time bootstrap registration.
    // Registering many datasources in one passive effect can otherwise trigger a long
    // chain of external-store rerenders and trip React's maximum update depth warning.
    if (shouldWriteLifecycleState) {
      this.store?.getState().setDataSourceState(config.id, {
        status: 'loading',
        lastUpdated: Date.now(),
      });
    }

    // Wire up adapter events to store
    adapter.onData((data, rawData) => {
      // Apply FieldMapping rules (DSP v2) if configured
      const fieldMappings =
        'fieldMappings' in config
          ? ((config as Record<string, unknown>).fieldMappings as FieldMappingConfig | undefined)
          : undefined;
      const processedData =
        fieldMappings && fieldMappings.rules && fieldMappings.rules.length > 0
          ? FieldMappingExecutor.apply(data, fieldMappings)
          : data;
      this.store?.getState().updateDataSourceData(config.id, processedData, rawData);
    });

    adapter.onError((error) => {
      if (shouldWriteLifecycleState) {
        this.store?.getState().setDataSourceState(config.id, {
          status: 'error',
          error: String(error),
          lastUpdated: Date.now(),
        });
      }
    });

    const activateDataSource = async (): Promise<void> => {
      const currentVariableValues = this.store?.getState().variableValues;
      if (currentVariableValues) {
        await adapter.refreshWithVariables(currentVariableValues);
      }

      // Determine trigger mode: 'manual' data sources only prepare (no fetch/polling on load)
      const effectiveMode = this.resolveEffectiveMode(config);
      this.resolvedModes.set(config.id, effectiveMode);

      try {
        if (effectiveMode === 'manual') {
          await adapter.prepare(config);
          if (shouldWriteLifecycleState) {
            this.store?.getState().setDataSourceState(config.id, {
              status: 'idle',
              lastUpdated: Date.now(),
            });
          }
        } else {
          await adapter.connect(config);
          if (shouldWriteLifecycleState) {
            const currentStatus = this.store?.getState().dataSources?.[config.id]?.status;
            if (currentStatus !== 'error') {
              this.store?.getState().setDataSourceState(config.id, {
                status: 'connected',
                lastUpdated: Date.now(),
              });
            }
          }
        }
      } catch (error) {
        if (shouldWriteLifecycleState) {
          this.store?.getState().setDataSourceState(config.id, {
            status: 'error',
            error: error instanceof Error ? error.message : String(error),
            lastUpdated: Date.now(),
          });
        }
        throw error;
      }
    };

    if (options.blocking === false) {
      void activateDataSource().catch((error) => {
        console.warn(`[DataSourceManager] Background activation failed for "${config.id}":`, error);
      });
      return;
    }

    await activateDataSource();
  }

  /**
   * Disconnects and removes a data source.
   */
  public async unregisterDataSource(id: string): Promise<void> {
    const adapter = this.adapters.get(id);

    // Remove from persistent storage based on mode
    if (this.storageMode === 'cloud') {
      try {
        await this.syncAdapter.delete(id);
      } catch (e) {
        console.error('[DataSourceManager] Failed to delete from cloud:', e);
      }
    }
    // Always clean up IndexedDB (may have stale entry)
    del(`${STORAGE_KEY_PREFIX}${id}`).catch(() => {
      /* ignore */
    });

    if (adapter) {
      try {
        await adapter.disconnect();
      } catch (e) {
        console.error('[DataSourceManager] Failed to disconnect adapter:', e);
      }
      this.adapters.delete(id);
      this.configs.delete(id);
      this.resolvedModes.delete(id);
      // Fully remove from store — deleted data sources must not appear in FieldPicker
      this.store?.getState().removeDataSourceFromStore(id);
    }
  }

  public getAdapter(id: string): BaseAdapter | undefined {
    return this.adapters.get(id);
  }

  /**
   * Trigger an on-demand data re-fetch for a specific data source.
   * Used after write operations or when UI needs to force-refresh.
   *
   * @param id  Data source id to refresh
   */
  public async refreshDataSource(id: string): Promise<void> {
    const adapter = this.adapters.get(id);
    if (!adapter) return;
    try {
      await adapter.refresh();
    } catch (e) {
      console.error(`[DataSourceManager] refreshDataSource failed for '${id}':`, e);
    }
  }

  /**
   * Write a value to the specified data source adapter.
   * Used by ActionSystem `callWrite` action — widget emits → executeAction → writeDataSource.
   *
   * On success, automatically triggers a re-fetch on the SAME data source so the
   * dashboard displays the updated state (read-after-write).
   *
   * @param id       Data source id (as configured in the dashboard)
   * @param payload  Value or command to write (e.g. `true`, `42`, `{key:'on'}`).
   *                 The adapter decides how to serialise and transport this.
   * @returns        WriteResult with `success` flag and optional echo/error.
   */
  public async writeDataSource(id: string, payload: unknown): Promise<WriteResult> {
    const adapter = this.adapters.get(id);
    if (!adapter) {
      return { success: false, error: `[DataSourceManager] No adapter found for id: '${id}'` };
    }
    try {
      const result = await adapter.write(payload);
      // Auto-refresh after successful write — only for 'auto' mode data sources.
      // Manual (control) data sources share read/write URL; refreshing would
      // re-send the control command.
      if (result.success) {
        const mode = this.resolvedModes.get(id) ?? 'auto';
        if (mode === 'auto') {
          adapter.refresh().catch((e) => {
            console.error(`[DataSourceManager] post-write refresh failed for '${id}':`, e);
          });
        }
      }
      return result;
    } catch (e) {
      const err = e instanceof Error ? e.message : String(e);
      console.error(`[DataSourceManager] writeDataSource failed for '${id}':`, e);
      return { success: false, error: err };
    }
  }

  public getConfig(id: string): DataSource | undefined {
    return this.configs.get(id);
  }

  public setPlatformRefreshFields(id: string, fields: string[]): void {
    const source = this.configs.get(id);
    const adapter = this.adapters.get(id);
    if (source?.type !== 'PLATFORM_FIELD' || !(adapter instanceof PlatformFieldAdapter)) return;
    const config = source.config as PlatformFieldConfig;
    const previous = config.refreshFields ?? [];
    if (previous.length === fields.length && fields.every((field) => previous.includes(field)))
      return;
    this.configs.set(id, { ...source, config: { ...config, refreshFields: fields } });
    adapter.setRefreshFields(fields);
  }

  /**
   * Returns the effective trigger mode for a registered data source.
   * This accounts for smart inference (e.g. REST + POST + no polling → manual)
   * even when the persisted config has no explicit `mode` field.
   */
  public getResolvedMode(id: string): 'auto' | 'manual' {
    return this.resolvedModes.get(id) ?? 'auto';
  }

  /**
   * Get all registered data source configurations.
   * Used for saving to project files.
   */
  public getAllConfigs(): DataSource[] {
    return Array.from(this.configs.values());
  }

  /**
   * Disconnects and forgets all runtime data sources without touching
   * persisted cloud/local storage entries.
   *
   * Used when the editor swaps projects or host-init payloads inside the
   * same SPA session and must stop old polling/websocket activity first.
   */
  public async resetRuntimeDataSources(): Promise<void> {
    const existingIds = Array.from(this.adapters.keys());
    const existingStoreIds = Object.keys(this.store?.getState().dataSources ?? {});

    for (const id of existingIds) {
      const adapter = this.adapters.get(id);
      if (adapter) {
        try {
          await adapter.disconnect();
        } catch {
          /* ignore */
        }
      }
      this.adapters.delete(id);
      this.configs.delete(id);
      this.resolvedModes.delete(id);
    }

    for (const id of new Set([...existingIds, ...existingStoreIds])) {
      this.store?.getState().removeDataSourceFromStore(id);
    }
  }

  /**
   * Replace the complete runtime datasource set without touching persistent storage.
   * Dashboard schemas are ownership boundaries: adapters omitted by the next schema
   * must be disconnected, otherwise their polling survives route/dashboard changes.
   */
  public replaceRuntimeDataSources(configs: DataSource[]): Promise<void> {
    const replacement = this.runtimeReplacementQueue
      .catch(() => {
        // A failed previous replacement must not block later dashboards.
      })
      .then(async () => {
        await this.resetRuntimeDataSources();

        for (const config of configs) {
          try {
            await this.registerDataSource(config, false);
          } catch (error) {
            console.error(
              `[DataSourceManager] Failed to activate runtime data source "${config.id}":`,
              error,
            );
          }
        }
      });

    this.runtimeReplacementQueue = replacement;
    return replacement;
  }

  /** Stop all runtime adapters after any in-flight page replacement has settled. */
  public clearRuntimeDataSources(): Promise<void> {
    const cleanup = this.runtimeReplacementQueue
      .catch(() => {
        // Cleanup must still run after a failed replacement.
      })
      .then(() => this.resetRuntimeDataSources());

    this.runtimeReplacementQueue = cleanup;
    return cleanup;
  }

  /**
   * Disconnects all data sources.
   */
  public async dispose(): Promise<void> {
    const ids = Array.from(this.adapters.keys());
    await Promise.all(ids.map((id) => this.unregisterDataSource(id)));
  }
}

/** @deprecated Use runtime.dataSourceManager from createRuntimeServices(). */
export function getLegacyDataSourceManager(): DataSourceManager {
  return DataSourceManager.getInstance();
}

function shouldBypassLegacyProxyAccess(prop: PropertyKey) {
  if (typeof prop === 'symbol') {
    return true;
  }

  const propName = String(prop);

  return [
    '$$typeof',
    '__esModule',
    'compare',
    'defaultProps',
    'displayName',
    'length',
    'name',
    'propTypes',
    'prototype',
    'render',
    'then',
    'toJSON',
    'type',
  ].includes(propName);
}

/**
 * Legacy singleton export kept for direct subpath consumers.
 * Do not re-export this from the package root; React Refresh inspects root
 * exports during HMR and would otherwise trigger the deprecation warning.
 */
export const dataSourceManager = new Proxy({} as DataSourceManager, {
  get(_target, prop, receiver) {
    if (shouldBypassLegacyProxyAccess(prop)) {
      return undefined;
    }

    const instance = getLegacyDataSourceManager();
    const value = Reflect.get(instance as object, prop, receiver);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
  set(_target, prop, value, receiver) {
    return Reflect.set(getLegacyDataSourceManager() as object, prop, value, receiver);
  },
});
