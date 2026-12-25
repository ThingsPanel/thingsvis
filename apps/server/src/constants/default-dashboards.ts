export type DefaultDashboardRole = 'SUPER_ADMIN' | 'TENANT_ADMIN';

export interface DefaultDashboardConfig {
  projectName: string;
  dashboardName: string;
  version: number;
  canvasConfig: string;
  nodes: string;
  dataSources: string;
  variables: string;
}

/** Keep the serialized sources functional outside the embedded provider as well. */
function source(
  id: string,
  name: string,
  path: string,
  transformation: string,
  params: Record<string, number> = {},
) {
  return {
    id,
    name,
    type: 'REST',
    mode: 'auto',
    config: {
      url: '{{ var.platformApiBaseUrl }}' + path,
      method: 'GET',
      headers: { 'x-token': '{{ var.platformToken }}' },
      params,
      pollingInterval: 60,
      timeout: 30,
      auth: { type: 'none' },
    },
    transformation,
  };
}

const sources = {
  device_sum: source('device_sum', '平台设备统计', '/board/device', 'return data?.data ?? data'),
  thingspanel_tenant_summary: source(
    'thingspanel_tenant_summary',
    '租户统计',
    '/board/tenant',
    `const payload = data && typeof data === 'object' && data.data ? data.data : data;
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
};`,
    {},
  ),
  thingspanel_system_metrics: source(
    'thingspanel_system_metrics',
    '系统资源',
    '/system/metrics/current',
    `const payload = data && typeof data === 'object' && data.data ? data.data : data;
return {
  cpu_usage: Number(payload?.cpu_usage ?? 0),
  memory_usage: Number(payload?.memory_usage ?? 0),
  disk_usage: Number(payload?.disk_usage ?? 0)
};`,
    {},
  ),
  thingspanel_system_metrics_trend: source(
    'thingspanel_system_metrics_trend',
    '系统资源趋势',
    '/system/metrics/history',
    `const payload = data && typeof data === 'object' && data.data ? data.data : data;
const rows = Array.isArray(payload) ? payload : [];
const mapSeries = (usageKey, fallbackKey) => rows.map((row) => ({
  timestamp: row.timestamp ?? row.time ?? row.created_at,
  value: Number(row[usageKey] ?? row[fallbackKey] ?? 0)
}));
return {
  cpu_usage__history: mapSeries('cpu_usage', 'cpu'),
  memory_usage__history: mapSeries('memory_usage', 'memory'),
  disk_usage__history: mapSeries('disk_usage', 'disk')
};`,
    { hours: 24 },
  ),
  thingspanel_device_summary: source(
    'thingspanel_device_summary',
    '设备统计',
    '/board/tenant/device/info',
    `const payload = data && typeof data === 'object' && data.data ? data.data : data;
const total = Number(payload?.device_total ?? 0);
const online = Number(payload?.device_on ?? payload?.device_online ?? 0);
const activity = Number(payload?.device_activity ?? 0);
return {
  device_total: total,
  device_online: online,
  device_offline: Math.max(0, total - online),
  device_activity: activity
};`,
    {},
  ),
  thingspanel_alarm_summary: source(
    'thingspanel_alarm_summary',
    '告警设备统计',
    '/alarm/device/counts',
    `const payload = data && typeof data === 'object' && data.data ? data.data : data;
return { alarm_device_total: Number(payload?.alarm_device_total ?? 0) };`,
    {},
  ),
  thingspanel_home_alarm_history: source(
    'thingspanel_home_alarm_history',
    '告警列表',
    '/alarm/info',
    `const payload = data && typeof data === 'object' && data.data ? data.data : data;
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
};`,
    { page: 1, page_size: 10 },
  ),
  thingspanel_home_latest_telemetry: source(
    'thingspanel_home_latest_telemetry',
    '最近数据上报',
    '/device/telemetry/latest',
    `const payload = data && typeof data === 'object' && data.data ? data.data : data;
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
};`,
    {},
  ),
  thingspanel_device_trend: source(
    'thingspanel_device_trend',
    '设备在线趋势',
    '/board/trend',
    `const payload = data && typeof data === 'object' && data.data ? data.data : data;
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
};`,
    {},
  ),
};

type Placement = [x: number, y: number, width: number, height: number];

