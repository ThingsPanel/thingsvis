import { describe, expect, it } from 'vitest';
import {
  analyzeMarketDashboard,
  exportMarketDashboard,
  importMarketDashboard,
  type MarketDashboardSnapshot,
} from './market-dashboard-template';

function singleDeviceDashboard(): MarketDashboardSnapshot {
  return {
    name: 'Temperature Dashboard',
    schemaVersion: 'thingsvis-1',
    canvasConfig: {},
    nodes: [
      {
        id: 'temperature-card',
        expression: '{{ ds.__platform_device-100__.data.temperature }}',
      },
    ],
    dataSources: [
      {
        id: '__platform_device-100__',
        name: 'Workshop Sensor',
        type: 'PLATFORM_FIELD',
        config: {
          source: 'platform',
          deviceId: 'device-100',
          requestedFields: ['temperature'],
          fieldMappings: {},
        },
      },
    ],
    variables: [],
  };
}

describe('market dashboard template transformation', () => {
  it('analyzes device and field references', () => {
    expect(analyzeMarketDashboard(singleDeviceDashboard())).toEqual([
      {
        sourceDeviceId: 'device-100',
        sourceDeviceName: 'Workshop Sensor',
        dataSourceIds: ['__platform_device-100__'],
        fieldIdentifiers: ['temperature'],
      },
    ]);
  });

  it('normalizes runtime history fields to thing model identifiers', () => {
    const dashboard = singleDeviceDashboard();
    dashboard.nodes.push({
      id: 'humidity-history',
      expression: '{{ ds.__platform_device-100__.data.humidity__history }}',
    });

    expect(analyzeMarketDashboard(dashboard)[0]?.fieldIdentifiers).toEqual([
      'humidity',
      'temperature',
    ]);
  });

  it('exports without source device IDs and imports with a local device', () => {
    const exported = exportMarketDashboard(singleDeviceDashboard(), [
      {
        sourceDeviceId: 'device-100',
        bindingKey: 'temperature-sensor',
        displayName: 'Temperature Sensor',
      },
    ]).snapshot;

    expect(JSON.stringify(exported)).not.toContain('device-100');
    expect(exported.dataSources).toEqual([
      {
        id: '__platform_binding_temperature-sensor__',
        name: 'Workshop Sensor',
        type: 'PLATFORM_FIELD',
        config: {
          source: 'platform',
          requestedFields: ['temperature'],
          fieldMappings: {},
          deviceBinding: { $deviceBinding: 'temperature-sensor' },
        },
      },
    ]);

    const imported = importMarketDashboard(exported, [
      { bindingKey: 'temperature-sensor', localDeviceId: 'local-device-900' },
    ]);

    expect(JSON.stringify(imported)).not.toContain('$deviceBinding');
    expect(imported.nodes).toEqual([
      {
        id: 'temperature-card',
        expression: '{{ ds.__platform_local-device-900__.data.temperature }}',
      },
    ]);
    expect(imported.dataSources).toEqual([
      {
        id: '__platform_local-device-900__',
        name: 'Workshop Sensor',
        type: 'PLATFORM_FIELD',
        config: {
          source: 'platform',
          requestedFields: ['temperature'],
          fieldMappings: {},
          deviceId: 'local-device-900',
        },
      },
    ]);
  });

  it('supports two roles while keeping one dashboard snapshot', () => {
    const dashboard = singleDeviceDashboard();
    dashboard.nodes.push({
      id: 'switch',
      expression: '{{ ds.__platform_switch-200__.data.setPower }}',
    });
    dashboard.dataSources.push({
      id: '__platform_switch-200__',
      name: 'Exhaust Switch',
      type: 'PLATFORM_FIELD',
      config: {
        source: 'platform',
        deviceId: 'switch-200',
        requestedFields: ['setPower'],
        fieldMappings: {},
      },
    });

    const exported = exportMarketDashboard(dashboard, [
      { sourceDeviceId: 'device-100', bindingKey: 'temperature-sensor' },
      { sourceDeviceId: 'switch-200', bindingKey: 'power-switch' },
    ]);

    expect(exported.deviceReferences).toHaveLength(2);
    expect(exported.snapshot.dataSources).toHaveLength(2);

    const imported = importMarketDashboard(exported.snapshot, [
      { bindingKey: 'temperature-sensor', localDeviceId: 'sensor-local' },
      { bindingKey: 'power-switch', localDeviceId: 'switch-local' },
    ]);
    expect(JSON.stringify(imported)).toContain('__platform_sensor-local__');
    expect(JSON.stringify(imported)).toContain('__platform_switch-local__');
  });

  it('replaces nested and embedded source device IDs across the full snapshot', () => {
    const dashboard = singleDeviceDashboard();
    dashboard.nodes.push({
      id: 'custom-device-widget',
      config: {
        deviceId: 'device-100',
        endpoint: '/api/v1/devices/device-100/history',
        lookup: {
          'device-100': 'device-100',
        },
      },
    });

    const exported = exportMarketDashboard(dashboard, [
      { sourceDeviceId: 'device-100', bindingKey: 'temperature-sensor' },
    ]).snapshot;
    const serializedExport = JSON.stringify(exported);
    expect(serializedExport).not.toContain('device-100');
    expect(serializedExport).not.toContain('"deviceId":');
    expect(serializedExport).toContain('__device_binding_temperature-sensor__');

    const imported = importMarketDashboard(exported, [
      { bindingKey: 'temperature-sensor', localDeviceId: 'local-device-900' },
    ]);
    const serializedImport = JSON.stringify(imported);
    expect(serializedImport).not.toContain('__device_binding_');
    expect(serializedImport).toContain('/api/v1/devices/local-device-900/history');
    expect(serializedImport).toContain('"local-device-900":"local-device-900"');
  });

  it('rejects export when any device role is missing', () => {
    expect(() => exportMarketDashboard(singleDeviceDashboard(), [])).toThrow(
      'Missing role mapping for device "device-100"',
    );
  });

  it.each(['deviceId', 'device_id'])(
    'omits empty %s placeholders from device-free exports without changing the dashboard',
    (deviceKey) => {
      const dashboard: MarketDashboardSnapshot = {
        ...singleDeviceDashboard(),
        nodes: [
          {
            type: 'chart/realtime-history-curve',
            props: { config: { data: { [deviceKey]: '', series: [] } } },
          },
        ],
        dataSources: [{ id: 'unconfigured', config: { [deviceKey]: '', requestedFields: [] } }],
      };
      const original = structuredClone(dashboard);

      const exported = exportMarketDashboard(dashboard, []);

      expect(exported.deviceReferences).toEqual([]);
      expect(exported.snapshot.nodes).toEqual([
        {
          type: 'chart/realtime-history-curve',
          props: { config: { data: { series: [] } } },
        },
      ]);
      expect(exported.snapshot.dataSources).toEqual([
        { id: 'unconfigured', config: { requestedFields: [] } },
      ]);
      expect(importMarketDashboard(exported.snapshot, [])).toEqual(exported.snapshot);
      expect(dashboard).toEqual(original);
    },
  );

  it('keeps real device bindings when configured and unconfigured widgets are mixed', () => {
    const dashboard = singleDeviceDashboard();
    dashboard.nodes.push(
      { id: 'unconfigured', props: { config: { data: { deviceId: '' } } } },
      { id: 'configured', props: { config: { data: { deviceId: 'device-100' } } } },
    );
    const original = structuredClone(dashboard);

    const exported = exportMarketDashboard(dashboard, [
      { sourceDeviceId: 'device-100', bindingKey: 'temperature-sensor' },
    ]);
    expect(exported.deviceReferences).toHaveLength(1);
    expect(JSON.stringify(exported.snapshot)).not.toContain('"deviceId":');
    expect(JSON.stringify(exported.snapshot)).not.toContain('device-100');

    const imported = importMarketDashboard(exported.snapshot, [
      { bindingKey: 'temperature-sensor', localDeviceId: 'local-device-900' },
    ]);
    expect(imported.nodes.slice(1)).toEqual([
      { id: 'unconfigured', props: { config: { data: {} } } },
      { id: 'configured', props: { config: { data: { deviceId: 'local-device-900' } } } },
    ]);
    expect(dashboard).toEqual(original);
  });

  it('uses the platform data source ID when deviceId is empty, even without expressions', () => {
    const dashboard = singleDeviceDashboard();
    dashboard.nodes = [];
    dashboard.dataSources = [
      { id: '__platform_device-100__', type: 'PLATFORM_FIELD', config: { deviceId: '' } },
    ];
    const original = structuredClone(dashboard);

    expect(analyzeMarketDashboard(dashboard)).toEqual([
      {
        sourceDeviceId: 'device-100',
        dataSourceIds: ['__platform_device-100__'],
        fieldIdentifiers: [],
      },
    ]);
    expect(() => exportMarketDashboard(dashboard, [])).toThrow(
      'Missing role mapping for device "device-100"',
    );

    const exported = exportMarketDashboard(dashboard, [
      { sourceDeviceId: 'device-100', bindingKey: 'temperature-sensor' },
    ]).snapshot;
    expect(exported.dataSources).toEqual([
      {
        id: '__platform_binding_temperature-sensor__',
        type: 'PLATFORM_FIELD',
        config: { deviceBinding: { $deviceBinding: 'temperature-sensor' } },
      },
    ]);
    expect(
      importMarketDashboard(exported, [
        { bindingKey: 'temperature-sensor', localDeviceId: 'local-device-900' },
      ]).dataSources,
    ).toEqual([
      {
        id: '__platform_local-device-900__',
        type: 'PLATFORM_FIELD',
        config: { deviceId: 'local-device-900' },
      },
    ]);
    expect(dashboard).toEqual(original);
  });

  it.each(['unknown-device', ' '])('still rejects nonempty unmapped device ID %j', (deviceId) => {
    const dashboard = singleDeviceDashboard();
    dashboard.nodes = [{ props: { config: { data: { deviceId } } } }];
    dashboard.dataSources = [];
    expect(() => exportMarketDashboard(dashboard, [])).toThrow('Unmapped device ID');
  });

  it.each([null, 0, {}])('still rejects invalid widget deviceId %j', (deviceId) => {
    const dashboard = singleDeviceDashboard();
    dashboard.nodes = [{ props: { config: { data: { deviceId } } } }];
    dashboard.dataSources = [];
    expect(() => exportMarketDashboard(dashboard, [])).toThrow('Unsupported deviceId field');
  });

  it('rejects import when any binding is missing', () => {
    const exported = exportMarketDashboard(singleDeviceDashboard(), [
      { sourceDeviceId: 'device-100', bindingKey: 'temperature-sensor' },
    ]).snapshot;

    expect(() => importMarketDashboard(exported, [])).toThrow(
      'Missing device binding "temperature-sensor"',
    );
  });

  it('rejects bindings that are not declared by the dashboard snapshot', () => {
    const exported = exportMarketDashboard(singleDeviceDashboard(), [
      { sourceDeviceId: 'device-100', bindingKey: 'temperature_sensor' },
    ]).snapshot;

    expect(() =>
      importMarketDashboard(exported, [
        { bindingKey: 'temperature_sensor', localDeviceId: 'local-device-900' },
        { bindingKey: 'unexpected_device', localDeviceId: 'local-device-901' },
      ]),
    ).toThrow('Unknown device binding "unexpected_device"');
  });
});
