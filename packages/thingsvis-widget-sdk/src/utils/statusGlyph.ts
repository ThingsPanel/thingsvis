/** Status is always paired with real text. Only static SVG paths are emitted. */
const paths = {
  online: '<circle cx="10" cy="10" r="5" fill="currentColor" stroke="none"/>',
  offline: '<circle cx="10" cy="10" r="8"/><path d="M6 10h8"/>',
  warning: '<path d="M8.6 3a1.6 1.6 0 0 1 2.8 0l7 12A1.6 1.6 0 0 1 17 17.4H3A1.6 1.6 0 0 1 1.6 15Z M10 7v4m0 3v.1"/>',
  critical: '<circle cx="10" cy="10" r="8"/><path d="M10 5.5v6m0 2.5v.1"/>',
  maintenance: '<path d="M17.8 5.4a5 5 0 0 1-6.4 6.4l-6 6a2 2 0 0 1-3-3l6-6a5 5 0 0 1 6.4-6.4l-3 3 2.9 2.9Z"/>',
  info: '<circle cx="10" cy="10" r="8"/><path d="M10 9v5m0-8v.1"/>',
  unknown: '<path d="M4 10h12"/>',
};
export type StatusKind = keyof typeof paths;

export function statusKind(value: string): StatusKind | undefined {
  switch (value.trim().toLowerCase()) {
    case 'online': case '在线': case '正常在线': case '运行中': return 'online';
    case 'offline': case '离线': return 'offline';
    case 'warning': case '告警': case '在线告警': return 'warning';
    case 'critical': case '严重': case '故障': return 'critical';
    case 'maintenance': case '维护': case '维护中': return 'maintenance';
    case 'unknown': case '未知': case '无数据': return 'unknown';
    default: return undefined;
  }
}

export function statusGlyph(kind: StatusKind, size = 16): string {
  const token = kind === 'unknown' ? 'offline' : kind;
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;flex:none;vertical-align:middle;color:var(--w-status-${token},currentColor)">${paths[kind]}</svg>`;
}

/** Avoid decorating arbitrary fields which happen to contain a status word. */
export function tableStatusGlyph(key: string, text: string): string {
  const kind = /^(?:status|isOnline|state|deviceStatus|运行状态|状态)$/i.test(key) && statusKind(text);
  return kind ? `<span style="margin-inline-end:var(--w-label-gap,4px)">${statusGlyph(kind)}</span>` : '';
}