function binding(
  targetProp: string,
  sourceId: keyof typeof sources,
  field: string,
  transform?: string,
) {
  return {
    targetProp,
    expression: '{{ ds.' + sourceId + '.data.' + field + ' }}',
    ...(transform ? { transform } : {}),
  };
}

const gap = 16;
const rowHeight = 24;
const canvasWidth = 1440;
const cols = 24;
const stepX = (canvasWidth - gap) / cols;
const stepY = rowHeight + gap;

function placement([x, y, w, h]: Placement) {
  return {
    position: { x: Math.round(gap + x * stepX), y: gap + y * stepY },
    size: { width: Math.round(w * stepX - gap), height: h * stepY - gap },
    grid: { x, y, w, h, static: false, isDraggable: true, isResizable: true },
  };
}

function widget(
  id: string,
  type: string,
  title: string,
  place: Placement,
  props: Record<string, unknown>,
  ...fields: ReturnType<typeof binding>[]
) {
  return {
    id,
    type,
    ...placement(place),
    props,
    data: fields,
    baseStyle: {
      stylePreset: 'standard',
      opacity: 1,
      // The community host inserts a transparent background if this is omitted.
      background: { color: 'var(--w-surface, #fff)', opacity: 1 },
      card: { enabled: true, appearance: 'auto', title, titleFontSize: 16, showSubtitle: false },
    },
  };
}

function metric(
  id: string,
  column: number,
  title: string,
  icon: string,
  sourceId: keyof typeof sources,
  field: string,
  status: string,
  ...details: ReturnType<typeof binding>[]
) {
  const color = status ? 'var(--w-status-' + status + ')' : 'var(--w-primary)';
  return widget(
    id,
    'interaction/value-card',
    '',
    [column * 6, 0, 6, 4],
    {
      value: null,
      title,
      suffix: field === 'tenant_total' ? '户' : '台',
      subtitleFontSize: 13,
      sparkline: [],
      precision: 0,
      icon: 'i-lucide:' + icon,
      iconPosition: 'topRight',
      iconSize: 32,
      iconColor: color,
      iconBackgroundColor: 'color-mix(in srgb, ' + color + ' 11%, var(--w-surface))',
      titleFontSize: 14,
      valueFontSize: 32,
    },
    binding('value', sourceId, field),
    ...details,
  );
}

function trend(
  id: string,
  place: Placement,
  title: string,
  sourceId: keyof typeof sources,
  field: string,
) {
  return widget(
    id,
    'chart/echarts-line',
    title,
    place,
    {
      data: [],
      showLegend: false,
      primaryColor: 'var(--w-primary)',
      showArea: true,
      smooth: true,
      timeRangePreset: 'all',
      seriesName: title.split(' · ')[0],
    },
    binding('data', sourceId, field),
  );
}

function percent(id: string, title: string, field: ReturnType<typeof binding>, place: Placement) {
  return widget(
    id,
    'chart/echarts-gauge',
    title,
    place,
    {
      data: null,
      max: 100,
      unit: '%',
      precision: 1,
      detailFontSize: 38,
      titleFontSize: 17,
      startAngle: 90,
      endAngle: -270,
      showPointer: false,
      showAxisLabels: false,
      showAxisTicks: false,
      showSplitLines: false,
    },
    field,
  );
}

function link(id: string, title: string, description: string, url: string, icon = 'link') {
  return {
    id,
    title,
    description,
    url,
    icon,
    target: 'auto',
    iconColor: '',
    iconBackgroundColor: '',
  };
}

function shortcuts(id: string, place: Placement, items: ReturnType<typeof link>[]) {
  return widget(id, 'interaction/quick-entry-list', '常用入口', place, {
    items,
    showTitle: false,
    showDivider: true,
    iconSize: 32,
    itemPadding: 10,
    itemTitleFontSize: 14,
    descriptionFontSize: 13,
    textColor: '',
    descriptionColor: '',
    dividerColor: '',
    hoverColor: '',
  });
}

const docs = link(
  'docs',
  '产品文档',
  '接入指南与配置示例',
  'https://docs.thingspanel.cn/zh-Hans/',
  'book-open',
);
const intro = link(
  'intro',
  '产品介绍',
  '观看功能演示',
  'https://pub-dd72232484fd4c78b094868481918d04.r2.dev/thingspanel-intro.mp4',
  'play',
);

