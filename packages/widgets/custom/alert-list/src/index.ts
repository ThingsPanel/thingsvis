import { statusGlyph } from '@thingsvis/widget-sdk';
import { defineWidget, resolveWidgetColors, type WidgetColors } from "@thingsvis/widget-sdk";
import { controls } from "./controls";
import { metadata } from "./metadata";
import { PropsSchema, SAMPLE_ITEMS, type Props } from "./schema";
import zh from "./locales/zh.json";
import en from "./locales/en.json";

type AlertLevel = "critical" | "warning" | "info" | "success";

function withAlpha(color: string, alpha: number): string {
  const normalized = color.trim();
  const clamped = Math.max(0, Math.min(1, alpha));
  const hexMatch = normalized.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    const raw = hexMatch[1] ?? "";
    const full = raw.length === 3 ? raw.split("").map((item) => item + item).join("") : raw;
    const int = Number.parseInt(full, 16);
    const r = (int >> 16) & 255;
    const g = (int >> 8) & 255;
    const b = int & 255;
    return `rgba(${r}, ${g}, ${b}, ${clamped})`;
  }

  const rgbMatch = normalized.match(/^rgba?\(([^)]+)\)$/i);
  if (rgbMatch) {
    const channelString = rgbMatch[1] ?? "";
    const parts = channelString.split(",").map((item) => item.trim());
    if (parts.length >= 3) {
      return `rgba(${parts[0] ?? "0"}, ${parts[1] ?? "0"}, ${parts[2] ?? "0"}, ${clamped})`;
    }
  }

  return normalized;
}

