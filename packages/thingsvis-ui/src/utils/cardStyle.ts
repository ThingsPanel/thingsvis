import type { IBaseStyle, ICardStyle } from '@thingsvis/schema';

export const CARD_STYLE_DEFAULTS: Required<
  Pick<IBaseStyle, 'background' | 'border' | 'shadow' | 'padding'>
> = {
  background: { color: '#ffffff', opacity: 1 },
  border: { width: 1, color: 'rgba(148, 163, 184, 0.3)', style: 'solid', radius: 10 },
  shadow: { offsetX: 0, offsetY: 2, blur: 8, color: 'rgba(15, 23, 42, 0.08)' },
  padding: 6,
};

/**
 * Auto cards deliberately use semantic canvas tokens instead of persisted colors.
 * The fallback is only for canvases that predate canvas-themes.css.
 */
export const AUTO_CARD_STYLE = {
  // A transparent page should not make auto-card surfaces disappear. Prefer
  // the theme surface token, with the canvas background only as a legacy
  // fallback for themes that do not define one.
  background: 'var(--w-surface, var(--w-bg, transparent))',
  borderColor: 'var(--w-surface-border, var(--w-border, transparent))',
  radius: 'var(--w-card-radius, 10px)',
  padding: 'var(--w-card-padding, 6px)',
  shadow: 'var(--w-card-shadow, 0 2px 8px rgba(15, 23, 42, 0.08))',
  titleColor: 'var(--w-text-primary, var(--w-fg, #0f172a))',
  subtitleColor: 'var(--w-card-subtitle, var(--w-fg, #64748b))',
} as const;

