import { describe, expect, it, vi } from 'vitest';
import type { DataSource } from '@thingsvis/schema';
import { createKernelStore, DataSourceManager } from '@thingsvis/kernel';
import {
  augmentPlatformDataSourcesForNodes,
  collectPlatformBindingRequirements,
  DEFAULT_HISTORY_BUFFER_SIZE,
  syncPlatformAlarmBindings,
} from './platformDatasourceBindings';

function createPlatformDataSource(id: string, config: Record<string, unknown> = {}): DataSource {
  return {
    id,
    name: id,
    type: 'PLATFORM_FIELD',
    config: {
      source: 'platform',
      fieldMappings: {},
      requestedFields: [],
      bufferSize: 0,
      ...config,
    },
  };
}

describe('platformDatasourceBindings', () => {
  it('refreshes newly bound fields until the last widget releases them, preserving cached telemetry', async () => {
    vi.useFakeTimers();
    const post = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {});
    const manager = new DataSourceManager();
    const store = createKernelStore();
    const source = createPlatformDataSource('__platform_dev-1__', { deviceId: 'dev-1' });
    const bind = (field: string) => [
      { targetProp: 'text', expression: '{{ ds.' + source.id + '.data.' + field + ' }}' },
    ];
    const status = 'device_alarm_active';
    const title = 'latest_device_alarm_title';
    try {
      await manager.registerDataSource(source, false);
      window.dispatchEvent(
        new MessageEvent('message', {
          data: {
            type: 'tv:platform-data',
            payload: { dataSourceId: source.id, fields: { voltage: 220 } },
          },
        }),
      );
      const nodes = store.getState();
      nodes.addNodes(
        ['a', 'b'].map((id) => ({
          id,
          type: 'basic/text',
          position: { x: 0, y: 0 },
          data: bind(status),
        })),
      );
      const before = store.getState().nodesById;
      syncPlatformAlarmBindings(manager, before);
      nodes.updateNode('a', { data: bind(title) });
      syncPlatformAlarmBindings(manager, store.getState().nodesById, before);
      vi.advanceTimersByTime(8000);
      expect(post).toHaveBeenCalledTimes(1);
      expect(post.mock.calls[0]?.[0].payload.fieldIds).toEqual([title, status]);
      expect(manager.getAdapter(source.id)?.getData()).toEqual({ voltage: 220 });

      nodes.removeNodes(['a']);
      syncPlatformAlarmBindings(manager, store.getState().nodesById);
      vi.advanceTimersByTime(8000);
      expect(post.mock.calls[1]?.[0].payload.fieldIds).toEqual([status]);
      nodes.removeNodes(['b']);
      syncPlatformAlarmBindings(manager, store.getState().nodesById);
      vi.advanceTimersByTime(8000);
      expect(post).toHaveBeenCalledTimes(2);
      expect(manager.getConfig(source.id)?.config).toMatchObject({ refreshFields: [] });
    } finally {
      await manager.clearRuntimeDataSources();
      post.mockRestore();
      vi.useRealTimers();
    }
  });

  it.each(['device_alarm_active', 'device_alarm_highest_level'])(
    'subscribes to live state and severity when an old triangle saved only %s',
    (field) => {
      const [source] = augmentPlatformDataSourcesForNodes(
        [],
        [
          {
            type: 'custom/alarm-triangle',
            data: [
              { targetProp: 'level', expression: '{{ ds.__platform_dev-1__.data.' + field + ' }}' },
            ],
          },
        ],
      );
      expect(source?.config).toMatchObject({
        requestedFields: ['device_alarm_active', 'device_alarm_highest_level'],
        refreshFields: ['device_alarm_active', 'device_alarm_highest_level'],
      });
    },
  );

  it('refreshes alarm bindings alongside push-based telemetry', () => {
    const sources = augmentPlatformDataSourcesForNodes(
      [],
      [
        {
          data: [
            { expression: '{{ ds.__platform_dev-1__.data.temperature }}' },
            { expression: '{{ ds.__platform_dev-1__.data.device_alarm_color }}' },
          ],
        },
      ],
    );
    expect(sources[0]?.config).toMatchObject({
      requestedFields: ['temperature', 'device_alarm_color'],
      refreshFields: ['device_alarm_color'],
    });
  });

  it('refreshes native alarm rows when an older host needs a fallback source', () => {
    const [source] = augmentPlatformDataSourcesForNodes(
      [],
      [
        {
          data: [
            {
              expression:
                '{{ ds.__platform_dev-1__?.data?.device_alarm_rows ?? ds.history?.data?.rows }}',
            },
          ],
        },
      ],
    );
    expect(source?.config).toMatchObject({
      requestedFields: ['device_alarm_rows'],
      refreshFields: ['device_alarm_rows'],
    });
  });
  it('collects requested platform fields and history requirements from node bindings', () => {
    const requirements = collectPlatformBindingRequirements([
      {
        type: 'chart/echarts-line',
        data: [
          {
            targetProp: 'data',
            expression: '{{ ds.__platform_dev-1__.data.cpu_usage__history }}',
          },
        ],
      },
      {
        type: 'basic/text',
        props: {
          text: '{{ ds.__platform__.data.temperature }}',
        },
      },
    ]);

    expect(requirements.get('__platform_dev-1__')).toEqual({
      needsHistory: true,
      requestedFields: new Set(['cpu_usage']),
    });
    expect(requirements.has('__platform__')).toBe(false);
  });

  it('augments existing platform data sources so history bindings enable buffers', () => {
    const nextConfigs = augmentPlatformDataSourcesForNodes(
      [createPlatformDataSource('__platform_dev-1__', { deviceId: 'dev-1' })],
      [
        {
          type: 'chart/echarts-line',
          data: [
            {
              targetProp: 'data',
              expression: '{{ ds.__platform_dev-1__.data.cpu_usage__history }}',
            },
          ],
        },
      ],
    );

    const deviceDataSource = nextConfigs.find((config) => config.id === '__platform_dev-1__');
    expect((deviceDataSource?.config as any)?.bufferSize).toBe(DEFAULT_HISTORY_BUFFER_SIZE);
  });

  it('preserves an existing non-zero platform buffer size when enabling history bindings', () => {
    const nextConfigs = augmentPlatformDataSourcesForNodes(
      [createPlatformDataSource('__platform_dev-2__', { deviceId: 'dev-2', bufferSize: 24 })],
      [
        {
          type: 'chart/echarts-line',
          data: [
            {
              targetProp: 'data',
              expression: '{{ ds.__platform_dev-2__.data.memory_usage__history }}',
            },
          ],
        },
      ],
    );

    expect((nextConfigs[0]?.config as any)?.bufferSize).toBe(24);
  });

  it('preserves host-injected deviceId for template platform data sources', () => {
    const nextConfigs = augmentPlatformDataSourcesForNodes(
      [
        createPlatformDataSource('__platform___template____', {
          deviceId: 'real-device-1',
        }),
      ],
      [
        {
          type: 'interaction/value-card',
          data: [
            {
              targetProp: 'value',
              expression: '{{ ds.__platform___template____.data.temperature }}',
            },
          ],
        },
      ],
    );

    expect((nextConfigs[0]?.config as any)?.deviceId).toBe('real-device-1');
    expect((nextConfigs[0]?.config as any)?.requestedFields).toEqual(['temperature']);
  });

  it('creates missing platform data sources from node bindings', () => {
    const nextConfigs = augmentPlatformDataSourcesForNodes(
      [],
      [
        {
          type: 'chart/echarts-line',
          data: [
            {
              targetProp: 'data',
              expression: '{{ ds.__platform_dev-3__.data.cpu_usage__history }}',
            },
          ],
        },
      ],
    );

    expect(nextConfigs).toEqual([
      {
        id: '__platform_dev-3__',
        name: 'Device dev-3',
        type: 'PLATFORM_FIELD',
        config: {
          source: 'platform',
          fieldMappings: {},
          deviceId: 'dev-3',
          requestedFields: ['cpu_usage'],
          bufferSize: DEFAULT_HISTORY_BUFFER_SIZE,
        },
      },
    ]);
  });
});
