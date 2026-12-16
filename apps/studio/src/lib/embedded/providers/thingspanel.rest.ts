import { RESTAdapter } from '@thingsvis/kernel';
import { DASHBOARD_ALARM_SOURCE_ID } from './thingspanel.catalog';

type Alarm = {
  policy_id: string;
  policy_key: string;
  state: string;
  level: string;
  source?: string;
  opened_at: string;
  acked_at?: string;
  last_evidence?: string;
  dimension?: string;
};

type Policy = { id: string; name: string; definition?: { description?: string } };

function alarmEvidence(value?: string): string {
  if (!value) return '';
  try {
    const reasons = JSON.parse(value)?.reasons;
    if (!Array.isArray(reasons)) return '';
    const labels: Record<string, string> = { temperature: '温度', humidity: '湿度' };
    return reasons
      .map((reason) => {
        const key = reason?.key || '条件';
        const parts = [];
        if (reason?.actual != null) parts.push('当前值 ' + reason.actual);
        if (reason?.expected) parts.push('条件 ' + reason.expected);
        return parts.length ? (labels[key] || key) + '：' + parts.join('，') : reason?.message;
      })
      .filter(Boolean)
      .join('；');
  } catch {
    return /^[{[]/.test(value.trimStart()) ? '' : value;
  }
}

/** Only the built-in dashboard alarm source follows the host's automation runtime. */
export class ThingsPanelRESTAdapter extends RESTAdapter {
  protected override async requestJson(url: string, options: RequestInit): Promise<unknown> {
    if (this.config?.id !== DASHBOARD_ALARM_SOURCE_ID || options.method !== 'GET') {
      return super.requestJson(url, options);
    }

    const endpoint = new URL(url);
    if (!endpoint.pathname.endsWith('/alarm/info')) return super.requestJson(url, options);

    // Resolve on every poll: a host restart can change which engine owns the data.
    const runtime = await fetch(new URL('../automation/runtime', endpoint), options);
    // Older ThingsPanel installations predate the runtime endpoint.
    if (runtime.status === 404) return super.requestJson(url, options);
    if (!runtime.ok) throw new Error('ThingsPanel automation runtime HTTP ' + runtime.status);
    const result = await runtime.json();
    if (result?.code !== 200 || !['native', 'legacy'].includes(result?.data?.mode)) {
      throw new Error('Invalid ThingsPanel automation runtime');
    }
    if (result.data.mode === 'legacy') return super.requestJson(url, options);

    // The native API is on the platform origin, even when Studio is hosted separately.
    const token = new Headers(options.headers).get('x-token');
    if (!token) throw new Error('Missing ThingsPanel platform token');
    const nativeOptions = { headers: { Authorization: 'Bearer ' + token }, signal: options.signal };
    const read = (path: string) =>
      super.requestJson(endpoint.origin + '/automation-core/v1/' + path, nativeOptions);
    const page = Number(endpoint.searchParams.get('page') || 1);
    const limit = Number(endpoint.searchParams.get('page_size') || 10);
    const { alarms, total } = await readAlarms(read, limit, (page - 1) * limit);
    // Read-only viewers may have access to alarms but not to the policy list.
    // A failed summary must not discard history or turn an unknown count into zero.
    const [policies, unprocessed] = await Promise.allSettled([
      alarms.length ? readPolicies(read) : new Map<string, Policy>(),
      alarms.length === total ? countUnprocessed(alarms) : countActiveUnprocessed(read),
    ]);
    options.signal?.throwIfAborted();

    const list = alarms.map((alarm) => {
      const policy =
        policies.status === 'fulfilled' ? policies.value.get(alarm.policy_id) : undefined;
      return {
        ...alarm,
        alarm_config_id: alarm.policy_id,
        name: policy?.name || alarm.policy_key,
        alarm_time: alarm.opened_at,
        alarm_level: alarm.level,
        alarm_status: alarm.state,
        source:
          alarm.source === 'detector'
            ? '条件触发'
            : alarm.source === 'event'
              ? '事件触发'
              : alarm.source,
        description: policy?.definition?.description,
        content: alarmEvidence(alarm.last_evidence) || alarm.dimension || '',
      };
    });
    return {
      data: {
        list,
        total,
        unprocessed_alarm_count: unprocessed.status === 'fulfilled' ? unprocessed.value : null,
      },
    };
  }
}

type Read = (path: string) => Promise<unknown>;

async function readAlarms(read: Read, limit: number, offset: number, active = false) {
  const path = 'alarms?limit=' + limit + '&offset=' + offset + (active ? '&state=active' : '');
  const page = (await read(path)) as { alarms: Alarm[]; total: number };
  if (!Array.isArray(page?.alarms) || !Number.isInteger(page.total)) {
    throw new Error('Invalid ThingsPanel alarm page');
  }
  return page;
}

async function readPolicies(read: Read) {
  const page = (await read('rules?kind=alarm_policy&limit=200&offset=0')) as { rules: Policy[] };
  return new Map(page.rules.map((policy) => [policy.id, policy]));
}

function countUnprocessed(alarms: Alarm[]) {
  return alarms.filter((alarm) => alarm.state === 'active' && !alarm.acked_at).length;
}

// Active alarms can be older than the first page of history. Acknowledging one
// does not necessarily clear it, so the active total alone is not the count.
async function countActiveUnprocessed(read: Read) {
  let count = 0;
  let offset = 0;
  let expected: number | undefined;
  do {
    const { alarms, total } = await readAlarms(read, 200, offset, true);
    expected ??= total;
    if (!alarms.length && offset < expected)
      throw new Error('Incomplete ThingsPanel active alarms');
    count += countUnprocessed(alarms);
    offset += alarms.length;
  } while (offset < expected);
  return count;
}
