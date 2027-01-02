import { resolveAggregation, type HistoryResult, type TimePoint } from './history';
import type { RealtimeHistoryConfig } from './schema';

// Only explicitly native devices use this route. A failed v2 read must never
// silently turn into a v1 query for a potentially unrelated device.
export async function fetchNativeHistory(
  runtime: { base: string; token: string },
  data: RealtimeHistoryConfig['data'],
  key: string,
  bounds: { start: number; end: number },
  signal?: AbortSignal,
): Promise<HistoryResult> {
  if (!runtime.token || !/^[\w-]+$/.test(data.deviceId) || bounds.end <= bounds.start) {
    throw new Error('设备、登录状态或时间范围无效');
  }
  const url = new URL(runtime.base, window.location.origin);
  url.pathname = '/api/v2/devices/' + encodeURIComponent(data.deviceId) + '/readings';
  const { window: interval, fn } = resolveAggregation(data, bounds.end, bounds);
  url.search = new URLSearchParams({
    kind: 'telemetry',
    identifier: key,
    from: new Date(bounds.start).toISOString(),
    to: new Date(bounds.end).toISOString(),
    pageSize: '100',
    ...(interval === 'no_aggregate'
      ? { aggregation: 'raw' }
      : { aggregation: fn, window: interval === '1mo' ? '30d' : interval }),
  }).toString();
  const points: TimePoint[] = [];
  let count = 0;
  for (let page = 1; page <= 10; page++) {
    url.searchParams.set('page', String(page));
    const response = await fetch(url.href, {
      headers: { Authorization: 'Bearer ' + runtime.token },
      redirect: 'error',
      signal,
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const result = (await response.json())?.data;
    if (
      !Array.isArray(result?.items) ||
      !Number.isInteger(result.total) ||
      result.total < count + result.items.length ||
      result.page !== page
    ) {
      throw new Error('历史读数响应异常');
    }
    for (const item of result.items) {
      const time = Date.parse(item?.observedAt);
      if (
        item?.deviceId !== data.deviceId ||
        item.identifier !== key ||
        item.kind !== 'telemetry' ||
        !Number.isFinite(time) ||
        !(item.value === null || Number.isFinite(item.value))
      ) {
        throw new Error('历史读数与设备或指标不匹配');
      }
      points.push({ time, value: item.value });
    }
    count += result.items.length;
    if (count === result.total) {
      points.sort((a, b) => a.time - b.time);
      return { ...bounds, points: points.some((point) => point.value !== null) ? points : [] };
    }
    if (!result.items.length) throw new Error('历史读数分页不完整');
  }
  throw new Error('历史数据超过 1000 条，请缩短时间范围或增大聚合窗口');
}
