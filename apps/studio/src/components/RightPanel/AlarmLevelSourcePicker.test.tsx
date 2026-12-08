import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { DataBinding } from '@thingsvis/schema';
import { describe, expect, it, vi } from 'vitest';
import { AlarmLevelSourcePicker } from './AlarmLevelSourcePicker';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/lib/store', () => ({
  dataSourceManager: {
    getAllConfigs: () => [],
    registerDataSource: vi.fn().mockResolvedValue(undefined),
  },
}));
vi.mock('./DeviceSelectorModal', () => ({
  DeviceSelectorModal: ({
    open,
    onSelect,
    onOpenChange,
  }: {
    open: boolean;
    onSelect: (device: { deviceId: string; deviceName: string }) => void;
    onOpenChange: (open: boolean) => void;
  }) =>
    open && (
      <button
        onClick={() => {
          onSelect({ deviceId: 'pump-1', deviceName: 'Pump' });
          onOpenChange(false);
        }}
      >
        Pump
      </button>
    ),
}));

describe('alarm level source picker', () => {
  it('binds the device in one selection and restores the selected field on reopen', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('React', React);
    const parent = Object.getOwnPropertyDescriptor(window, 'parent');
    const postMessage = vi.fn();
    Object.defineProperty(window, 'parent', { configurable: true, value: { postMessage } });
    const container = document.createElement('div');
    const root = createRoot(container);
    const other = { targetProp: 'opacity', expression: '{{ var.opacity }}' };
    let saved: DataBinding[] = [other];
    let latest = false;
    let current = false;
    function Editor() {
      const [bindings, setBindings] = useState(saved);
      return (
        <AlarmLevelSourcePicker
          bindings={bindings}
          updateNode={(changes) => {
            saved = changes.data;
            latest = changes.props.useLatest;
            current = changes.props.useAlarmStatus;
            setBindings(saved);
          }}
        />
      );
    }
    try {
      await act(async () => root.render(<Editor />));
      expect(container.querySelector('select')).toBeNull();
      await act(async () => container.querySelector('button')!.click());
      await act(async () =>
        Array.from(container.querySelectorAll('button'))
          .find((button) => button.textContent === 'Pump')!
          .click(),
      );
      const field = container.querySelector('select')!;
      expect(container.querySelector('details')?.open).toBe(false);
      expect(container.querySelector('summary')?.textContent).toBe('alarmTriangle.currentHint');
      expect(field.value).toBe('current');
      expect(current).toBe(true);
      expect(saved.map((b) => [b.targetProp, b.expression])).toEqual([
        ['opacity', other.expression],
        ['active', '{{ ds.__platform_pump-1__.data.device_alarm_active }}'],
        ['level', '{{ ds.__platform_pump-1__.data.device_alarm_highest_level }}'],
      ]);
      expect(postMessage).toHaveBeenLastCalledWith(
        {
          type: 'thingsvis:requestFieldData',
          payload: {
            deviceId: 'pump-1',
            dataSourceId: '__platform_pump-1__',
            fieldIds: ['device_alarm_active', 'device_alarm_highest_level'],
          },
        },
        '*',
      );
      await act(async () => {
        container.querySelector('summary')!.click();
        field.value = 'latest';
        field.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(latest).toBe(true);
      expect(current).toBe(false);
      expect(saved.map((binding) => binding.expression)).toEqual([
        other.expression,
        '{{ ds.__platform_pump-1__.data.latest_device_alarm_level }}',
      ]);
      await act(async () => root.render(<Editor key="reopen" />));
      expect(container.querySelector('select')?.value).toBe('latest');
      await act(async () => {
        const display = container.querySelector('select')!;
        display.value = 'current';
        display.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(current).toBe(true);
      expect(saved.map((b) => b.targetProp)).toEqual(['opacity', 'active', 'level']);
      await act(async () =>
        container
          .querySelector<HTMLButtonElement>('[aria-label="alarmTriangle.clearDevice"]')!
          .click(),
      );
      expect(saved).toEqual([other]);
      expect(container.querySelector('select')).toBeNull();
    } finally {
      await act(async () => root.unmount());
      if (parent) Object.defineProperty(window, 'parent', parent);
      vi.unstubAllGlobals();
    }
  });
});
