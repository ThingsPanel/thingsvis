import type { EmbeddedProviderCatalog } from '../embedded-data-source';

const zhEn = (zh: string, en: string) => ({ zh, en });

export const DASHBOARD_ALARM_SOURCE_ID = 'thingspanel_home_alarm_history';

export const DEVICE_ALARM_STATUS_FIELD_IDS = new Set([
  'device_alarm_active',
  'device_alarm_count',
  'device_alarm_highest_level',
  'device_alarm_color',
  'device_alarm_rows',
  'latest_device_alarm_title',
  'latest_device_alarm_level',
  'latest_device_alarm_time',
]);

export const thingspanelCatalog: EmbeddedProviderCatalog = {
  provider: 'thingspanel',
  runtimeDeviceFields: [
    {
      id: 'is_online',
      label: zhEn('在线状态', 'Online Status'),
      alias: zhEn('在线状态', 'Online Status'),
      type: 'number',
    },
    {
      id: 'online_text',
      label: zhEn('状态描述', 'Status Text'),
      alias: zhEn('状态描述', 'Status Text'),
      type: 'string',
    },
    {
      id: 'online_status_updated_at',
      label: zhEn('状态更新时间', 'Status Updated At'),
      alias: zhEn('状态更新时间', 'Status Updated At'),
      type: 'number',
    },
    {
      id: 'device_alarm_active',
      label: zhEn('当前告警状态', 'Current Alarm Status'),
      alias: zhEn('当前告警状态', 'Current Alarm Status'),
      type: 'number',
    },
    {
      id: 'device_alarm_count',
      label: zhEn('未恢复告警数', 'Uncleared Alarm Count'),
      alias: zhEn('未恢复告警数', 'Uncleared Alarm Count'),
      type: 'number',
    },
    {
      id: 'device_alarm_highest_level',
      label: zhEn('最高告警级别', 'Highest Alarm Level'),
      alias: zhEn('最高告警级别', 'Highest Alarm Level'),
      type: 'string',
    },
    {
      id: 'device_alarm_color',
      label: zhEn('告警颜色', 'Alarm Color'),
      type: 'string',
    },
    {
      id: 'device_alarm_rows',
      label: zhEn('设备告警列表', 'Device Alarm List'),
      type: 'array',
    },
    {
      id: 'latest_device_alarm_title',
      label: zhEn('最近告警名称', 'Latest Alarm Name'),
      alias: zhEn('最近告警名称', 'Latest Alarm Name'),
      type: 'string',
    },
    {
      id: 'latest_device_alarm_level',
      label: zhEn('最近告警级别', 'Latest Alarm Level'),
      alias: zhEn('最近告警级别', 'Latest Alarm Level'),
      type: 'string',
    },
    {
      id: 'latest_device_alarm_time',
      label: zhEn('最近触发时间', 'Latest Alarm Time'),
      alias: zhEn('最近触发时间', 'Latest Alarm Time'),
      type: 'string',
    },
  ],
  dataSources: [
    {
      id: 'thingspanel_device_summary',
      group: 'dashboard',
      label: zhEn('设备统计', 'Device Summary'),
      url: '{{ var.platformApiBaseUrl }}/board/tenant/device/info',
      fields: [
        { id: 'device_total', label: zhEn('设备总数', 'Total Devices'), type: 'number' },
        { id: 'device_online', label: zhEn('在线设备数', 'Online Devices'), type: 'number' },
        { id: 'device_offline', label: zhEn('离线设备数', 'Offline Devices'), type: 'number' },
        { id: 'device_activity', label: zhEn('活跃设备数', 'Active Devices'), type: 'number' },
      ],
      transformation: `
const payload = data && typeof data === 'object' && data.data ? data.data : data;
const total = Number(payload?.device_total ?? 0);
const online = Number(payload?.device_on ?? payload?.device_online ?? 0);
const activity = Number(payload?.device_activity ?? 0);
return {
  device_total: total,
  device_online: online,
  device_offline: Math.max(0, total - online),
  device_activity: activity
};
`,
    },
    {
      id: 'thingspanel_alarm_summary',
      group: 'dashboard',
      label: zhEn('告警设备统计', 'Alarm Device Summary'),
      url: '{{ var.platformApiBaseUrl }}/alarm/device/counts',
      fields: [
        {
          id: 'alarm_device_total',
          label: zhEn('告警设备数', 'Alarm Device Count'),
          type: 'number',
        },
      ],
      transformation: `
const payload = data && typeof data === 'object' && data.data ? data.data : data;
return { alarm_device_total: Number(payload?.alarm_device_total ?? 0) };
`,
    },
    {
      id: 'thingspanel_device_trend',
      group: 'dashboard',
      label: zhEn('设备在线趋势', 'Device Online Trend'),
      url: '{{ var.platformApiBaseUrl }}/board/trend',
      fields: [
        {
          id: 'device_total__history',
          label: zhEn('设备总数趋势', 'Total Device Trend'),
          type: 'array',
        },
        {
          id: 'device_online__history',
          label: zhEn('在线设备数趋势', 'Online Device Trend'),
          type: 'array',
        },
        {
          id: 'device_offline__history',
          label: zhEn('离线设备数趋势', 'Offline Device Trend'),
          type: 'array',
        },
        {
          id: 'device_activity__history',
          label: zhEn('活跃设备数趋势', 'Active Device Trend'),
          type: 'array',
        },
      ],
      transformation: `
const payload = data && typeof data === 'object' && data.data ? data.data : data;
const points = Array.isArray(payload?.points) ? payload.points : Array.isArray(payload) ? payload : [];
const mapSeries = (field) => points.map((point) => ({
  timestamp: point.timestamp ?? point.time ?? point.created_at,
  value: Number(point[field] ?? 0)
}));
return {
  device_total__history: mapSeries('device_total'),
  device_online__history: mapSeries('device_online'),
  device_offline__history: mapSeries('device_offline'),
  device_activity__history: mapSeries('device_online')
};
`,
    },
    {
      id: DASHBOARD_ALARM_SOURCE_ID,
      group: 'dashboard',
      label: zhEn('告警列表', 'Alarm List'),
      url: '{{ var.platformApiBaseUrl }}/alarm/info',
      params: { page: 1, page_size: 10 },
      fields: [
        { id: 'alarm_rows', label: zhEn('告警列表', 'Alarm Rows'), type: 'array' },
        { id: 'alarm_total', label: zhEn('告警总数', 'Alarm Total'), type: 'number' },
        { id: 'latest_alarm', label: zhEn('最新告警', 'Latest Alarm'), type: 'object' },
        {
          id: 'unprocessed_alarm_count',
          label: zhEn('未处理告警数', 'Unprocessed Alarm Count'),
          type: 'number',
        },
        {
          id: 'latest_alarm_level',
          label: zhEn('最新告警级别', 'Latest Alarm Level'),
          type: 'string',
        },
        {
          id: 'latest_alarm_title',
          label: zhEn('最新告警标题', 'Latest Alarm Title'),
          type: 'string',
        },
      ],
      transformation: `
const payload = data && typeof data === 'object' && data.data ? data.data : data;
const rows = Array.isArray(payload?.list)
  ? payload.list
  : Array.isArray(payload?.data)
    ? payload.data
    : Array.isArray(payload)
      ? payload
      : [];
// Native policies use H/M/L, older alarm records also use numeric or named levels.
const normalizeLevel = (raw) => {
  const v = String(raw ?? '').toLowerCase().trim();
  if (v === 'h' || v === '1' || v === 'critical' || v === 'high' || v === 'serious') return 'critical';
  if (v === 'm' || v === '2' || v === 'warning' || v === 'medium' || v === 'warn') return 'warning';
  return 'info';
};
// Format ISO/timestamp to HH:mm local time.
const fmtTime = (raw) => {
  if (!raw) return '';
  try {
    const d = new Date(typeof raw === 'number' && raw < 1e12 ? raw * 1000 : raw);
    if (isNaN(d.getTime())) return String(raw);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  } catch { return String(raw); }
};
const normalizedRows = rows.map((row) => ({
  ...row,
  level: normalizeLevel(row?.alarm_level ?? row?.level),
  title: String(row?.name ?? row?.alarm_name ?? row?.title ?? '') + (row?.state === 'cleared' ? ' · 已恢复' : ''),
  detail: String(row?.description || row?.content || row?.alarm_description || row?.message || ''),
  source: String(row?.device_name ?? row?.processor_name ?? row?.processor ?? row?.source ?? ''),
  time: fmtTime(row?.alarm_time ?? row?.create_at ?? row?.created_at ?? row?.time),
  status: String(row?.processing_result ?? row?.alarm_status ?? row?.status ?? ''),
}));
const latest = normalizedRows[0] ?? null;
return {
  alarm_rows: normalizedRows,
  alarm_total: Number(payload?.total ?? rows.length ?? 0),
  latest_alarm: latest,
  unprocessed_alarm_count: payload?.unprocessed_alarm_count !== undefined
    ? payload.unprocessed_alarm_count
    : normalizedRows.filter((row) => row.processing_result === 'UND').length,
  latest_alarm_level: latest?.level ?? 'info',
  latest_alarm_title: latest?.title ?? '',
};
`,
    },

    {
      id: 'thingspanel_home_latest_telemetry',
      group: 'dashboard',
      label: zhEn('最近数据上报', 'Latest Telemetry Uploads'),
      url: '{{ var.platformApiBaseUrl }}/device/telemetry/latest',
      fields: [
        {
          id: 'latest_devices',
          label: zhEn('最近活跃设备', 'Latest Active Devices'),
          type: 'array',
        },
        {
          id: 'latest_telemetry_rows',
          label: zhEn('最近上报数据', 'Latest Telemetry Rows'),
          type: 'array',
        },
        {
          id: 'latest_device_count',
          label: zhEn('最近活跃设备数', 'Latest Active Device Count'),
          type: 'number',
        },
      ],
      transformation: `
const payload = data && typeof data === 'object' && data.data ? data.data : data;
const devices = Array.isArray(payload) ? payload : [];
const latestDevices = devices.map((device) => ({
  device_id: device?.device_id ?? '',
  device_name: device?.device_name ?? '',
  is_online: Number(device?.is_online ?? 0),
  last_push_time: device?.last_push_time ?? '',
  telemetry_data: Array.isArray(device?.telemetry_data) ? device.telemetry_data : []
}));
// Format ISO/timestamp to HH:mm:ss local time.
const fmtTime = (raw) => {
  if (!raw) return '';
  try {
    const d = new Date(typeof raw === 'number' && raw < 1e12 ? raw * 1000 : raw);
    if (isNaN(d.getTime())) return String(raw);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  } catch { return String(raw); }
};
const rows = latestDevices.flatMap((device) =>
  (Array.isArray(device.telemetry_data) ? device.telemetry_data : []).map((item) => ({
    // Table-ready fields: name / metric / value / time
    name: device.device_name,
    metric: String(item?.label ?? item?.key ?? ''),
    value: item?.unit ? String(item.value ?? '') + ' ' + item.unit : String(item?.value ?? ''),
    time: fmtTime(device.last_push_time),
    // Raw fields kept for advanced bindings
    device_id: device.device_id,
    key: item?.key ?? '',
    raw_value: item?.value,
    is_online: device.is_online,
  }))
);
return {
  latest_devices: latestDevices,
  latest_telemetry_rows: rows,
  latest_device_count: latestDevices.length
};
`,
    },

    {
      id: 'thingspanel_current_device_telemetry_snapshot',
      group: 'current-device',
      label: zhEn('当前设备遥测值', 'Current Device Telemetry'),
      url: '{{ var.platformApiBaseUrl }}/telemetry/datas/current/{{ var.deviceId }}',
      fields: [],
      transformation: `
const payload = data && typeof data === 'object' && data.data ? data.data : data;
const rows = Array.isArray(payload) ? payload : Array.isArray(payload?.telemetry_data) ? payload.telemetry_data : [];
if (rows.length === 0 && payload && typeof payload === 'object' && !Array.isArray(payload)) {
  return payload;
}
return rows.reduce((acc, item) => {
  const key = item?.key ?? item?.id ?? item?.identifier;
  if (!key) return acc;
  acc[key] = item?.value;
  acc[String(key) + '__meta'] = {
    label: item?.label ?? item?.name ?? key,
    unit: item?.unit ?? '',
    ts: item?.ts ?? item?.timestamp ?? item?.time ?? ''
  };
  return acc;
}, {});
`,
    },
    {
      id: 'thingspanel_current_device_status_history',
      group: 'current-device-history',
      label: zhEn('设备在线状态变更记录', 'Device Online Status History'),
      url: '{{ var.platformApiBaseUrl }}/device/status/history',
      params: { device_id: '{{ var.deviceId }}', page: 1, page_size: 50 },
      fields: [
        {
          id: 'online_status_rows',
          label: zhEn('状态变更记录', 'Status Change Rows'),
          type: 'array',
        },
        {
          id: 'online_status_total',
          label: zhEn('状态变更次数', 'Status Change Count'),
          type: 'number',
        },
        {
          id: 'online_status__series',
          label: zhEn('在线状态变化趋势', 'Online Status Trend'),
          type: 'array',
        },
      ],
      transformation: `
const payload = data && typeof data === 'object' && data.data ? data.data : data;
const rows = Array.isArray(payload?.list) ? payload.list : Array.isArray(payload) ? payload : [];
return {
  online_status_rows: rows.map((row) => ({
    id: row?.id,
    device_id: row?.device_id ?? '',
    status: Number(row?.status ?? 0),
    status_text: Number(row?.status ?? 0) === 1 ? '在线' : '离线',
    change_time: row?.change_time ?? row?.created_at ?? row?.time ?? ''
  })),
  online_status_total: Number(payload?.total ?? rows.length ?? 0),
  online_status__series: rows.map((row) => ({
    timestamp: row?.change_time ?? row?.created_at ?? row?.time ?? '',
    value: Number(row?.status ?? 0)
  }))
};
`,
    },
    {
      id: 'thingspanel_current_device_alarm_history',
      group: 'current-device-history',
      label: zhEn('设备告警历史', 'Device Alarm History'),
      url: '{{ var.platformApiBaseUrl }}/alarm/info/history',
      params: { device_id: '{{ var.deviceId }}', page: 1, page_size: 10, include_status: true },
      fields: [
        {
          id: 'device_alarm_active',
          label: zhEn('当前告警状态', 'Current Alarm Status'),
          type: 'boolean',
        },
        {
          id: 'device_alarm_rows',
          label: zhEn('设备告警列表', 'Device Alarm Rows'),
          type: 'array',
        },
        {
          id: 'device_alarm_total',
          label: zhEn('设备告警总数', 'Device Alarm Total'),
          type: 'number',
        },
      ],
      transformation: `
const payload = data && typeof data === 'object' && data.data ? data.data : data;
const rows = Array.isArray(payload?.list)
  ? payload.list
  : Array.isArray(payload?.data)
    ? payload.data
    : Array.isArray(payload)
      ? payload
      : [];
const total = Number(payload?.total ?? rows.length);
let alarmActive = payload?.status?.alarm;
// A partial history page cannot establish whether an older rule is still active.
if (alarmActive === undefined && Array.isArray(payload?.list) && rows.length === total) {
  const seen = new Set();
  alarmActive = rows.some((row) => {
    const key = JSON.stringify([row.alarm_config_id, row.scene_automation_id, row.group_id]);
    if (seen.has(key)) return false;
    seen.add(key);
    return ['H', 'M', 'L'].includes(row.alarm_status);
  });
}
return {
  device_alarm_active: alarmActive,
  device_alarm_rows: rows.map((row) => ({
    ...row,
    device_name: row?.device_name ?? row?.alarm_device_list?.[0]?.name ?? '',
    title: (row?.alarm_config_name || row?.name || '') + (row?.alarm_status === 'N' ? ' · 已恢复' : ''),
    detail: row?.description || row?.content || '',
    source: row?.alarm_device_list?.map((d) => d.name).join('、') ?? '',
    level: ({ H: 'critical', M: 'warning', L: 'info', N: 'success' })[row?.alarm_status] ?? 'info',
    status: row?.alarm_status ?? row?.status ?? '',
    message: row?.description || row?.content || row?.message || '',
    time: row?.create_at ?? row?.create_time ?? row?.created_at ?? row?.time ?? ''
  })),
  device_alarm_total: total
};
`,
    },
    {
      id: 'thingspanel_tenant_summary',
      group: 'dashboard',
      label: zhEn('租户统计', 'Tenant Summary'),
      url: '{{ var.platformApiBaseUrl }}/board/tenant',
      fields: [
        { id: 'tenant_total', label: zhEn('租户总数', 'Tenant Total'), type: 'number' },
        {
          id: 'tenant_added_yesterday',
          label: zhEn('昨日新增租户', 'New Tenants Yesterday'),
          type: 'number',
        },
        {
          id: 'tenant_added_month',
          label: zhEn('本月新增租户', 'New Tenants This Month'),
          type: 'number',
        },
        {
          id: 'tenant_growth__history',
          label: zhEn('租户增长趋势', 'Tenant Growth Trend'),
          type: 'array',
        },
      ],
      transformation: `
const payload = data && typeof data === 'object' && data.data ? data.data : data;
const year = new Date().getFullYear();
const rows = Array.isArray(payload?.user_list_month) ? payload.user_list_month : [];
return {
  tenant_total: Number(payload?.user_total ?? 0),
  tenant_added_yesterday: Number(payload?.user_added_yesterday ?? 0),
  tenant_added_month: Number(payload?.user_added_month ?? 0),
  tenant_growth__history: rows.map((row) => ({
    timestamp: new Date(year, Number(row.mon ?? 1) - 1, 1).toISOString(),
    value: Number(row.num ?? 0)
  }))
};
`,
    },
    {
      id: 'thingspanel_system_metrics',
      group: 'dashboard',
      label: zhEn('系统资源', 'System Metrics'),
      url: '{{ var.platformApiBaseUrl }}/system/metrics/current',
      fields: [
        { id: 'cpu_usage', label: zhEn('CPU 占用率', 'CPU Usage'), type: 'number' },
        { id: 'memory_usage', label: zhEn('内存占用率', 'Memory Usage'), type: 'number' },
        { id: 'disk_usage', label: zhEn('磁盘占用率', 'Disk Usage'), type: 'number' },
      ],
      transformation: `
const payload = data && typeof data === 'object' && data.data ? data.data : data;
return {
  cpu_usage: Number(payload?.cpu_usage ?? 0),
  memory_usage: Number(payload?.memory_usage ?? 0),
  disk_usage: Number(payload?.disk_usage ?? 0)
};
`,
    },
    {
      id: 'thingspanel_system_metrics_trend',
      group: 'dashboard',
      label: zhEn('系统资源趋势', 'System Metric Trends'),
      url: '{{ var.platformApiBaseUrl }}/system/metrics/history',
      params: { hours: 24 },
      fields: [
        { id: 'cpu_usage__history', label: zhEn('CPU 占用趋势', 'CPU Usage Trend'), type: 'array' },
        {
          id: 'memory_usage__history',
          label: zhEn('内存占用趋势', 'Memory Usage Trend'),
          type: 'array',
        },
        {
          id: 'disk_usage__history',
          label: zhEn('磁盘占用趋势', 'Disk Usage Trend'),
          type: 'array',
        },
      ],
      transformation: `
const payload = data && typeof data === 'object' && data.data ? data.data : data;
const rows = Array.isArray(payload) ? payload : [];
const mapSeries = (usageKey, fallbackKey) => rows.map((row) => ({
  timestamp: row.timestamp ?? row.time ?? row.created_at,
  value: Number(row[usageKey] ?? row[fallbackKey] ?? 0)
}));
return {
  cpu_usage__history: mapSeries('cpu_usage', 'cpu'),
  memory_usage__history: mapSeries('memory_usage', 'memory'),
  disk_usage__history: mapSeries('disk_usage', 'disk')
};
`,
    },
  ],
};
