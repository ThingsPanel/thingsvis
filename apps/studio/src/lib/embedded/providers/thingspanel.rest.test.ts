import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from '@thingsvis/schema';
import { dataSourceManager, store } from '../../store';
import { buildEmbeddedProviderDataSources } from '../embedded-data-source-registry';
import { DASHBOARD_ALARM_SOURCE_ID as id } from './thingspanel.catalog';

const origin = 'https://platform.example.com';
const base = origin + '/api/v1';
const core = origin + '/automation-core/v1';
const source = buildEmbeddedProviderDataSources('thingspanel').find(
  (s) => s.id === id,
) as DataSource;
const native = { code: 200, data: { mode: 'native' } };

describe('ThingsPanel dashboard alarm source', () => {
  const request = vi.fn<typeof fetch>();
  const reply = (data: unknown, status = 200) =>
    request.mockResolvedValueOnce(Response.json(data, { status }));
  const urls = () => request.mock.calls.map(([url]) => String(url));
  const data = () => dataSourceManager.getAdapter(id)?.getData();

  beforeEach(() => {
    request.mockReset();
    vi.stubGlobal('fetch', request);
    store.getState().setVariableValue('platformApiBaseUrl', base);
    store.getState().setVariableValue('platformToken', 'session');
  });

  afterEach(async () => {
    await dataSourceManager.resetRuntimeDataSources();
    vi.unstubAllGlobals();
  });

  it('resolves the saved binding with native history and counts unacknowledged alarms beyond the page', async () => {
    reply(native);
    reply({
      total: 54,
      alarms: [
        {
          id: 'a1',
          policy_id: 'p1',
          policy_key: 'temperature',
          level: 'M',
          source: 'detector',
          state: 'cleared',
          opened_at: '2026-11-20T08:22:06Z',
          last_evidence: JSON.stringify({
            reasons: [{ key: 'temperature', actual: '39.9', expected: '> 35' }],
          }),
        },
      ],
    });
    reply({ rules: [{ id: 'p1', name: '高温告警', definition: { description: '' } }] });
    reply({ total: 2, alarms: [{ state: 'active', acked_at: 'earlier' }] });
    reply({ total: 2, alarms: [{ state: 'active' }] });
    await dataSourceManager.registerDataSource(source, false);

    expect(urls()).toEqual([
      base + '/automation/runtime',
      core + '/alarms?limit=10&offset=0',
      core + '/rules?kind=alarm_policy&limit=200&offset=0',
      core + '/alarms?limit=200&offset=0&state=active',
      core + '/alarms?limit=200&offset=1&state=active',
    ]);
    expect(request.mock.calls[0]?.[1]?.headers).toEqual({ 'x-token': 'session' });
    for (const [, options] of request.mock.calls.slice(1)) {
      expect(options?.headers).toEqual({ Authorization: 'Bearer session' });
      expect(options?.signal).toBe(request.mock.calls[0]?.[1]?.signal);
    }
    expect(data()).toMatchObject({
      alarm_total: 54,
      unprocessed_alarm_count: 1,
      latest_alarm_level: 'warning',
      alarm_rows: [
        {
          id: 'a1',
          title: '高温告警 · 已恢复',
          status: 'cleared',
          source: '条件触发',
          time: expect.stringMatching(/\d{2}:\d{2}/),
          detail: '温度：当前值 39.9，条件 > 35',
        },
      ],
    });
  });

  it('keeps the history when policy or active-count requests fail', async () => {
    reply(native);
    reply({
      total: 11,
      alarms: [{ policy_key: 'high-temperature', level: 'H', state: 'active', source: 'event' }],
    });
    reply({}, 403);
    reply({}, 503);
    await dataSourceManager.registerDataSource(source, false);
    expect(data()).toMatchObject({
      alarm_total: 11,
      unprocessed_alarm_count: null,
      alarm_rows: [{ title: 'high-temperature', level: 'critical', source: '事件触发' }],
    });
  });

  it('rechecks the mode on refresh and never substitutes legacy records for empty native history', async () => {
    reply({ code: 200, data: { mode: 'legacy' } });
    reply({ code: 200, data: { list: [{ name: '旧告警', processing_result: 'UND' }], total: 1 } });
    await dataSourceManager.registerDataSource(source, false);
    expect(data()).toMatchObject({ latest_alarm_title: '旧告警', unprocessed_alarm_count: 1 });

    reply(native);
    reply({ alarms: [], total: 0 });
    await dataSourceManager.refreshDataSource(id);
    expect(data()).toMatchObject({ alarm_rows: [], alarm_total: 0, latest_alarm: null });
    expect(urls()).toEqual([
      base + '/automation/runtime',
      base + '/alarm/info?page=1&page_size=10',
      base + '/automation/runtime',
      core + '/alarms?limit=10&offset=0',
    ]);
  });

  it('keeps pre-runtime installations on the original endpoint', async () => {
    reply({}, 404);
    reply({ code: 200, data: { list: [{ name: '旧告警' }], total: 1 } });
    await dataSourceManager.registerDataSource(source, false);
    expect(data()).toMatchObject({ alarm_total: 1, latest_alarm_title: '旧告警' });
  });

  it('reports an unavailable engine instead of switching databases', async () => {
    reply({}, 503);
    await dataSourceManager.registerDataSource(source, false);
    expect(urls()).toEqual([base + '/automation/runtime']);
    expect(store.getState().dataSources[id]?.status).toBe('error');
  });

  it('does not reroute custom REST sources using the same URL', async () => {
    reply({ data: { list: [], total: 0 } });
    await dataSourceManager.registerDataSource({ ...source, id: 'custom' }, false);
    expect(urls()).toEqual([base + '/alarm/info?page=1&page_size=10']);
  });
});
