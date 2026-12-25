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

function widget(
  id: string,
  type: string,
  title: string,
  [x, y, w, h]: Placement,
  props: Record<string, unknown>,
  field?: ReturnType<typeof binding>,
) {
  return {
    id,
    type,
    position: { x: Math.round(gap + x * stepX), y: gap + y * stepY },
    size: { width: Math.round(w * stepX - gap), height: h * stepY - gap },
    props,
    data: field ? [field] : [],
    baseStyle: {
      stylePreset: 'standard',
      opacity: 1,
      // The community host inserts a transparent background if this is omitted.
      background: { color: 'var(--w-surface, #fff)', opacity: 1 },
      card: { enabled: true, appearance: 'auto', title, titleFontSize: 16, showSubtitle: false },
    },
    grid: { x, y, w, h, static: false, isDraggable: true, isResizable: true },
  };
}

function metric(
  id: string,
  column: number,
  title: string,
  icon: string,
  sourceId: keyof typeof sources,
  field: string,
  status?: string,
) {
  return widget(
    id,
    'interaction/value-card',
    '',
    [column * 6, 0, 6, 4],
    {
      value: null,
      title,
      suffix: '',
      precision: 0,
      icon: 'i-lucide:' + icon,
      iconPosition: 'right',
      iconSize: 36,
      iconColor: status ? 'var(--w-status-' + status + ')' : '',
      titleFontSize: 14,
      valueFontSize: 30,
    },
    binding('value', sourceId, field),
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
      showArea: true,
      smooth: false,
      timeRangePreset: 'all',
      seriesName: title.split(' · ')[0],
    },
    binding('data', sourceId, field),
  );
}

function percent(id: string, title: string, field: ReturnType<typeof binding>) {
  return widget(
    id,
    'chart/echarts-gauge',
    title,
    [0, 4, 6, 7],
    {
      data: null,
      max: 100,
      unit: '%',
      precision: 1,
      detailFontSize: 26,
      primaryColor: 'auto',
      showPointer: true,
      showAxisLabels: false,
      showAxisTicks: false,
      showSplitLines: true,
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
    itemPadding: 8,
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
  '查看接入指南和配置示例',
  'https://docs.thingspanel.cn/zh-Hans/',
  'book-open',
);
const intro = link(
  'intro',
  '产品介绍',
  '观看 ThingsPanel 功能演示',
  'https://pub-dd72232484fd4c78b094868481918d04.r2.dev/thingspanel-intro.mp4',
);

const platform = [
  metric(
    'sa-tenant-total',
    0,
    '租户总数',
    'building-2',
    'thingspanel_tenant_summary',
    'tenant_total',
  ),
  metric('sa-device-total', 1, '设备总数', 'server', 'device_sum', 'device_total'),
  metric('sa-device-online', 2, '在线设备', 'wifi', 'device_sum', 'device_on', 'online'),
  metric('sa-device-offline', 3, '离线设备', 'wifi-off', 'device_sum', 'device_offline', 'offline'),
  percent('sa-cpu-gauge', 'CPU 使用率', binding('data', 'thingspanel_system_metrics', 'cpu_usage')),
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
    [0, 11, 16, 8],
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
    [16, 11, 8, 8],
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

const tenant = [
  metric('tenant-total', 0, '设备总数', 'server', 'thingspanel_device_summary', 'device_total'),
  metric(
    'tenant-online',
    1,
    '在线设备',
    'wifi',
    'thingspanel_device_summary',
    'device_online',
    'online',
  ),
  metric(
    'tenant-offline',
    2,
    '离线设备',
    'wifi-off',
    'thingspanel_device_summary',
    'device_offline',
    'offline',
  ),
  metric(
    'tenant-alerting',
    3,
    '告警设备',
    'bell-ring',
    'thingspanel_alarm_summary',
    'alarm_device_total',
    'warning',
  ),
  percent(
    'tenant-ratio',
    '设备在线率',
    binding(
      'data',
      'thingspanel_device_summary',
      'device_online',
      'return data.device_total > 0 ? Math.min(100, value * 100 / data.device_total) : []',
    ),
  ),
  trend(
    'tenant-trend',
    [6, 4, 11, 7],
    '在线设备趋势',
    'thingspanel_device_trend',
    'device_online__history',
  ),
  shortcuts(
    'tenant-links',
    [17, 4, 7, 7],
    [
      link('devices', '设备管理', '接入设备、查看实时数据', '/device/manage'),
      link('alarms', '告警消息', '查看和处理设备告警', '/alarm/warning-message'),
      docs,
      intro,
      link(
        'app',
        '下载移动端',
        '查看应用下载二维码',
        'https://pub-dd72232484fd4c78b094868481918d04.r2.dev/app-download-medium.jpeg',
      ),
    ],
  ),
  widget(
    'tenant-reports',
    'basic/table',
    '最新数据上报',
    [0, 11, 13, 8],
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
      bodyFontSize: 14,
      cellPadding: 8,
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
    [13, 11, 11, 8],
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

function dashboard(
  projectName: string,
  dashboardName: string,
  version: number,
  nodes: ReturnType<typeof widget>[],
  dataSources: (keyof typeof sources)[],
): DefaultDashboardConfig {
  // Mobile uses two compact counters per row, then one panel at a time.
  // Keep operational data above the resource links on both homepages.
  let mobileRow = 6;
  const arranged = [...nodes].sort(
    (a, b) =>
      Number(a.type === 'interaction/quick-entry-list') -
      Number(b.type === 'interaction/quick-entry-list'),
  );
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
    return { ...node, grid: { ...node.grid, layouts } };
  });
  const rows = Math.max(...nodes.map(({ grid }) => grid.y + grid.h));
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
  SUPER_ADMIN: dashboard('超管首页', '超管首页v2', 100, platform, [
    'device_sum',
    'thingspanel_tenant_summary',
    'thingspanel_system_metrics',
    'thingspanel_system_metrics_trend',
  ]),
  TENANT_ADMIN: dashboard('首页项目', '首页看板（租户管理员首页）', 540, tenant, [
    'thingspanel_device_summary',
    'thingspanel_alarm_summary',
    'thingspanel_device_trend',
    'thingspanel_home_latest_telemetry',
    'thingspanel_home_alarm_history',
  ]),
};