function escapeHtml(input: unknown): string {
  return String(input ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getLevelColor(level: unknown, colors: WidgetColors): string {
  const normalized = String(level ?? "info").toLowerCase() as AlertLevel;
  if (normalized === "critical") return colors.statusCritical;
  if (normalized === "warning") return colors.statusWarning;
  if (normalized === "success") return colors.statusSuccess;
  if (normalized === "info") return colors.statusInfo;
  return colors.primary;
}

function formatTimeStr(val: unknown): string {
  const s = String(val ?? "").trim();
  if (!s) return "";
  const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]} ${isoMatch[2]}`;
  }
  return s;
}

const SCROLL_SPEED_MAP: Record<string, number> = {
  slow: 0.3,
  normal: 0.6,
  fast: 1.2
};

function renderList(element: HTMLElement, props: Props, colors: WidgetColors, locale?: string): (() => void) | null {
  const items = Array.isArray(props.items) ? props.items.slice(0, props.maxItems) : [];
  const titleColor = colors.textPrimary;
  const detailColor = colors.textSecondary;
  const metaColor = colors.textMuted;
  const standard = !!element.closest('[data-widget-density]');
  const rowBg = standard ? 'transparent' : withAlpha(colors.fg, 0.025);
  const rowBorder = withAlpha(colors.fg, 0.06);
  const compactPadding = standard ? "6px 0" : "12px 14px";
  const compactGap = standard ? 0 : 8;
  const radius = standard ? 0 : 6;

  element.style.cssText = `
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    overflow: visible;
    border-radius: inherit;
    font-family: var(--w-font, Inter, Noto Sans SC, Noto Sans, sans-serif);
  `;

  if (items.length === 0) {
    const messages = (locale?.startsWith("zh") ? zh : en).runtime;
    const emptyText = props.items === null ? messages.waiting : messages.empty;
    element.innerHTML = `
      <div style="
        width:100%;
        height:100%;
        display:flex;
        flex-direction:column;
        align-items:center;
        justify-content:center;
        gap:10px;
        color:${metaColor};
        font-size:${props.detailFontSize}px;
      ">
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="${metaColor}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
          <line x1="12" y1="9" x2="12" y2="13"/>
          <line x1="12" y1="17" x2="12.01" y2="17"/>
        </svg>
        <span>${emptyText}</span>
      </div>
    `;
    return null;
  }

  const styleId = "tv-alert-list-keyframes";
  let styleTag = element.querySelector(`#${styleId}`) as HTMLStyleElement | null;
  if (!styleTag) {
    styleTag = document.createElement("style");
    styleTag.id = styleId;
    element.appendChild(styleTag);
  }
  styleTag.textContent = `
    @keyframes tv-alert-pulse {
      0%, 100% { opacity: 1; box-shadow: 0 0 0 6px var(--pulse-ring); }
      50% { opacity: 0.6; box-shadow: 0 0 0 10px transparent; }
    }
    .tv-alert-list-scroller {
      scrollbar-width: thin;
      scrollbar-color: ${withAlpha(colors.fg, 0.15)} transparent;
    }
    .tv-alert-list-scroller::-webkit-scrollbar {
      width: 4px;
      height: 4px;
    }
    .tv-alert-list-scroller::-webkit-scrollbar-thumb {
      background: ${withAlpha(colors.fg, 0.15)};
      border-radius: 4px;
    }
    .tv-alert-list-scroller::-webkit-scrollbar-track {
      background: transparent;
    }
    .tv-alert-list-item {
      transition: background 0.2s, border-color 0.2s;
    }
    .tv-alert-list-item:hover {
      background: ${withAlpha(colors.fg, 0.045)} !important;
      border-color: ${withAlpha(colors.fg, 0.1)} !important;
    }
  `;

  const rows = items.map((rawItem) => {
    const item = rawItem as Record<string, unknown>;
    const accent = getLevelColor(item.level, colors);
    const isCritical = String(item.level ?? "").toLowerCase() === "critical";
    const glyph = statusGlyph(isCritical ? 'critical' : item.level === 'warning' ? 'warning'
      : item.level === 'success' ? 'online' : 'info', 20);
    const pulseStyle = standard ? "" : isCritical
      ? `--pulse-ring:${withAlpha(accent, 0.14)};animation:tv-alert-pulse 2s ease-in-out infinite;`
      : `box-shadow:0 0 0 6px ${withAlpha(accent, 0.14)};`;

    const source = props.showSource && item.source ? `
      <span style="color:${metaColor};font-size:${props.timeFontSize}px;min-width:0;flex-shrink:0;max-width:45%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.source)}</span>
    ` : "";
    const timeText = formatTimeStr(item.time);
    const time = props.showTime && timeText ? `
      <span style="color:${metaColor};font-size:${props.timeFontSize}px;flex-shrink:0;white-space:nowrap;">${escapeHtml(timeText)}</span>
    ` : "";
    const detail = props.showDetail && item.detail ? `
      <div style="
        margin-top:var(--w-label-gap,6px);
        ${standard ? 'display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;' : ''}
        color:${detailColor};
        font-size:${props.detailFontSize}px;
        line-height:var(--w-caption-line,1.45);
        word-break:break-all;
      ">${escapeHtml(item.detail)}</div>
    ` : "";

    return `
      <div class="tv-alert-list-item" style="
        display:flex;
        gap:var(--w-inline-gap,12px);
        padding:${compactPadding};
        border-radius:${radius}px;
        background:${rowBg};
        ${standard ? 'min-height:var(--w-list-height);box-sizing:border-box;border-bottom:1px solid var(--w-border);' : `border:1px solid ${rowBorder};`}
        flex:0 0 auto;
      ">
        ${standard ? `<div style="flex:none;width:32px;height:32px;display:grid;place-items:center;border-radius:var(--w-control-radius);background:${withAlpha(accent,0.10)}">${glyph}</div>` : `<div style="
          flex:0 0 auto;
          width:var(--w-status-size,10px);
          padding-top:5px;
        ">
          <span style="
            display:block;
            width:var(--w-status-size,10px);
            height:var(--w-status-size,10px);
            border-radius:999px;
            background:${accent};
            ${pulseStyle}
          "></span>
        </div>`}
        <div style="min-width:0;flex:1 1 auto;">
          <div style="
            display:flex;
            align-items:flex-start;
            justify-content:space-between;
            gap:var(--w-inline-gap,12px);
          ">
            <div title="${escapeHtml(item.title)}" style="
              min-width:0;
              color:${titleColor};
              font-size:${props.titleFontSize}px;
              font-weight:600;
              line-height:var(--w-body-line,1.4);
              white-space:var(--w-list-label-wrap,normal);overflow:hidden;text-overflow:ellipsis;
            ">${escapeHtml(item.title)}</div>
            ${time}
          </div>
          ${standard ? `<div style="display:flex;align-items:baseline;gap:8px;justify-content:space-between;overflow-wrap:anywhere">${detail}${source}</div>` : detail}
          ${!standard && source ? `
            <div style="
              display:flex;
              align-items:center;
              gap:10px;
              margin-top:8px;
              flex-wrap:wrap;
            ">${source}</div>
          ` : ""}
        </div>
      </div>
    `;
  });

  const scrollContainer = document.createElement("div");
  scrollContainer.className = "tv-alert-list-scroller";
  scrollContainer.style.cssText = `
    width:100%;
    height:100%;
    box-sizing:border-box;
    display:flex;
    flex-direction:column;
    gap:${compactGap}px;
    overflow-y:auto;
    overflow-x:hidden;
    padding:${standard ? 0 : 2}px;
  `;
  scrollContainer.innerHTML = rows.join("");
  element.innerHTML = "";

  element.appendChild(styleTag);
  element.appendChild(scrollContainer);

  if (!props.autoScroll) {
    return null;
  }

  const speed = SCROLL_SPEED_MAP[props.scrollSpeed] ?? 0.6;
  let rafId = 0;
  let paused = false;

  // 克隆节点实现循环滚动
  const clonedHtml = rows.join("");
  scrollContainer.innerHTML = clonedHtml + clonedHtml;

  scrollContainer.addEventListener("mouseenter", () => { paused = true; });
  scrollContainer.addEventListener("mouseleave", () => { paused = false; });

  let top = 0;
  const tick = () => {
    if (!paused) {
      if (scrollContainer.scrollHeight > scrollContainer.clientHeight) {
        top += speed;
        // 因为填入了2份一样的内容，一旦滚动过整个第一份(总高度一半)，就瞬间跳回0
        const halfHeight = scrollContainer.scrollHeight / 2;
        if (top >= halfHeight) {
          top = top - halfHeight;
        }
        scrollContainer.scrollTop = top;
      }
    } else {
      // 触碰悬停导致暂停时，允许用户自己滑动滚轮。我们需要同步真实scrollTop和内部top的状态，防止移开鼠标后跳跃回传
      top = scrollContainer.scrollTop;
    }
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);

  return () => { cancelAnimationFrame(rafId); };
}

