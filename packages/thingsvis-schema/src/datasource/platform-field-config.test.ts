import { describe, expect, it } from 'vitest';
import { DataSourceSchema } from './index';

describe('platform field persistence', () => {
  it('keeps native routing, requested fields and device after schema parsing', () => {
    const config = {
      source: 'platform',
      fieldMappings: {},
      deviceId: 'dev-1',
      telemetrySource: 'thingspanel-v2',
      requestedFields: ['pm25', 'pm10'],
      bufferSize: 0,
    };
    expect(
      DataSourceSchema.parse({
        type: 'PLATFORM_FIELD',
        id: '__platform_dev-1__',
        name: '监测设备',
        config,
      }).config,
    ).toEqual(config);
    expect(
      DataSourceSchema.parse({
        type: 'STATIC',
        id: 'local',
        name: '静态',
        config: { value: 0 },
      }).config,
    ).toEqual({ value: 0 });
  });
});
