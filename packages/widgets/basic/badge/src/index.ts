import { statusGlyph, statusKind } from '@thingsvis/widget-sdk';
import { defineWidget } from '@thingsvis/widget-sdk';
import { PropsSchema, type Props } from './schema';
import { metadata } from './metadata';
import { controls } from './controls';
import zh from './locales/zh.json';
import en from './locales/en.json';

const toneMap = {
  default: { bg: 'rgba(100,116,139,0.16)', text: '#475569', border: 'rgba(100,116,139,0.28)' },
  success: { bg: 'rgba(34,197,94,0.16)', text: '#15803d', border: 'rgba(34,197,94,0.28)' },
  warning: { bg: 'rgba(245,158,11,0.16)', text: '#b45309', border: 'rgba(245,158,11,0.28)' },
  danger: { bg: 'rgba(239,68,68,0.16)', text: '#b91c1c', border: 'rgba(239,68,68,0.28)' },
  info: { bg: 'rgba(59,130,246,0.16)', text: '#1d4ed8', border: 'rgba(59,130,246,0.28)' },
} as const;

function resolveRadius(shape: Props['shape']): string {
  if (shape === 'square') return '6px';
  if (shape === 'rounded') return '10px';
  return '999px';
}

function resolveColor(value: string | undefined, fallback: string): string {
  const normalized = String(value ?? '').trim();
  return normalized && normalized.toLowerCase() !== 'auto' ? normalized : fallback;
}

function renderBadge(element: HTMLElement, props: Props): void {
  const shell = element.firstElementChild as HTMLDivElement | null;
  if (!shell) return;
  const standard = element.closest('[data-widget-density]');
  const tone = standard
    ? { bg: 'transparent', text: 'var(--w-text-primary)', border: 'var(--w-border)' }
    : toneMap[props.tone];
  shell.textContent = props.text;
  shell.style.flexWrap = '';
  shell.style.alignContent = '';
  shell.style.gap = '';
  if (standard) {
    const token = ({ default: 'offline', success: 'online', warning: 'warning', danger: 'critical', info: 'info' } as const)[props.tone];
    const kind = props.tone === 'default' ? statusKind(props.text) ?? 'unknown' : token;
    shell.insertAdjacentHTML('afterbegin', statusGlyph(kind));
    shell.style.gap = 'var(--w-label-gap,4px)';
  }
  shell.style.width = '100%';
  shell.style.height = '100%';
  shell.style.boxSizing = 'border-box';
  shell.style.display = 'inline-flex';
  shell.style.alignItems = 'center';
  shell.style.justifyContent = 'center';
  shell.style.padding = `0 ${props.paddingX}px`;
  shell.style.borderRadius = standard && props.shape === 'rounded'
    ? 'var(--w-tag-radius, 2px)' : resolveRadius(props.shape);
  shell.style.border = `${props.borderWidth}px solid ${resolveColor(props.borderColor, tone.border)}`;
  shell.style.background = resolveColor(props.backgroundColor, tone.bg);
  shell.style.color = resolveColor(props.textColor, tone.text);
  shell.style.fontSize = `${props.fontSize}px`;
  shell.style.fontWeight = props.fontWeight;
  shell.style.opacity = String(props.opacity);
  shell.style.whiteSpace = 'nowrap';
  shell.style.overflow = 'hidden';
  shell.style.textOverflow = 'ellipsis';
  if (props.showAllStates && props.text === '在线') {
    shell.replaceChildren();
    shell.style.flexWrap = 'wrap';
    shell.style.alignContent = 'space-evenly';
    shell.style.padding = '0';
    shell.style.gap = '0';
    shell.style.fontWeight = '400';
    for (const label of ['在线', '离线', '维护', '告警', '严重', '无数据']) {
      const item = document.createElement('span');
      item.style.cssText = 'width:50%;display:flex;align-items:center;justify-content:center;gap:5px';
      item.innerHTML = statusGlyph(statusKind(label) ?? 'unknown');
      item.append(label);
      shell.append(item);
    }
  }
}

export const Main = defineWidget({
  ...metadata,
  schema: PropsSchema,
  locales: { zh, en },
  controls,
  render: (element: HTMLElement, props: Props) => {
    let currentProps = props;
    const shell = document.createElement('div');
    element.appendChild(shell);
    renderBadge(element, currentProps);

    return {
      update: (nextProps: Props) => {
        currentProps = nextProps;
        renderBadge(element, currentProps);
      },
      destroy: () => {
        element.innerHTML = '';
      },
    };
  },
});

export default Main;