const platform = [
  metric(
    'sa-tenant-total',
    0,
    '租户总数',
    'building-2',
    'thingspanel_tenant_summary',
    'tenant_total',
    '',
    binding(
      'subtitle',
      'thingspanel_tenant_summary',
      'tenant_added_month',
      'return "本月新增 " + value + " 户"',
    ),
    binding('sparkline', 'thingspanel_tenant_summary', 'tenant_growth__history'),
  ),
  metric(
    'sa-device-total',
    1,
    '设备总数',
    'server',
    'device_sum',
    'device_total',
    '',
    binding(
      'subtitle',
      'device_sum',
      'device_total',
      'return value > 0 ? "在线率 " + (100 * data.device_on / value).toFixed(1) + "%" : ""',
    ),
  ),
  metric(
    'sa-device-online',
    2,
    '在线设备',
    'wifi',
    'device_sum',
    'device_on',
    'online',
    binding(
      'subtitle',
      'device_sum',
      'device_on',
      'return data.device_total > 0 ? "占比 " + (100 * value / data.device_total).toFixed(1) + "%" : ""',
    ),
  ),
  metric(
    'sa-device-offline',
    3,
    '离线设备',
    'wifi-off',
    'device_sum',
    'device_offline',
    'offline',
    binding(
      'subtitle',
      'device_sum',
      'device_offline',
      'return data.device_total > 0 ? "占比 " + (100 * value / data.device_total).toFixed(1) + "%" : ""',
    ),
  ),
  percent(
    'sa-cpu-gauge',
    'CPU 使用率',
    binding('data', 'thingspanel_system_metrics', 'cpu_usage'),
    [0, 4, 6, 7],
  ),
  trend(
    'sa-memory-trend',
    [6, 4, 9, 7],
    '内存使用率 · 近 24 小时 (%)',
    'thingspanel_system_metrics_trend',
    'memory_usage__history',
  ),
  trend(
    'sa-disk-trend',
    [15, 4, 9, 7],
    '磁盘使用率 · 近 24 小时 (%)',
    'thingspanel_system_metrics_trend',
    'disk_usage__history',
  ),
  widget(
    'sa-growth',
    'chart/echarts-bar',
    '每月新增租户',
    [0, 11, 16, 9],
    { data: [], showLegend: false },
    binding(
      'data',
      'thingspanel_tenant_summary',
      'tenant_growth__history',
      'return value.map(point => ({ name: (new Date(point.timestamp).getMonth() + 1) + "月", value: point.value }))',
    ),
  ),
  shortcuts(
    'sa-help',
    [16, 11, 8, 9],
    [
      link(
        'ai-chat',
        '智能问答',
        '查询设备接入和运维问题',
        'https://aichat.thingspanel.cn/',
        'bot',
      ),
      docs,
      link(
        'open-source',
        '开源项目',
        '查看源代码和版本更新',
        'https://github.com/ThingsPanel',
        'github',
      ),
      intro,
    ],
  ),
];

// The community trend endpoint returns ordered, hourly buckets over the last 48 hours.
// Only compare points with matching timestamps one day apart.
const hourly = 'thingspanel_device_trend';
const previousDay = `if (value.length < 25) return "";
const last = value[value.length - 1];
const base = value[value.length - 25];
if (Date.parse(last.timestamp) - Date.parse(base.timestamp) !== 86400000) return "";
const delta = last.value - base.value;
return delta === 0 ? "较昨日持平" : "较昨日 " + (delta > 0 ? "+" : "") + delta + " 台";`;
const compareOnline = `if (value.length < 49) return value.slice(-25);
const current = value.slice(-25);
const previous = value.slice(-49, -24);
if (!current.every((point, i) => Date.parse(point.timestamp) - Date.parse(previous[i].timestamp) === 86400000)) return current;
return [
  { name: "近 24 小时", data: current },
  { name: "前 24 小时", data: previous.map((p, i) => ({ timestamp: current[i].timestamp, value: p.value })) }
];`;

