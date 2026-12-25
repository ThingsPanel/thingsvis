import { defineWidget, resolveWidgetColors, type WidgetColors } from '@thingsvis/widget-sdk';
import { PropsSchema, type Props } from './schema';
import { metadata } from './metadata';
import { controls } from './controls';
import zh from './locales/zh.json';
import en from './locales/en.json';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

function withAlpha(color: string, alpha: number): string {
  const normalized = color.trim();
  if (!normalized || normalized === 'transparent') return 'transparent';
  const clamped = clamp(alpha, 0, 1);
  const hexMatch = normalized.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    const raw = hexMatch[1] ?? '';
    const full = raw.length === 3 ? raw.split('').map((part) => part + part).join('') : raw;
    const int = Number.parseInt(full, 16);
    return `rgba(${(int >> 16) & 255}, ${(int >> 8) & 255}, ${int & 255}, ${clamped})`;
  }
  return normalized;
}

function resolveColor(value: string | undefined, fallback: string): string {
  const normalized = String(value ?? '').trim();
  return normalized && normalized.toLowerCase() !== 'auto' ? normalized : fallback;
}

function renderCard(element: HTMLElement, props: Props, colors: WidgetColors): void {
  const root = element.firstElementChild as HTMLDivElement | null;
  if (!root) return;
  const title = root.querySelector<HTMLDivElement>('[data-card-title]');
  const subtitle = root.querySelector<HTMLDivElement>('[data-card-subtitle]');
  const body = root.querySelector<HTMLDivElement>('[data-card-body]');

  root.style.width = '100%';
  root.style.height = '100%';
  root.style.boxSizing = 'border-box';
  root.style.display = 'flex';
  root.style.flexDirection = 'column';
  root.style.justifyContent = 'flex-start';
  const hasTitle = !!props.title.trim();
  const hasSubtitle = props.showSubtitle && !!props.subtitle.trim();
  root.style.padding = props.paddingSize == null ? 'var(--w-card-padding, 16px)' : `${props.paddingSize}px`;
  root.style.borderRadius = props.cornerRadius == null ? 'var(--w-card-radius, 6px)' : `${props.cornerRadius}px`;
  root.style.border = `${root.closest('[data-card-index]') ? 0 : props.borderWidth}px solid ${resolveColor(props.borderColor, colors.surfaceBorder)}`;
  root.style.background = withAlpha(resolveColor(props.fillColor, colors.surface || colors.bg || '#ffffff'), props.fillOpacity);
  root.style.boxShadow = props.shadowEnabled
    ? `0 ${props.shadowOffsetY}px ${props.shadowBlur}px ${props.shadowColor}`
    : 'none';
  root.style.overflow = 'hidden';

  if (title) {
    title.textContent = props.title;
    title.title = props.title;
    title.style.display = hasTitle ? 'block' : 'none';
    title.style.whiteSpace = 'nowrap';
    title.style.overflow = 'hidden';
    title.style.textOverflow = 'ellipsis';
    title.style.fontSize = `${props.titleFontSize}px`;
    title.style.fontWeight = '600';
    title.style.lineHeight = '1.5';
    title.style.color = resolveColor(props.titleColor, colors.textPrimary || '#0f172a');
  }

  if (subtitle) {
    subtitle.textContent = props.subtitle;
    subtitle.style.display = hasSubtitle ? 'block' : 'none';
    subtitle.style.marginTop = hasTitle ? 'var(--w-label-gap, 6px)' : '0';
    subtitle.style.fontSize = 'var(--w-caption-size, 12px)';
    subtitle.style.lineHeight = 'var(--w-caption-line, 1.4)';
    subtitle.style.color = resolveColor(props.subtitleColor, colors.textSecondary);
  }

  if (body) {
    body.textContent = props.body;
    body.style.marginTop = hasTitle || hasSubtitle ? 'var(--w-content-gap, 14px)' : '0';
    body.style.fontSize = '14px';
    body.style.overflow = 'auto';
    body.style.lineHeight = 'var(--w-body-line, 1.6)';
    body.style.color = resolveColor(props.bodyColor, colors.textPrimary || '#334155');
    body.style.whiteSpace = 'pre-wrap';
    body.style.wordBreak = 'break-word';
    body.style.flex = '1 1 auto';
  }
}

export const Main = defineWidget({
  ...metadata,
  schema: PropsSchema,
  locales: { zh, en },
  controls,
  render: (element: HTMLElement, props: Props) => {
    let currentProps = props;
    let colors = resolveWidgetColors(element);

    const root = document.createElement('div');
    const heading = document.createElement('div');
    const title = document.createElement('div');
    const subtitle = document.createElement('div');
    const body = document.createElement('div');
    title.dataset.cardTitle = 'true';
    subtitle.dataset.cardSubtitle = 'true';
    body.dataset.cardBody = 'true';
    heading.append(title, subtitle);
    root.append(heading, body);
    element.appendChild(root);

    const rerender = () => renderCard(element, currentProps, colors);
    rerender();

    let themeObserver: MutationObserver | null = null;
    const themeTarget = element.closest('[data-canvas-theme]');
    if (themeTarget && typeof MutationObserver !== 'undefined') {
      themeObserver = new MutationObserver(() => {
        colors = resolveWidgetColors(element);
        rerender();
      });
      themeObserver.observe(themeTarget, { attributes: true, attributeFilter: ['data-canvas-theme'] });
    }

    return {
      update: (nextProps: Props) => {
        currentProps = nextProps;
        colors = resolveWidgetColors(element);
        rerender();
      },
      destroy: () => {
        themeObserver?.disconnect();
        element.innerHTML = '';
      },
    };
  },
});

export default Main;
