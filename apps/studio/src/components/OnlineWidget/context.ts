import { listFieldPaths } from '../RightPanel/fieldPath';
import { dataSourceManager, store } from '@/lib/store';
import {
  ensurePlatformDeviceDataSource,
  getDeviceDataSourceId,
} from '@/lib/embedded/platformDeviceDataSource';
import { TEMPLATE_DEVICE_ID } from '@/lib/embedded/hostDataSourcePolicy';
import { resolveEditorServiceConfig } from '@/lib/embedded/service-config';
import { usePlatformDeviceStore } from '@/lib/stores/platformDeviceStore';
import { usePlatformFieldStore } from '@/lib/stores/platformFieldStore';

export type InputField = {
  group: string;
  label: string;
  kind: 'number' | 'boolean' | 'string';
  unit: string;
  binding: { dataSourceId: string; fieldPath: string };
  deviceId?: string;
};

export function availableFields(): InputField[] {
  const result: InputField[] = [];
  const devices = [...usePlatformDeviceStore.getState().devices];
  const fields = usePlatformFieldStore.getState().fields;
  const template = resolveEditorServiceConfig().context === 'device-template';
  if (fields.length && !devices.some((d) => d.deviceId === TEMPLATE_DEVICE_ID)) {
    devices.push({ deviceId: template ? TEMPLATE_DEVICE_ID : '', deviceName: '物模型', fields });
  }
  const covered = new Set<string>();
  for (const d of devices) {
    if (!d.fields?.length) continue;
    const dataSourceId = d.deviceId ? getDeviceDataSourceId(d.deviceId) : '__platform__';
    covered.add(dataSourceId);
    for (const f of d.fields) {
      if (
        !f.id ||
        f.type === 'json' ||
        (f.dataType && !['telemetry', 'attribute'].includes(f.dataType))
      )
        continue;
      result.push({
        group: d.deviceName || '物模型',
        label: f.alias || f.name || f.id,
        unit: f.unit || '',
        kind: f.type === 'boolean' ? 'boolean' : f.type === 'string' ? 'string' : 'number',
        deviceId: d.deviceId,
        binding: { dataSourceId, fieldPath: f.id },
      });
    }
  }
  const configs = dataSourceManager.getAllConfigs();
  for (const [dataSourceId, state] of Object.entries(store.getState().dataSources)) {
    if (covered.has(dataSourceId)) continue;
    const group = configs.find((d) => d.id === dataSourceId)?.name || dataSourceId;
    for (const f of listFieldPaths(state?.data).pathInfos) {
      if (
        (f.type === 'number' || f.type === 'string' || f.type === 'boolean') &&
        !f.path.includes('[]')
      )
        result.push({
          group,
          label: f.label || f.path,
          kind: f.type,
          unit: f.unit || '',
          binding: { dataSourceId, fieldPath: f.path },
        });
    }
  }
  return result;
}

export function registerDevices(fields: InputField[]) {
  const registered = new Set<string>();
  for (const { deviceId, group } of fields) {
    if (deviceId && !registered.has(deviceId)) {
      registered.add(deviceId);
      ensurePlatformDeviceDataSource({ deviceId, deviceName: group });
    }
  }
}

// Keep the mapping local. The request only includes labels, units and synthetic keys.
export function describeFields(fields: InputField[], reserved: string[] = []) {
  let i = 0;
  return fields.map(({ label, kind, unit }) => {
    while (reserved.includes('f' + i)) i++;
    return { key: 'f' + i++, label: label.slice(0, 64), kind, unit: unit.slice(0, 16) };
  });
}