const tenant = [
  metric(
    'tenant-total',
    0,
    '设备总数',
    'server',
    'thingspanel_device_summary',
    'device_total',
    '',
    binding(
      'subtitle',
      hourly,
      'device_online__history',
      `const points = value.slice(-24);
if (points.length < 24 || Date.parse(points[23].timestamp) - Date.parse(points[0].timestamp) !== 23 * 3600000) return "";
const mean = points.reduce((sum, p) => sum + p.value, 0) / points.length;
return "24h平均在线 " + Math.round(mean).toLocaleString();`,
    ),
  ),
  metric(
    'tenant-online',
    1,
    '在线设备',
    'wifi',
    'thingspanel_device_summary',
    'device_online',
    'online',
    binding('subtitle', hourly, 'device_online__history', previousDay),
    binding('sparkline', hourly, 'device_online__history', 'return value.slice(-25)'),
  ),
  metric(
    'tenant-offline',
    2,
    '离线设备',
    'wifi-off',
    'thingspanel_device_summary',
    'device_offline',
    'offline',
    binding('subtitle', hourly, 'device_offline__history', previousDay),
    binding('sparkline', hourly, 'device_offline__history', 'return value.slice(-25)'),
  ),
  metric(
    'tenant-alerting',
    3,
    '告警设备',
    'bell-ring',
    'thingspanel_alarm_summary',
    'alarm_device_total',
    'warning',
    binding(
      'subtitle',
      'thingspanel_home_alarm_history',
      'latest_alarm_title',
      'return value ? "最新 · " + value : ""',
    ),
  ),
  percent(
    'tenant-ratio',
    '设备在线率',
    binding(
      'data',
      'thingspanel_device_summary',
      'device_online',
      `if (!(data.device_total > 0)) return [];
return [{
  value: Math.min(100, value * 100 / data.device_total),
  name: value.toLocaleString() + ' / ' + data.device_total.toLocaleString() + ' 台'
}];`,
    ),
    [17, 4, 7, 7],
  ),
  widget(
    'tenant-trend',
    'chart/echarts-line',
    '在线设备趋势',
    [0, 4, 17, 7],
    {
      data: [],
      primaryColor: 'var(--w-primary)',
      showLegend: true,
      showArea: false,
      scaleYAxis: true,
      smooth: false,
      timeRangePreset: 'all',
      seriesName: '在线设备',
    },
    binding('data', hourly, 'device_online__history', compareOnline),
  ),
  widget(
    'tenant-alarm-levels',
    'chart/echarts-bar',
    '告警级别分布（最多 10 条）',
    [0, 22, 12, 10],
    { data: [], showLegend: false },
    binding(
      'data',
      'thingspanel_home_alarm_history',
      'alarm_rows',
      `if (!value.length) return [];
return [
  { name: "严重", statusColor: "critical", value: value.filter(row => row.level === "critical").length },
  { name: "警告", statusColor: "warning", value: value.filter(row => row.level === "warning").length },
  { name: "提示", statusColor: "info", value: value.filter(row => row.level === "info").length }
];`,
    ),
  ),
  shortcuts(
    'tenant-links',
    [12, 22, 12, 10],
    [
      link('devices', '设备管理', '接入与管理设备', '/device/manage', 'server'),
      link('alarms', '告警消息', '查看与处理告警', '/alarm/warning-message', 'bell'),
      docs,
      intro,
      link(
        'app',
        '下载移动端',
        '扫码下载应用',
        'https://pub-dd72232484fd4c78b094868481918d04.r2.dev/app-download-medium.jpeg',
        'phone',
      ),
    ],
  ),
  widget(
    'tenant-reports',
    'basic/table',
    '最新数据上报',
    [0, 11, 13, 11],
    {
      columns: [
        { key: 'name', title: '设备名称' },
        { key: 'metric', title: '指标' },
        { key: 'value', title: '数值', align: 'right' },
        { key: 'time', title: '上报时间', align: 'right' },
      ],
      data: [],
      headerFontSize: 13,
      headerWeight: '600',
      bodyFontSize: 13,
      cellPadding: 4,
      showStripe: false,
      showBorder: true,
      scrollEnabled: true,
    },
    binding('data', 'thingspanel_home_latest_telemetry', 'latest_telemetry_rows'),
  ),
  widget(
    'tenant-alarms',
    'custom/alert-list',
    '最新告警',
    [13, 11, 11, 11],
    {
      items: null,
      maxItems: 10,
      autoScroll: false,
      showTime: true,
      showSource: true,
      showDetail: true,
      titleFontSize: 14,
      detailFontSize: 13,
      timeFontSize: 12,
    },
    binding('items', 'thingspanel_home_alarm_history', 'alarm_rows'),
  ),
];

