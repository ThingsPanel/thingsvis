import { afterEach, describe, expect, it } from 'vitest';
import { platformDeviceStore, usePlatformDeviceStore } from './platformDeviceStore';

afterEach(() => {
  platformDeviceStore.clearDevices();
});

describe('platformDeviceStore', () => {
  it('keeps other selections and does not mark a partial page as a loaded group', () => {
    const { upsertDevice } = usePlatformDeviceStore.getState();
    const device = { deviceId: 'a', deviceName: 'A', groupId: 'g', deviceConfigId: 'c1' };
    upsertDevice(device);
    platformDeviceStore.updateDeviceFields('a', [{ id: 'rpm', name: '转速', type: 'number' }]);
    upsertDevice({ ...device, deviceId: 'b' });
    upsertDevice({ ...device, fields: [] });
    expect(platformDeviceStore.getLoadedGroupIds()).toEqual([]);
    expect(platformDeviceStore.getDevices().map((d) => d.deviceId)).toEqual(['a', 'b']);
    expect(platformDeviceStore.getDevices()[0]?.fields?.[0]?.id).toBe('rpm');
    upsertDevice({ ...device, deviceConfigId: 'c2' });
    expect(platformDeviceStore.getDevices()[0]?.fields).toBeUndefined();
  });

  it('preserves loaded field metadata when groups are refreshed', () => {
    platformDeviceStore.setDevices([
      {
        deviceId: 'dev-1',
        deviceName: 'Device 1',
        groupId: 'group-a',
        fields: [{ id: 'supplyPressure', name: 'Supply pressure', type: 'number' }],
      },
    ]);

    platformDeviceStore.setGroups([{ groupId: 'group-b', groupName: 'Group B' }]);

    expect(platformDeviceStore.getDevices()[0]?.fields).toEqual([
      { id: 'supplyPressure', name: 'Supply pressure', type: 'number' },
    ]);
  });

  it('preserves loaded field metadata when device summaries are refreshed', () => {
    platformDeviceStore.setDevices([
      {
        deviceId: 'dev-1',
        deviceName: 'Device 1',
        groupId: 'group-a',
        deviceConfigId: 'config-1',
        fields: [{ id: 'returnTemp', name: 'Return temperature', type: 'number' }],
      },
    ]);

    platformDeviceStore.setDevices([
      {
        deviceId: 'dev-1',
        deviceName: 'Device 1 renamed',
        groupId: 'group-a',
      },
    ]);

    const [device] = platformDeviceStore.getDevices();
    expect(device?.deviceName).toBe('Device 1 renamed');
    expect(device?.deviceConfigId).toBe('config-1');
    expect(device?.fields).toEqual([
      { id: 'returnTemp', name: 'Return temperature', type: 'number' },
    ]);
  });

  it('preserves loaded field metadata when a group page is refreshed', () => {
    platformDeviceStore.setDevicesForGroup('group-a', [
      {
        deviceId: 'dev-1',
        deviceName: 'Device 1',
        fields: [{ id: 'totalHeat', name: 'Total heat', type: 'number' }],
      },
    ]);

    platformDeviceStore.setDevicesForGroup('group-a', [
      {
        deviceId: 'dev-1',
        deviceName: 'Device 1',
      },
    ]);

    expect(platformDeviceStore.getDevices()[0]?.fields).toEqual([
      { id: 'totalHeat', name: 'Total heat', type: 'number' },
    ]);
  });

  it('does not publish a new store state when device fields are unchanged', () => {
    const fields = [{ id: 'humidity', name: 'Humidity', type: 'number' as const }];
    platformDeviceStore.setDevices([
      {
        deviceId: 'dev-1',
        deviceName: 'Device 1',
        fields,
      },
    ]);
    const before = platformDeviceStore.getDevices();

    platformDeviceStore.updateDeviceFields('dev-1', [{ ...fields[0] }]);

    expect(platformDeviceStore.getDevices()).toBe(before);
  });

  it('keeps the selected device outside the panel component lifecycle', () => {
    platformDeviceStore.setDevices([{ deviceId: 'dev-1', deviceName: 'Device 1' }]);
    platformDeviceStore.setSelectedDeviceId('dev-1');

    expect(platformDeviceStore.getSelectedDeviceId()).toBe('dev-1');
    platformDeviceStore.setDevices([{ deviceId: 'dev-1', deviceName: 'Device 1 updated' }]);
    expect(platformDeviceStore.getSelectedDeviceId()).toBe('dev-1');
  });
});
