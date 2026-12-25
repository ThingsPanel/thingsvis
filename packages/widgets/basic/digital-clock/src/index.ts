import {
  defineWidget,
  resolveLayeredColor,
  resolveWidgetColors,
  type WidgetColors,
  type WidgetOverlayContext,
} from '@thingsvis/widget-sdk';
import { metadata } from './metadata';
import { PropsSchema, type Props } from './schema';
import { controls } from './controls';
import zh from './locales/zh.json';
import en from './locales/en.json';

function resolveFormatter(
  locale: string,
  timeZone: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const normalizedTimeZone = timeZone.trim();
  try {
    return new Intl.DateTimeFormat(locale, {
      ...options,
      ...(normalizedTimeZone ? { timeZone: normalizedTimeZone } : {}),
    });
  } catch {
    return new Intl.DateTimeFormat(locale, options);
  }
}

function getHorizontalAlign(align: Props['align']): string {
  if (align === 'left') return 'flex-start';
  if (align === 'right') return 'flex-end';
  return 'center';
}

function getVerticalAlign(_align: Props['align']): string {
  return 'center';
}

function layoutToFlexDirection(layout: Props['layout']): 'row' | 'column' {
  return layout === 'horizontal' ? 'row' : 'column';
}

export const Main = defineWidget({
  ...metadata,
  schema: PropsSchema,
  locales: { zh, en },
  controls,
  render: (element: HTMLElement, props: Props, ctx: WidgetOverlayContext) => {
    let currentProps = props;
    let currentCtx = ctx;
    let colors: WidgetColors = resolveWidgetColors(element);
    let timer: number | null = null;

    element.style.display = 'flex';
    element.style.alignItems = 'center';
    element.style.justifyContent = 'center';
    element.style.width = '100%';
    element.style.height = '100%';
    element.style.boxSizing = 'border-box';
    element.style.padding = '0';
    element.style.whiteSpace = 'nowrap';
    element.style.lineHeight = '1.2';
    element.style.fontVariantNumeric = 'tabular-nums';

    const stackEl = document.createElement('div');
    stackEl.style.display = 'flex';
    stackEl.style.flexDirection = 'column';
    stackEl.style.gap = '8px';
    stackEl.style.width = '100%';
    stackEl.style.minWidth = '0';
    stackEl.style.height = '100%';
    stackEl.style.justifyContent = 'center';
    element.appendChild(stackEl);

    const timeEl = document.createElement('div');
    timeEl.style.fontWeight = '700';
    timeEl.style.letterSpacing = '0.04em';
    stackEl.appendChild(timeEl);

    const dateEl = document.createElement('div');
    dateEl.style.fontWeight = '500';
    dateEl.style.opacity = '0.78';
    stackEl.appendChild(dateEl);

    const renderClock = () => {
      colors = resolveWidgetColors(element);
      const width = element.clientWidth;
      const height = element.clientHeight;
      const horizontal = currentProps.layout === 'horizontal' && width >= 340;
      stackEl.style.flexDirection = layoutToFlexDirection(horizontal ? 'horizontal' : 'vertical');
      stackEl.style.gap = horizontal ? '20px' : '6px';
      if (!horizontal) {
        stackEl.style.justifyContent = 'center';
        stackEl.style.alignItems = getHorizontalAlign(currentProps.align);
        timeEl.style.textAlign = currentProps.align;
        dateEl.style.textAlign = currentProps.align;
      } else {
        stackEl.style.alignItems = getVerticalAlign(currentProps.align);
        stackEl.style.justifyContent = getHorizontalAlign(currentProps.align);
        timeEl.style.textAlign = currentProps.align === 'left' ? 'left' : currentProps.align === 'right' ? 'right' : 'center';
        dateEl.style.textAlign = currentProps.align === 'left' ? 'left' : currentProps.align === 'right' ? 'right' : 'center';
      }
      timeEl.style.color = resolveLayeredColor({
        instance: currentProps.timeColor,
        theme: colors.fg,
        fallback: colors.fg,
      });
      dateEl.style.color = resolveLayeredColor({
        instance: currentProps.dateColor,
        theme: colors.fg,
        fallback: colors.fg,
      });
      timeEl.style.fontSize = `${currentProps.timeFontSize}px`;
      dateEl.style.fontSize = `${currentProps.dateFontSize}px`;

      const standard = !!element.closest('[data-widget-density]');
      const timeFormatter = resolveFormatter(
        currentCtx.locale || 'en',
        currentProps.timeZone,
        {
          hour: '2-digit',
          minute: '2-digit',
          ...(currentProps.showSeconds ? { second: '2-digit' } : {}),
          hour12: currentProps.hourCycle === '12h',
        },
      );
      const dateFormatter = resolveFormatter(
        currentCtx.locale || 'en',
        currentProps.timeZone,
        {
          weekday: standard ? undefined : 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        },
      );

      const now = new Date();
      timeEl.textContent = timeFormatter.format(now);
      if (standard && currentProps.showSeconds) {
        const parts = timeFormatter.formatToParts(now);
        const seconds = parts.findIndex(p => p.type === 'second');
        const suffix = document.createElement('span');
        suffix.style.cssText = 'font-size:.62em;font-weight:400;color:var(--w-text-secondary)';
        timeEl.replaceChildren(...parts.map(({value}, index) => {
          if (index === seconds - 1 || index === seconds) {
            suffix.append(value);
            return index === seconds ? suffix : '';
          }
          return value;
        }));
      }
      dateEl.textContent = currentProps.showDate ? dateFormatter.format(now) : '';
      dateEl.style.display = currentProps.showDate ? 'block' : 'none';
      if (!width || !height) return;

      const available = Math.max(1, width - (width < 180 ? 8 : 24));
      const dateWidth = horizontal ? available * 0.45 : available;
      if (currentProps.showDate && dateEl.scrollWidth > dateWidth) {
        dateEl.textContent = resolveFormatter(currentCtx.locale || 'en', currentProps.timeZone, {
          year: 'numeric', month: '2-digit', day: '2-digit',
        }).format(now);
      }
      const showDate = currentProps.showDate && dateEl.scrollWidth <= dateWidth &&
        height >= dateEl.scrollHeight + (horizontal ? 0 : 32);
      if (!showDate) dateEl.style.display = 'none';
      const timeWidth = available - (horizontal && showDate ? dateEl.scrollWidth + 20 : 0);
      const timeHeight = height - (!horizontal && showDate ? dateEl.scrollHeight + 6 : 0);
      const fit = () => Math.min(1, timeWidth / Math.max(1, timeEl.scrollWidth),
        timeHeight / Math.max(1, timeEl.scrollHeight));
      if (currentProps.showSeconds && currentProps.timeFontSize * fit() < 16) {
        timeEl.textContent = resolveFormatter(currentCtx.locale || 'en', currentProps.timeZone, {
          hour: '2-digit', minute: '2-digit', hour12: currentProps.hourCycle === '12h',
        }).format(now);
      }
      timeEl.style.fontSize = Math.max(1, Math.floor(currentProps.timeFontSize * fit())) + 'px';
    };

    const schedule = () => {
      if (timer != null) {
        window.clearInterval(timer);
      }
      renderClock();
      timer = window.setInterval(renderClock, currentProps.showSeconds ? 1000 : 30000);
    };

    schedule();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(renderClock) : null;
    observer?.observe(element);

    return {
      update: (nextProps: Props, nextCtx: WidgetOverlayContext) => {
        currentProps = nextProps;
        currentCtx = nextCtx;
        schedule();
      },
      destroy: () => {
        if (timer != null) {
          window.clearInterval(timer);
        }
        observer?.disconnect();
        element.innerHTML = '';
      },
    };
  },
});

export default Main;