export const Main = defineWidget({
  id: metadata.id,
  name: metadata.name,
  category: metadata.category,
  icon: metadata.icon,
  version: metadata.version,
  defaultSize: metadata.defaultSize,
  constraints: metadata.constraints,
  resizable: metadata.resizable,
  locales: { zh, en },
  schema: PropsSchema,
  sampleData: { items: SAMPLE_ITEMS },
  previewDefaults: { items: [] },
  standaloneDefaults: { items: SAMPLE_ITEMS },
  controls,
  render: (element: HTMLElement, props: Props, ctx) => {
    let currentProps = props;
    let locale = ctx.locale;
    let colors = resolveWidgetColors(element);
    let cleanupScroll: (() => void) | null = null;

    cleanupScroll = renderList(element, currentProps, colors, locale);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => {
        colors = resolveWidgetColors(element);
        if (cleanupScroll) { cleanupScroll(); cleanupScroll = null; }
        cleanupScroll = renderList(element, currentProps, colors, locale);
      });
      observer.observe(element);
    }

    return {
      update: (nextProps: Props, nextCtx) => {
        currentProps = nextProps;
        locale = nextCtx.locale;
        colors = resolveWidgetColors(element);
        if (cleanupScroll) { cleanupScroll(); cleanupScroll = null; }
        cleanupScroll = renderList(element, currentProps, colors, locale);
      },
      destroy: () => {
        if (cleanupScroll) { cleanupScroll(); cleanupScroll = null; }
        observer?.disconnect();
        element.innerHTML = "";
      }
    };
  }
});

export default Main;
