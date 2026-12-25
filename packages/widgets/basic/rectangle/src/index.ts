import { metadata } from './metadata';
import { PropsSchema, type Props } from './schema';
import { controls } from './controls';
import { defineWidget } from '@thingsvis/widget-sdk';

import zh from './locales/zh.json';
import en from './locales/en.json';

function renderRectangle(element: HTMLElement, props: Props): void {
  element.style.width = '100%';
  element.style.height = '100%';
  element.style.boxSizing = 'border-box';
  element.style.backgroundColor = props.fill;
  element.style.border = props.fill?.startsWith('var(--w-selected') ? '1px solid var(--w-primary)' : '';
  element.style.borderRadius = 'var(--w-control-radius, 0px)';
  element.style.opacity = String(props.opacity);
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
  render: (element: HTMLElement, props: Props) => {
    renderRectangle(element, props);

    return {
      update: (nextProps: Props) => {
        renderRectangle(element, nextProps);
      },
      destroy: () => {
        element.removeAttribute('style');
      },
    };
  },
});

export default Main;
