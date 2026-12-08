import { defineWidget } from '@thingsvis/widget-sdk';
import { controls } from './controls';
import { metadata } from './metadata';
import { PropsSchema, type Props } from './schema';
import en from './locales/en.json';
import zh from './locales/zh.json';

// The exclamation mark is cut out so that it remains legible on light and dark canvases.
const trianglePath =
  'M21.4 6.5a3 3 0 0 1 5.2 0l18 31.2a3 3 0 0 1-2.6 4.5H6a3 3 0 0 1-2.6-4.5Z M24 15.75a2 2 0 0 0-2 2.1l.55 9.7a1.45 1.45 0 0 0 2.9 0l.55-9.7a2 2 0 0 0-2-2.1Z M24 31.75a2.25 2.25 0 1 0 0 4.5a2.25 2.25 0 1 0 0-4.5Z';

function alarmState(level: unknown): 'critical' | 'warning' | 'normal' | 'unknown' {
  if (typeof level !== 'string') return 'unknown';
  // ThingsPanel's highest active level is an empty string after the last recovery.
  if (level === '') return 'normal';
  switch (level.trim().toLowerCase()) {
    case 'h':
    case 'critical':
      return 'critical';
    case 'm':
    case 'l':
    case 'warning':
    case 'info':
      return 'warning';
    case 'n':
    case 'normal':
      return 'normal';
    default:
      return 'unknown';
  }
}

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
    path.setAttribute('d', trianglePath);
    path.setAttribute('fill-rule', 'evenodd');
    svg.append(title, path);
    element.replaceChildren(svg);

    function paint(next: Props, locale?: string) {
      const state = alarmState(next.level);
      const labels = (locale?.startsWith('zh') ? zh : en).editor.widgets[
        'thingsvis-widget-custom-alarm-triangle'
      ];
      title.textContent = labels[state];
      svg.setAttribute('aria-label', labels[state]);
      const color = state === 'unknown' ? '#94a3b8' : next[`${state}Color`];
      path.setAttribute('fill', color);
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
