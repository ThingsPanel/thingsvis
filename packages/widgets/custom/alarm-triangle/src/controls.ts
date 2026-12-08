import { createControlPanel } from '@thingsvis/widget-sdk';

const labels = 'widgets.thingsvis-widget-custom-alarm-triangle';

export const controls = createControlPanel()
  .addContentGroup((group) => {
    group.addSelect('level', {
      label: `${labels}.level`,
      binding: true,
      options: [
        { label: `${labels}.unknown`, value: 'unknown' },
        { label: `${labels}.normal`, value: 'normal' },
        { label: `${labels}.warning`, value: 'warning' },
        { label: `${labels}.critical`, value: 'critical' },
      ],
    });
  })
  .addStyleGroup((group) => {
    group.addColorPicker('criticalColor', { label: `${labels}.critical` });
    group.addColorPicker('warningColor', { label: `${labels}.warning` });
    group.addColorPicker('normalColor', { label: `${labels}.normal` });
  })
  .build();
