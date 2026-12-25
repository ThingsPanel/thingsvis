import { metadata } from './metadata';
import { PropsSchema, getDefaultProps, type Props } from './schema';
import { controls } from './controls';
import { defineWidget, type WidgetOverlayContext, resolveLocaleRecord, resolveWidgetColors, type WidgetColors } from '@thingsvis/widget-sdk';

import zh from './locales/zh.json';
import en from './locales/en.json';

const localeCatalog = { en, zh } as const;

interface PresetRange {
  id: keyof RuntimeMessages['runtime']['presets'];
  get: () => { start: Date; end: Date };
}

type RuntimeMessages = {
  runtime: {
    presets: {
      today: string;
      yesterday: string;
      thisWeek: string;
      thisMonth: string;
      last7Days: string;
      last30Days: string;
    };
  };
};

function getRuntimeMessages(locale: string | undefined): RuntimeMessages {
  return resolveLocaleRecord(localeCatalog, locale) as RuntimeMessages;
}

const PRESETS: PresetRange[] = [
  {
    id: 'today',
    get() {
      const s = new Date(); s.setHours(0, 0, 0, 0);
      const e = new Date(); e.setHours(23, 59, 59, 999);
      return { start: s, end: e };
    },
  },
  {
    id: 'yesterday',
    get() {
      const s = new Date(); s.setDate(s.getDate() - 1); s.setHours(0, 0, 0, 0);
      const e = new Date(); e.setDate(e.getDate() - 1); e.setHours(23, 59, 59, 999);
      return { start: s, end: e };
    },
  },
  {
    id: 'thisWeek',
    get() {
      const s = new Date(); const day = s.getDay();
      s.setDate(s.getDate() - (day === 0 ? 6 : day - 1)); s.setHours(0, 0, 0, 0);
      const e = new Date(); return { start: s, end: e };
    },
  },
  {
    id: 'thisMonth',
    get() {
      const s = new Date(); s.setDate(1); s.setHours(0, 0, 0, 0);
      const e = new Date(); return { start: s, end: e };
    },
  },
  {
    id: 'last7Days',
    get() {
      const s = new Date(); s.setDate(s.getDate() - 6); s.setHours(0, 0, 0, 0);
      const e = new Date(); return { start: s, end: e };
    },
  },
  {
    id: 'last30Days',
    get() {
      const s = new Date(); s.setDate(s.getDate() - 29); s.setHours(0, 0, 0, 0);
      const e = new Date(); return { start: s, end: e };
    },
  },
];

function withAlpha(color: string, alpha: number): string {
  const clamped = Math.max(0, Math.min(1, alpha));
  const normalized = color.trim();
  const hexMatch = normalized.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
  if (hexMatch?.[1]) {
    const hex = hexMatch[1];
    const fullHex = hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex;
    const num = Number.parseInt(fullHex, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${clamped})`;
  }
  const rgbMatch = normalized.match(/^rgba?\(([^)]+)\)$/i);
  if (rgbMatch?.[1]) {
    const parts = rgbMatch[1].split(',').map(p => p.trim());
    if (parts.length >= 3) {
      return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${clamped})`;
    }
  }
  return normalized;
}

function toLocalInputValue(iso: string): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return '';
  }
}

