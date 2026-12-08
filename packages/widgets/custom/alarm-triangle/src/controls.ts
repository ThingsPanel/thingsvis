import { createControlPanel } from '@thingsvis/widget-sdk';
import { PropsSchema } from './schema';

const labels = 'widgets.thingsvis-widget-custom-alarm-triangle';
const defaults = PropsSchema.parse({});

export const controls = createControlPanel()
  .addContentGroup((group) => {
    group.addSelect('level', {
      label: `${labels}.level`,
      binding: true,
      options: [
        { label: `${labels}.unknown`, value: 'unknown' },
        { label: `${labels}.normal`, value: 'normal' },
        { label: `${labels}.info`, value: 'info' },
        { label: `${labels}.warning`, value: 'warning' },
        { label: `${labels}.critical`, value: 'critical' },
      ],
    });
  })
  .addGroup(
    'currentColors',
    (group) => {
      group.addColorPicker('normalColor', {
        label: `${labels}.normal`,
        default: defaults.normalColor,
      });
      group.addColorPicker('infoColor', { label: `${labels}.info`, default: defaults.infoColor });
      group.addColorPicker('warningColor', {
        label: `${labels}.warning`,
        default: defaults.warningColor,
      });
      group.addColorPicker('criticalColor', {
        label: `${labels}.critical`,
        default: defaults.criticalColor,
      });
      group.addColorPicker('activeColor', {
        label: `${labels}.active`,
        default: defaults.activeColor,
      });
      group.addColorPicker('unknownColor', {
        label: `${labels}.unknown`,
        default: defaults.unknownColor,
      });
    },
    { label: `${labels}.colors`, showWhen: { field: 'useLatest', value: false } },
  )
  .addGroup(
    'latestColors',
    (group) => {
      group.addColorPicker('noHistoryColor', {
        label: `${labels}.noHistory`,
        default: defaults.noHistoryColor,
      });
      group.addColorPicker('latestInfoColor', {
        label: `${labels}.info`,
        default: defaults.latestInfoColor,
      });
      group.addColorPicker('latestWarningColor', {
        label: `${labels}.warning`,
        default: defaults.latestWarningColor,
      });
      group.addColorPicker('latestCriticalColor', {
        label: `${labels}.critical`,
        default: defaults.latestCriticalColor,
      });
      group.addColorPicker('latestUnknownColor', {
        label: `${labels}.unknown`,
        default: defaults.latestUnknownColor,
      });
    },
    { label: `${labels}.colors`, showWhen: { field: 'useLatest', value: true } },
  )
  .build();
