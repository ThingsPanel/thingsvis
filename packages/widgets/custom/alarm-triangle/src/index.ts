import { defineWidget } from '@thingsvis/widget-sdk';
import { controls } from './controls';
import { metadata } from './metadata';
import { PropsSchema, type Props } from './schema';
import en from './locales/en.json';
import zh from './locales/zh.json';

function levelState(level: unknown, useLatest: boolean) {
  if (typeof level !== 'string') return 'unknown';
  // Both fields return an empty string on a successful read, with different meanings.
  if (level === '') return useLatest ? 'noHistory' : 'normal';
  switch (level.trim().toLowerCase()) {
    case 'h':
    case 'critical':
      return 'critical';
    case 'm':
    case 'warning':
      return 'warning';
    case 'l':
    case 'info':
      return 'info';
    case 'n':
    case 'normal':
      return useLatest ? 'noHistory' : 'normal';
    default:
      return 'unknown';
  }
}

function activeState(value: unknown) {
  switch (value) {
    case 0:
    case '0':
    case false:
    case 'false':
      return 'normal';
    case 1:
    case '1':
    case true:
    case 'true':
      return 'active';
    default:
      return 'unknown';
  }
}

function alarmState(props: Props) {
  const severity = levelState(props.level, props.useLatest);
  if (props.useLatest) return severity;
  // Older editors can bind the single input directly to the device's 0/1 status.
  if (!props.useAlarmStatus) return severity === 'unknown' ? activeState(props.level) : severity;
  const state = activeState(props.active);
  if (
    state === 'active' &&
    (severity === 'critical' || severity === 'warning' || severity === 'info')
  )
    return severity;
  return state;
}

const latestColorKeys = {
  active: 'activeColor',
  critical: 'latestCriticalColor',
  warning: 'latestWarningColor',
  info: 'latestInfoColor',
  noHistory: 'noHistoryColor',
  normal: 'normalColor',
  unknown: 'latestUnknownColor',
} as const;

export const Main = defineWidget({
  ...metadata,
  schema: PropsSchema,
  controls,
  locales: { zh, en },
  render(element, props, context) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const title = document.createElementNS(ns, 'title');
    const path = document.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '0 0 48 48');
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.setAttribute('role', 'img');
    svg.style.display = 'block';
    const trianglePath =
      'M21.4 6.5a3 3 0 0 1 5.2 0l18 31.2a3 3 0 0 1-2.6 4.5H6a3 3 0 0 1-2.6-4.5Z M24 15.75a2 2 0 0 0-2 2.1l.55 9.7a1.45 1.45 0 0 0 2.9 0l.55-9.7a2 2 0 0 0-2-2.1Z M24 31.75a2.25 2.25 0 1 0 0 4.5a2.25 2.25 0 1 0 0-4.5Z';
    const outline = 'M21.4 6.5a3 3 0 0 1 5.2 0l18 31.2a3 3 0 0 1-2.6 4.5H6a3 3 0 0 1-2.6-4.5Z M24 16v11m0 6v.5';
    path.setAttribute('fill-rule', 'evenodd');
    path.setAttribute('stroke-width', '2.5');
    path.setAttribute('stroke-linecap', 'round');
    svg.append(title, path);
    element.replaceChildren(svg);

    function paint(next: Props, locale?: string) {
      const state = alarmState(next);
      const labels = (locale?.startsWith('zh') ? zh : en).editor.widgets[
        'thingsvis-widget-custom-alarm-triangle'
      ];
      title.textContent = labels[state];
      svg.setAttribute('aria-label', labels[state]);
      const colorKey = next.useLatest ? latestColorKeys[state] : (`${state}Color` as const);
      const token = {
        active: 'critical', normal: 'online', unknown: 'offline', noHistory: 'offline',
        warning: 'warning', info: 'info', critical: 'critical',
      }[state];
      const color = next[colorKey] || 'var(--w-status-' + token + ', currentColor)';
      path.setAttribute('d', next.outlined ? outline : trianglePath);
      path.setAttribute('fill', next.outlined ? 'none' : color);
      path.setAttribute('stroke', next.outlined ? color : 'none');
    }

    paint(props, context.locale);
    return {
      update(next, ctx) {
        paint(next, ctx.locale);
      },
      destroy() {
        svg.remove();
      },
    };
  },
});

export default Main;