function renderDatePicker(
  element: HTMLElement, 
  props: Props, 
  colors: WidgetColors,
  locale: string | undefined,
  emit?: (event: string, data: unknown) => void
): void {
  const messages = getRuntimeMessages(locale);
  const textPrimary = props.textColor || colors.fg;
  const textSecondary = withAlpha(textPrimary, 0.7);
  const compact = props.compactTrigger || element.clientWidth > 0 && element.clientWidth < 370;
  const standard = !!element.closest('[data-widget-density]');
  const borderColor = standard ? 'var(--w-control-border)' : withAlpha(textPrimary, 0.15);
  const borderFocusColor = props.accentColor || colors.primary;
  const inputBg = standard ? colors.surface : withAlpha(textPrimary, 0.05);
  const accentColor = props.accentColor || colors.primary;
  
  const isDarkText = textPrimary.includes('#000') || textPrimary.includes('#111') || textPrimary.includes('rgba(0,') || textPrimary.includes('rgba(17,') || textPrimary.includes('rgb(0,');
  const colorScheme = isDarkText ? 'light' : 'dark';
  
  element.style.cssText = `
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
    border-radius: inherit;
    font-family: var(--w-font, Inter, Noto Sans SC, Noto Sans, sans-serif);
  `;
  
  const labelHtml = props.label ? `
    <div style="
      font-size: ${props.fontSize}px;
      font-weight: 600;
      color: ${textSecondary};
      margin-bottom: 4px;
      flex-shrink: 0;
    " data-picker-label></div>
  ` : '';
  
  const presetsHtml = props.showPresets ? PRESETS.map((preset) => `
    <button 
      class="preset-btn"
      data-preset-id="${preset.id}"
      style="
        font-size: ${props.fontSize}px;
        color: ${accentColor};
        border: 1px solid ${withAlpha(accentColor, 0.3)};
        border-radius: 4px;
        background: transparent;
        padding: 4px ${compact ? 3 : 8}px;
        cursor: pointer;
        min-height: var(--w-control-height, 28px);
        transition: all 0.2s;
        flex: 1 0 auto;
        text-align: center;
        white-space: nowrap;
      "
    >${messages.runtime.presets[preset.id]}</button>
  `).join('') : '';
  
  element.innerHTML = `
    <div style="
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      width: 100%;
      height: 100%;
      padding: ${standard ? '0' : '8px 10px'};
      overflow: auto;
      box-sizing: border-box;
      background: transparent;
    ">
      ${labelHtml}
      <div style="
        display: flex;
        align-items: center;
        gap: var(--w-inline-gap, 6px);
        width: 100%;
        margin-bottom: ${props.showPresets ? '8px' : '0'};
        flex: 1;
      ">
        <input 
          type="datetime-local"
          id="start-input"
          value="${toLocalInputValue(props.startTime)}"
          style="
            flex: 1;
            width: 0;
            height: 100%;
            min-height: 28px;
            max-height: var(--w-control-height, 100%);
            font-size: ${props.fontSize}px;
            font-family: inherit;
            padding: 4px 8px;
            border-radius: 4px;
            border: 1px solid ${borderColor};
            background: ${inputBg};
            color: ${textPrimary};
            color-scheme: ${colorScheme};
            outline: none;
            box-sizing: border-box;
            transition: all 0.2s;
          "
        />
        <span style="
          color: ${textSecondary};
          font-size: ${props.fontSize}px;
          flex-shrink: 0;
        ">→</span>
        <input 
          type="datetime-local"
          id="end-input"
          value="${toLocalInputValue(props.endTime)}"
          style="
            flex: 1;
            width: 0;
            height: 100%;
            min-height: 28px;
            max-height: var(--w-control-height, 100%);
            font-size: ${props.fontSize}px;
            font-family: inherit;
            padding: 4px 8px;
            border-radius: 4px;
            border: 1px solid ${borderColor};
            background: ${inputBg};
            color: ${textPrimary};
            color-scheme: ${colorScheme};
            outline: none;
            box-sizing: border-box;
            transition: all 0.2s;
          "
        />
      </div>
      ${props.showPresets ? `
        <div style="
          display: flex;
          gap: ${compact ? '4px' : 'var(--w-inline-gap, 6px)'};
          flex-wrap: nowrap;
          overflow-x: auto;
          flex-shrink: 0;
          flex: 0 0 auto;
        ">
          ${presetsHtml}
        </div>
      ` : ''}
    </div>
  `;
  
  const label = element.querySelector('[data-picker-label]');
  if (label) label.textContent = props.label;
  const startInput = element.querySelector('#start-input') as HTMLInputElement;
  const endInput = element.querySelector('#end-input') as HTMLInputElement;
  
  const bindInputFocus = (input: HTMLInputElement) => {
    input.addEventListener('focus', () => {
      input.style.borderColor = borderFocusColor;
      input.style.boxShadow = `0 0 0 1px ${withAlpha(borderFocusColor, 0.2)}`;
    });
    input.addEventListener('blur', () => {
      input.style.borderColor = borderColor;
      input.style.boxShadow = 'none';
    });
  };
  
  if (startInput) bindInputFocus(startInput);
  if (endInput) bindInputFocus(endInput);
  
  let updateSummary: (() => void) | undefined;
  let dialog: HTMLDialogElement | undefined;
  if (props.compactTrigger) {
    const en = locale?.startsWith('en');
    const panel = element.firstElementChild as HTMLElement;
    const title = props.label || (en ? 'Time range' : '时间范围');
    element.style.justifyContent = 'center';
    dialog = document.createElement('dialog');
    dialog.style.cssText = 'margin:auto;width:min(460px,calc(100vw - 24px));max-height:90dvh;padding:16px;border:1px solid var(--w-surface-border,#ddd);border-radius:6px;background:var(--w-surface,#fff);color:var(--w-text-primary,#1c2024)';
    dialog.setAttribute('aria-label', title);
    panel.style.height = 'auto';
    const inputs = startInput.parentElement!;
    inputs.style.flex = 'none';
    inputs.style.flexWrap = 'wrap';
    inputs.querySelector('span')?.remove();
    for (const field of [startInput, endInput]) {
      field.style.flex = '1 0 186px';
      field.style.height = 'var(--w-control-height,36px)';
      field.setAttribute('aria-label', field === startInput ? en ? 'Start' : '开始时间' : en ? 'End' : '结束时间');
    }
    const presets = panel.querySelector('.preset-btn')?.parentElement;
    if (presets) presets.style.flexWrap = 'wrap';
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = en ? 'Done' : '完成';
    close.style.cssText = 'cursor:pointer;display:block;margin:12px 0 0 auto;padding:0 18px;border:0;border-radius:4px;color:white;height:var(--w-control-height,36px)';
    close.style.backgroundColor = accentColor;
    close.onclick = () => dialog?.close();
    dialog.append(panel, close);
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.dataset.rangeTrigger = '';
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.style.cssText = 'display:flex;align-items:center;gap:8px;padding:0 12px;width:100%;height:var(--w-control-height,36px);cursor:pointer;border-radius:4px;border:1px solid var(--w-control-border,#ccc);background:var(--w-surface,white);font:inherit';
    trigger.style.color = textPrimary;
    trigger.style.fontSize = props.fontSize + 'px';
    trigger.innerHTML = '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor"><rect x="2" y="4" width="16" height="14" rx="2"/><path d="M6 2v4M14 2v4M2 9h16"/></svg><span style="flex:1;text-align:start;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span><svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor"/></svg>';
    const summary = trigger.querySelector('span')!;
    updateSummary = () => {
      const dates = [startInput.value, endInput.value].filter(Boolean);
      summary.textContent = dates.map(d => d.slice(0,10)).join(en ? ' – ' : ' 至 ') || title;
      trigger.title = dates.join(' – ').replace(/T/g, ' ') || title;
    };
    updateSummary();
    trigger.onclick = () => dialog?.showModal();
    element.append(trigger, dialog);
  }

  const emitChange = () => {
    const startVal = startInput?.value ? new Date(startInput.value).toISOString() : '';
    const endVal = endInput?.value ? new Date(endInput.value).toISOString() : '';
    updateSummary?.();
    emit?.('change', { startTime: startVal, endTime: endVal });
  };
  
  startInput?.addEventListener('change', emitChange);
  endInput?.addEventListener('change', emitChange);
  
  // Preset buttons
  element.querySelectorAll('.preset-btn').forEach(btn => {
    const presetId = btn.getAttribute('data-preset-id');
    const preset = PRESETS.find((entry) => entry.id === presetId);
    
    btn.addEventListener('mouseenter', () => {
      (btn as HTMLElement).style.background = accentColor;
      (btn as HTMLElement).style.color = '#fff';
    });
    
    btn.addEventListener('mouseleave', () => {
      (btn as HTMLElement).style.background = 'transparent';
      (btn as HTMLElement).style.color = accentColor;
    });
    
    btn.addEventListener('click', () => {
      if (preset && startInput && endInput) {
        const { start, end } = preset.get();
        startInput.value = toLocalInputValue(start.toISOString());
        endInput.value = toLocalInputValue(end.toISOString());
        emitChange();
        dialog?.close();
      }
    });
  });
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
    let currentProps = props;
    let colors = resolveWidgetColors(element);
    
    renderDatePicker(element, currentProps, colors, ctx.locale, ctx.emit);
    
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        if (currentProps.compactTrigger) return;
        colors = resolveWidgetColors(element);
        renderDatePicker(element, currentProps, colors, ctx.locale, ctx.emit);
      });
      ro.observe(element);
    }
    
    return {
      update: (newProps: Props, newCtx: WidgetOverlayContext) => {
        currentProps = newProps;
        colors = resolveWidgetColors(element);
        renderDatePicker(element, currentProps, colors, newCtx.locale, newCtx.emit);
      },
      destroy: () => {
        ro?.disconnect();
        element.innerHTML = '';
      }
    };
  }
});

export default Main;