/** Apply a background opacity without affecting the widget content. */
export function withColorOpacity(color: string | undefined, opacity: number | undefined): string | undefined {
  if (!color) return color;
  if (opacity == null || opacity >= 1) return color;
  if (opacity <= 0 || color.trim().toLowerCase() === 'transparent') return 'transparent';

  const normalized = color.trim();
  const hexMatch = normalized.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    const raw = hexMatch[1]!;
    const full = raw.length === 3 ? raw.split('').map((part) => part + part).join('') : raw;
    const number = Number.parseInt(full, 16);
    return `rgba(${(number >> 16) & 255}, ${(number >> 8) & 255}, ${number & 255}, ${opacity})`;
  }

  const rgbMatch = normalized.match(/^rgba?\(([^)]+)\)$/i);
  if (rgbMatch) {
    const parts = rgbMatch[1]!.split(',').map((part) => part.trim());
    if (parts.length >= 3) {
      const currentAlpha = parts[3] == null ? 1 : Number.parseFloat(parts[3]);
      const alpha = Number.isFinite(currentAlpha) ? Math.max(0, Math.min(1, currentAlpha * opacity)) : opacity;
      return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${alpha})`;
    }
  }

  return `color-mix(in srgb, ${normalized} ${Math.round(opacity * 100)}%, transparent)`;
}

export function isCardModeEnabled(baseStyle?: Partial<IBaseStyle> | null): boolean {
  return baseStyle?.card?.enabled === true;
}

export function isAutoCardStyle(baseStyle?: Partial<IBaseStyle> | null): boolean {
  return baseStyle?.card?.enabled === true && baseStyle.card.appearance === 'auto';
}

export function resolveCardTitle(card: ICardStyle | undefined, nodeName?: string): string {
  const explicit = card?.title?.trim();
  if (explicit) return explicit;
  if (card?.appearance === 'auto') return '';
  return nodeName?.trim() || '';
}

export function shouldShowCardHeader(card: ICardStyle | undefined, nodeName?: string): boolean {
  if (!card?.enabled) return false;
  if (resolveCardTitle(card, nodeName)) return true;
  if (card.showSubtitle && card.subtitle?.trim()) return true;
  return false;
}

export function applyCardStyleDefaults(baseStyle: Partial<IBaseStyle> = {}): Partial<IBaseStyle> {
  const next: Partial<IBaseStyle> = { ...baseStyle };
  if (!next.background?.color && !next.background?.image) {
    next.background = { ...(next.background ?? {}), ...CARD_STYLE_DEFAULTS.background };
  }
  if (next.border?.width == null && !next.border?.color && next.border?.radius == null) {
    next.border = { ...(next.border ?? {}), ...CARD_STYLE_DEFAULTS.border };
  }
  if (next.shadow?.blur == null && !next.shadow?.color) {
    next.shadow = { ...(next.shadow ?? {}), ...CARD_STYLE_DEFAULTS.shadow };
  }
  if (next.padding == null) {
    next.padding = CARD_STYLE_DEFAULTS.padding;
  }
  return next;
}

export function removeCardStyleDefaults(baseStyle: Partial<IBaseStyle> = {}): Partial<IBaseStyle> {
  const next: Partial<IBaseStyle> = { ...baseStyle };
  const background = next.background;
  const border = next.border;
  const shadow = next.shadow;

  if (
    background &&
    background.color === CARD_STYLE_DEFAULTS.background.color &&
    !background.image &&
    (background.opacity ?? CARD_STYLE_DEFAULTS.background.opacity) ===
      CARD_STYLE_DEFAULTS.background.opacity
  ) {
    delete next.background;
  }

  if (
    border &&
    border.width === CARD_STYLE_DEFAULTS.border.width &&
    border.color === CARD_STYLE_DEFAULTS.border.color &&
    (border.style ?? CARD_STYLE_DEFAULTS.border.style) === CARD_STYLE_DEFAULTS.border.style &&
    border.radius === CARD_STYLE_DEFAULTS.border.radius
  ) {
    delete next.border;
  }

  if (
    shadow &&
    shadow.offsetX === CARD_STYLE_DEFAULTS.shadow.offsetX &&
    shadow.offsetY === CARD_STYLE_DEFAULTS.shadow.offsetY &&
    shadow.blur === CARD_STYLE_DEFAULTS.shadow.blur &&
    shadow.color === CARD_STYLE_DEFAULTS.shadow.color
  ) {
    delete next.shadow;
  }

  if (next.padding === CARD_STYLE_DEFAULTS.padding) {
    delete next.padding;
  }

  return next;
}

export function widgetDensity(
  baseStyle: Partial<IBaseStyle> | undefined,
  width: number,
  density?: unknown,
): 'touch' | 'compact' | 'standard' | undefined {
  if (baseStyle?.stylePreset !== 'standard') return undefined;
  if (density === 'touch') return 'touch';
  // Controls in the same toolbar must keep the same height even at different widths.
  if (density === 'compact' ||
      (density !== 'standard' && baseStyle.card?.enabled && width < 320)) return 'compact';
  return 'standard';
}

export const cardHeading = {
  font: 'var(--w-font, Inter, "Noto Sans SC", sans-serif)',
  gap: 'var(--w-content-gap, 12px)',
  subtitleGap: 'var(--w-label-gap, 4px)',
  caption: 'var(--w-caption-size, 12px)',
  captionLine: 'var(--w-caption-line, 1.4)',
} as const;

export function syncCardHeaderElement(
  headerEl: HTMLElement,
  card: ICardStyle | undefined,
  nodeName?: string,
  titleColor = '#0f172a',
  subtitleColor = 'rgba(100, 116, 139, 0.9)',
): void {
  const showHeader = shouldShowCardHeader(card, nodeName);
  headerEl.style.display = showHeader ? 'block' : 'none';
  if (!showHeader || !card) return;

  const title = resolveCardTitle(card, nodeName);
  const titleEl = headerEl.querySelector<HTMLElement>('[data-card-shell-title]');
  const subtitleEl = headerEl.querySelector<HTMLElement>('[data-card-shell-subtitle]');

  if (titleEl) {
    titleEl.textContent = title;
    titleEl.style.display = title ? 'block' : 'none';
    titleEl.style.fontSize = `${card.titleFontSize ?? 16}px`;
    titleEl.style.fontWeight = '600';
    titleEl.style.lineHeight = '1.5';
    titleEl.title = title;
    titleEl.style.color = titleColor;
    titleEl.style.fontFamily = cardHeading.font;
  }

  if (subtitleEl) {
    const subtitle = card.subtitle?.trim() ?? '';
    const showSubtitle = card.showSubtitle === true && !!subtitle;
    subtitleEl.style.display = showSubtitle ? 'block' : 'none';
    subtitleEl.textContent = subtitle;
    subtitleEl.style.marginTop = title ? cardHeading.subtitleGap : '0';
    subtitleEl.style.fontSize = cardHeading.caption;
    subtitleEl.style.lineHeight = cardHeading.captionLine;
    subtitleEl.style.color = subtitleColor;
    subtitleEl.style.fontFamily = cardHeading.font;
  }
}

export function createCardHeaderElement(): HTMLDivElement {
  const headerEl = document.createElement('div');
  headerEl.dataset.cardShellHeader = 'true';
  headerEl.style.flex = '0 0 auto';
  headerEl.style.marginBottom = cardHeading.gap;

  const titleEl = document.createElement('div');
  titleEl.dataset.cardShellTitle = 'true';

  const subtitleEl = document.createElement('div');
  subtitleEl.dataset.cardShellSubtitle = 'true';

  for (const el of [titleEl, subtitleEl]) {
    el.style.cssText = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
  }
  headerEl.append(titleEl, subtitleEl);
  return headerEl;
}
