import { metadata } from './metadata';
import { PropsSchema, getDefaultProps, type Props } from './schema';
import { controls } from './controls';
import { defineWidget, type WidgetOverlayContext, resolveWidgetColors, type WidgetColors } from '@thingsvis/widget-sdk';

import zh from './locales/zh.json';
import en from './locales/en.json';

function renderSlider(element: HTMLElement, props: Props, colors: WidgetColors, emit?: (event: string, data: unknown) => void): () => void {
  const textPrimary = props.textColor || colors.fg;
  const trackColor = props.trackColor || colors.primary;
  
  element.style.cssText = `
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    overflow: hidden;
    border-radius: inherit;
    font-family: var(--w-font, Inter, Noto Sans SC, Noto Sans, sans-serif);
  `;
  
  // Keep a full-height touch target when a grid row is only 50px high.
  const inline = element.clientWidth >= 220 && element.clientHeight < 70;
  const labelHtml = props.label || props.showValue ? `
    <div style="
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: ${inline ? 0 : 8}px;
      ${inline ? 'gap: 10px; flex: none; max-width: 45%;' : ''}
    ">
      <span style="
        font-size: 13px;
        color: ${textPrimary};
        font-weight: 500;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      ">${props.label}</span>
      ${props.showValue ? `
        <span style="
          font-size: 13px;
          color: ${textPrimary};
          font-weight: 600;
        ">${props.value.toFixed(props.step < 1 ? 2 : 0)}${props.unit ? ' ' + props.unit : ''}</span>
      ` : ''}
    </div>
  ` : '';
  
  element.innerHTML = `
    <div style="
      display: flex;
      flex-direction: ${inline ? 'row' : 'column'};
      ${inline ? 'align-items: center; gap: 12px;' : ''}
      justify-content: center;
      width: 100%;
      height: 100%;
      padding: ${element.closest('[data-widget-density]') ? '0 8px' : '8px 12px'};
      box-sizing: border-box;
    ">
      ${labelHtml}
      <input 
        type="range"
        min="${props.min}"
        max="${props.max}"
        step="${props.step}"
        value="${props.value}"
        ${props.disabled ? 'disabled' : ''}
        style="
          width: 100%;
          min-width: 0;
          height: var(--w-control-height, 16px);
          min-height: 16px;
          margin: 0;
          accent-color: ${trackColor};
          cursor: ${props.disabled ? 'not-allowed' : 'pointer'};
          opacity: ${props.disabled ? 0.5 : 1};
        "
      />
    </div>
  `;
  
  const input = element.querySelector('input');
  let timer: ReturnType<typeof setTimeout> | null = null;
  
  if (input) {
    input.style.setProperty('--w-slider-color', trackColor);
    const paint = () => {
      const range = props.max - props.min;
      input.style.setProperty('--w-slider-pct', (range > 0 ? (input.valueAsNumber - props.min) * 100 / range : 0) + '%');
    };
    paint();
    input.addEventListener('input', () => {
      paint();
      const v = parseFloat(input.value);
      const valueLabel = element.querySelector('span:last-child');
      if (valueLabel && props.showValue) {
        valueLabel.textContent = `${v.toFixed(props.step < 1 ? 2 : 0)}${props.unit ? ' ' + props.unit : ''}`;
      }
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        emit?.('change', v);
      }, 500);
    });
  }
  
  return () => {
    if (timer) clearTimeout(timer);
  };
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
    let cleanup = renderSlider(element, currentProps, colors, ctx.emit);
    
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        colors = resolveWidgetColors(element);
        cleanup();
        cleanup = renderSlider(element, currentProps, colors, ctx.emit);
      });
      ro.observe(element);
    }
    
    return {
      update: (newProps: Props, newCtx: WidgetOverlayContext) => {
        currentProps = newProps;
        colors = resolveWidgetColors(element);
        cleanup();
        cleanup = renderSlider(element, currentProps, colors, newCtx.emit);
      },
      destroy: () => {
        cleanup();
        ro?.disconnect();
        element.innerHTML = '';
      }
    };
  }
});

export default Main;
