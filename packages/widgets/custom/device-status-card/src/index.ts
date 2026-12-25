import { statusGlyph } from '@thingsvis/widget-sdk';
import { defineWidget, resolveWidgetColors, type WidgetOverlayContext, type WidgetColors } from "@thingsvis/widget-sdk";
import { controls } from "./controls";
import { metadata } from "./metadata";
import { PropsSchema, type Props } from "./schema";
import zh from "./locales/zh.json";
import en from "./locales/en.json";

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

function renderCard(element: HTMLElement, props: Props, colors: WidgetColors, locale?: string): void {
  const en = locale?.startsWith("en");
  const labels = en
    ? { online: "Online", warning: "Warning", offline: "Offline", maintenance: "Maintenance", unknown: "Unknown" }
    : { online: "在线", warning: "告警", offline: "离线", maintenance: "维护", unknown: "未知" };
  const label = props.statusLabel || labels[props.status] || labels.unknown;
  const statusColor = {
    unknown: colors.statusOffline,
    online: colors.statusOnline,
    warning: colors.statusWarning,
    offline: colors.statusOffline,
    maintenance: colors.statusMaintenance,
  }[props.status] ?? colors.primary;
  const standard = !!element.closest('[data-widget-density]');
  const short = standard && element.clientHeight < 144;
  const progressColor = props.progressColor || (standard ? colors.primary : statusColor);
  const captionSize = standard && props.metaFontSize === 13
    ? "var(--w-caption-size)" : props.metaFontSize + "px";
  const readingSize = standard && props.valueFontSize === 32
    ? "var(--w-reading-size)" : props.valueFontSize + "px";
  const showSecondary = props.secondaryValue != null && props.secondaryValue !== "" && props.secondaryValue !== "—";
  const showProgress = props.progress != null && Number.isFinite(props.progress);
  const surfaceBg = colors.surface;
  const shadowColor = colors.surfaceShadow;
  const titleColor = colors.textPrimary;
  const metaColor = colors.textSecondary;
  const subtleColor = colors.textMuted;
  const compactPadding = props.compact ? "14px 16px" : "18px 18px";
  const gap = props.compact ? 10 : 14;

  element.style.cssText = `
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    overflow: hidden;
    border-radius: inherit;
    font-family: var(--w-font, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
  `;

  element.innerHTML = `
    <div style="
      width:100%;
      height:100%;
      box-sizing:border-box;
      ${standard ? "justify-content:flex-start;overflow:auto;" : `border-radius:18px;
      background:${surfaceBg};
      border:1px solid ${colors.surfaceBorder};
      box-shadow:0 10px 26px ${shadowColor};
      padding:${compactPadding};`}
      display:flex;
      flex-direction:column;
      gap:${standard ? (props.compact || short ? "4px" : "var(--w-content-gap)") : gap + "px"};
    ">
      <div style="
        display:flex;
        align-items:flex-start;
        justify-content:space-between;
        gap:var(--w-inline-gap,12px);
      ">
        <div style="min-width:0;">
          <div title="${escapeHtml(props.title)}" style="
            color:${titleColor};
            font-size:${props.titleFontSize}px;
            font-weight:600;
            line-height:var(--w-title-line,1.35);
            white-space:nowrap;
            overflow:hidden;
            text-overflow:ellipsis;
          ">${escapeHtml(props.title)}</div>
          <div style="
            display:${short || !props.zone ? "none" : "block"};
            margin-top:var(--w-label-gap,4px);
            color:${metaColor};
            font-size:${captionSize};line-height:var(--w-caption-line,normal);
            white-space:nowrap;
            overflow:hidden;
            text-overflow:ellipsis;
          ">${escapeHtml(props.zone)}</div>
        </div>
        <div style="
          flex:0 0 auto;
          ${standard ? `display:flex;align-items:center;gap:var(--w-label-gap);font-size:${captionSize};line-height:var(--w-title-line);` : `padding:6px 10px;
          border-radius:999px;
          background:${withAlpha(statusColor, 0.12)};
          color:${statusColor};
          font-size:${captionSize};line-height:var(--w-caption-line,normal);
          font-weight:600;
          line-height:1;`}
        ">${standard ? statusGlyph(props.status) : ""}${escapeHtml(label)}</div>
      </div>

      <div style="
        display:flex;
        align-items:flex-end;
        flex-wrap:wrap;
        justify-content:space-between;
        gap:var(--w-inline-gap,18px);
      ">
        <div style="${standard ? "flex:1;min-width:40%;" : ""}">
          <div style="
            color:${metaColor};
            font-size:${captionSize};line-height:var(--w-caption-line,normal);
            margin-bottom:4px;
          ">${escapeHtml(props.primaryLabel)}</div>
          <div style="
            color:${titleColor};
            font-size:${readingSize};
            font-weight:${standard ? 600 : 700};
            line-height:var(--w-reading-line,1);
            letter-spacing:-0.02em;
          ">
            ${escapeHtml(props.primaryValue)}<span style="font-size:${standard ? captionSize : Math.max(props.valueFontSize * 0.48, 12) + "px"};margin-left:4px;font-weight:400;color:${metaColor};">${props.primaryValue === "—" ? "" : escapeHtml(props.primaryUnit)}</span>
          </div>
        </div>
        <div style="display:${showSecondary ? "block" : "none"};${standard ? "flex:1;min-width:40%;padding-left:var(--w-content-gap);border-left:1px solid var(--w-border);" : "text-align:right;"}">
          <div style="
            color:${metaColor};
            font-size:${captionSize};line-height:var(--w-caption-line,normal);
            margin-bottom:4px;
          ">${escapeHtml(props.secondaryLabel)}</div>
          <div style="
            color:${titleColor};
            font-size:${standard ? readingSize : Math.max(props.valueFontSize * 0.6, 16) + "px"};
            font-weight:600;
            line-height:var(--w-reading-line,1.1);
          ">
            ${escapeHtml(props.secondaryValue)}<span style="font-size:${standard ? captionSize : Math.max(props.valueFontSize * 0.34, 11) + "px"};margin-left:4px;font-weight:400;color:${standard ? metaColor : subtleColor};">${props.secondaryValue === "—" ? "" : escapeHtml(props.secondaryUnit)}</span>
          </div>
        </div>
      </div>

      <div style="display:${showProgress ? "block" : "none"};margin-top:auto;">
        <div style="
          display:flex;
          align-items:center;
          justify-content:space-between;
          margin-bottom:var(--w-label-gap,8px);
          color:${metaColor};
          font-size:${captionSize};line-height:var(--w-caption-line,normal);
        ">
          <span>${en ? "Operating level" : "运行强度"}</span>
          <span>${props.progress == null ? "—" : Math.round(props.progress) + "%"}</span>
        </div>
        <div style="
          width:100%;
          height:var(--w-track-height,8px);
          border-radius:999px;
          background:${withAlpha(colors.fg, 0.12)};
          overflow:hidden;
        ">
          <div style="
            width:${Math.max(0, Math.min(100, props.progress ?? 0))}%;
            height:100%;
            border-radius:999px;
            background:${standard ? progressColor : `linear-gradient(90deg, ${withAlpha(progressColor, 0.72)}, ${progressColor})`};
          "></div>
        </div>
      </div>
    </div>
  `;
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
  controls,
  render: (element: HTMLElement, props: Props, ctx: WidgetOverlayContext) => {
    let locale = ctx?.locale;
    let currentProps = props;
    let colors = resolveWidgetColors(element);

    renderCard(element, currentProps, colors, locale);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => {
        colors = resolveWidgetColors(element);
        renderCard(element, currentProps, colors, locale);
      });
      observer.observe(element);
    }

    return {
      update: (nextProps: Props, nextCtx: WidgetOverlayContext) => {
        locale = nextCtx?.locale ?? locale;
        currentProps = nextProps;
        colors = resolveWidgetColors(element);
        renderCard(element, currentProps, colors, locale);
      },
      destroy: () => {
        observer?.disconnect();
        element.innerHTML = "";
      }
    };
  }
});

export default Main;