// Keep the chart, status and alert columns aligned with the detail panels below them.
const tenantDesktop: Record<string, Placement> = {
  'tenant-trend': [0, 4, 10, 9],
  'tenant-ratio': [10, 4, 7, 9],
  'tenant-alarms': [17, 4, 7, 9],
  'tenant-reports': [0, 13, 10, 10],
  'tenant-alarm-levels': [10, 13, 7, 10],
  'tenant-links': [17, 13, 7, 10],
};

function dashboard(
  projectName: string,
  dashboardName: string,
  version: number,
  nodes: ReturnType<typeof widget>[],
  dataSources: (keyof typeof sources)[],
  desktop: Record<string, Placement> = {},
): DefaultDashboardConfig {
  // Mobile uses two compact counters per row, then one panel at a time.
  // Keep operational data above the resource links on both homepages.
  let mobileRow = 6;
  const mobileOrder = (node: ReturnType<typeof widget>) => {
    if (node.type === 'interaction/quick-entry-list') return 2;
    if (node.id === 'tenant-alarm-levels') return 1;
    if (node.id === 'tenant-alarms') return -1;
    return 0;
  };
  const arranged = [...nodes].sort((a, b) => mobileOrder(a) - mobileOrder(b));
  const mobilePositions = new Map(
    arranged.map((node) => {
      const { x, h } = node.grid;
      const counter = node.type === 'interaction/value-card';
      const mobile = counter
        ? { x: (x * 2) % cols, y: Math.floor(x / 12) * 3, w: 12, h: 3 }
        : { x: 0, y: mobileRow, w: cols, h: node.type === 'interaction/quick-entry-list' ? 10 : h };
      if (!counter) mobileRow += mobile.h;
      return [node.id, mobile] as const;
    }),
  );
  const responsiveNodes = nodes.map((node) => {
    const { x, y, w, h } = node.grid;
    const layouts = { tablet: { x, y, w, h }, mobile: mobilePositions.get(node.id) };
    const wide = desktop[node.id];
    const positioned = wide ? { ...node, ...placement(wide) } : node;
    return { ...positioned, grid: { ...positioned.grid, layouts } };
  });
  const rows = Math.max(...responsiveNodes.map(({ grid }) => grid.y + grid.h));
  return {
    projectName,
    dashboardName,
    version,
    canvasConfig: JSON.stringify({
      mode: 'grid',
      width: canvasWidth,
      height: rows * stepY + gap,
      theme: 'violet',
      responsive: true,
      gridCols: cols,
      gridRowHeight: rowHeight,
      gridGap: gap,
      padding: gap,
      background: { color: 'transparent' },
      scaleMode: 'fit-min',
      previewAlignY: 'top',
      gridEnabled: false,
      gridSize: 20,
      layerOrder: nodes.map(({ id }) => id),
      layerGroups: {},
    }),
    nodes: JSON.stringify(responsiveNodes),
    dataSources: JSON.stringify(dataSources.map((id) => sources[id])),
    variables: JSON.stringify([
      { name: 'platformApiBaseUrl', type: 'string', defaultValue: '/proxy-default' },
      { name: 'thingsvisApiBaseUrl', type: 'string', defaultValue: '/thingsvis-api' },
      { name: 'deviceId', type: 'string', defaultValue: '' },
      { name: 'dateRange', type: 'object', defaultValue: { startTime: '', endTime: '' } },
    ]),
  };
}

export const DEFAULT_DASHBOARD_CONFIGS: Record<DefaultDashboardRole, DefaultDashboardConfig> = {
  SUPER_ADMIN: dashboard('超管首页', '超管首页v2', 101, platform, [
    'device_sum',
    'thingspanel_tenant_summary',
    'thingspanel_system_metrics',
    'thingspanel_system_metrics_trend',
  ]),
  TENANT_ADMIN: dashboard(
    '首页项目',
    '首页看板（租户管理员首页）',
    541,
    tenant,
    [
      'thingspanel_device_summary',
      'thingspanel_alarm_summary',
      'thingspanel_device_trend',
      'thingspanel_home_latest_telemetry',
      'thingspanel_home_alarm_history',
    ],
    tenantDesktop,
  ),
};
