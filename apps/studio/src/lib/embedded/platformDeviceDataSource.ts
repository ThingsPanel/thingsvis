import { DEFAULT_PLATFORM_FIELD_CONFIG } from '@thingsvis/schema';
import { dataSourceManager } from '@/lib/store';

export function getDeviceDataSourceId(deviceId: string): string {
  return `__platform_${deviceId}__`;
}

export function parseDeviceDataSourceId(dataSourceId: string): string | null {
  const match = /^__platform_(.+)__$/.exec(dataSourceId);
  return match?.[1] ?? null;
}

export function ensurePlatformDeviceDataSource(device: {
  deviceId: string;
  deviceName?: string;
}): void {
  const dataSourceId = getDeviceDataSourceId(device.deviceId);
  const existing = dataSourceManager.getAllConfigs().find((config) => config.id === dataSourceId);
  const nextName = device.deviceName || `Device ${device.deviceId}`;
  if (existing) {
    if (existing.name === nextName) return;
    dataSourceManager
      .registerDataSource({ ...existing, name: nextName }, false)
      .catch((error) =>
        console.warn('[PlatformDeviceDataSource] Failed to update device data source name', error),
      );
    return;
  }

  const inheritedBufferSize = Math.max(
    0,
    ...dataSourceManager
      .getAllConfigs()
      .filter((config) => parseDeviceDataSourceId(config.id) !== null)
      .map((config) => {
        const bufferSize = (config.config as { bufferSize?: unknown } | undefined)?.bufferSize;
        return typeof bufferSize === 'number' && Number.isFinite(bufferSize) ? bufferSize : 0;
      }),
  );

  dataSourceManager
    .registerDataSource(
      {
        id: dataSourceId,
        name: nextName,
        type: 'PLATFORM_FIELD',
        config: {
          ...DEFAULT_PLATFORM_FIELD_CONFIG,
          source: 'platform',
          deviceId: device.deviceId,
          bufferSize: inheritedBufferSize,
          requestedFields: [],
        },
      },
      false,
    )
    .catch((error) => {
      console.warn('[PlatformDeviceDataSource] Failed to register device data source', error);
    });
}
