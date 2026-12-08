import { useId, useState } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { DataBinding } from '@thingsvis/schema';
import { Button } from '@/components/ui/button';
import { TEMPLATE_DEVICE_ID } from '@/lib/embedded/hostDataSourcePolicy';
import {
  ensurePlatformDeviceDataSource,
  getDeviceDataSourceId,
  parseDeviceDataSourceId,
} from '@/lib/embedded/platformDeviceDataSource';
import { dataSourceManager } from '@/lib/store';
import { usePlatformDeviceStore } from '@/lib/stores/platformDeviceStore';
import { DeviceSelectorModal } from './DeviceSelectorModal';
import {
  getBinding,
  makeFieldBindingExpression,
  parseFieldBindingExpression,
  removeBinding,
  upsertBinding,
} from './bindingStorage';

const highest = 'device_alarm_highest_level';
const latest = 'latest_device_alarm_level';

type Props = {
  bindings?: DataBinding[];
  contextDeviceId?: string;
  updateNode: (changes: {
    props: { level: string; useLatest: boolean };
    data: DataBinding[];
  }) => void;
};

export function AlarmLevelSourcePicker({ bindings, contextDeviceId, updateNode }: Props) {
  const { t } = useTranslation('editor');
  const fieldId = useId();
  const [open, setOpen] = useState(false);
  const [groupId, setGroupId] = useState('__all__');
  const devices = usePlatformDeviceStore((state) => state.devices);
  const groups = usePlatformDeviceStore((state) => state.groups);
  const binding = getBinding(bindings, 'level');
  const selection = binding && parseFieldBindingExpression(binding.expression);
  const boundDeviceId = selection && parseDeviceDataSourceId(selection.dataSourceId);
  const deviceId = boundDeviceId || contextDeviceId;
  const field = selection?.fieldPath === latest ? latest : highest;
  const isAlarmBinding = Boolean(
    boundDeviceId && (selection?.fieldPath === highest || selection?.fieldPath === latest),
  );
  const deviceName =
    devices.find((device) => device.deviceId === deviceId)?.deviceName ||
    (deviceId &&
      dataSourceManager
        .getAllConfigs()
        .find((source) => source.id === getDeviceDataSourceId(deviceId))?.name);

  function bind(id: string, name: string | undefined, fieldPath: string) {
    ensurePlatformDeviceDataSource({ deviceId: id, deviceName: name });
    const dataSourceId = getDeviceDataSourceId(id);
    const levelBinding = {
      targetProp: 'level',
      dataSourcePath: `ds.${dataSourceId}.data`,
      expression: makeFieldBindingExpression({ dataSourceId, fieldPath }),
    };
    updateNode({
      props: { level: 'unknown', useLatest: fieldPath === latest },
      data: upsertBinding(bindings, levelBinding),
    });
    if (window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'thingsvis:requestFieldData',
          payload: { dataSourceId, deviceId: id, fieldIds: [fieldPath] },
        },
        '*',
      );
    }
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <label htmlFor={fieldId + '-device'} className="text-sm font-medium text-muted-foreground">
          {t('alarmTriangle.device')}
        </label>
        <div className="flex gap-1">
          <Button
            id={fieldId + '-device'}
            type="button"
            variant="outline"
            className="h-8 w-full justify-start px-3"
            onClick={() =>
              contextDeviceId ? bind(contextDeviceId, deviceName, field) : setOpen(true)
            }
          >
            <span className="truncate">
              {deviceId === TEMPLATE_DEVICE_ID
                ? t('alarmTriangle.templateDevice')
                : deviceName || deviceId || t('alarmTriangle.chooseDevice')}
            </span>
          </Button>
          {binding && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              aria-label={t('alarmTriangle.clearDevice')}
              onClick={() =>
                updateNode({
                  props: { level: 'unknown', useLatest: false },
                  data: removeBinding(bindings, 'level'),
                })
              }
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
        <DeviceSelectorModal
          open={open}
          onOpenChange={setOpen}
          groups={groups}
          selectedGroupId={groupId}
          selectedDeviceId={deviceId}
          onGroupChange={setGroupId}
          onGroupsLoaded={usePlatformDeviceStore.getState().setGroups}
          onDevicesLoaded={usePlatformDeviceStore.getState().setDevicesForGroup}
          onSelect={(device) => bind(device.deviceId, device.deviceName, field)}
        />
      </div>
      <div className="space-y-1.5">
        <label htmlFor={fieldId} className="text-sm font-medium text-muted-foreground">
          {t('alarmTriangle.field')}
        </label>
        <select
          id={fieldId}
          value={binding && !isAlarmBinding ? '' : field}
          disabled={!deviceId}
          onChange={(event) => deviceId && bind(deviceId, deviceName, event.target.value)}
          className="w-full h-8 px-2 text-sm rounded-md border border-input bg-background disabled:opacity-60"
        >
          {binding && !isAlarmBinding && (
            <option disabled value="">
              {t('alarmTriangle.existingBinding')}
            </option>
          )}
          <option value={highest}>{t('alarmTriangle.highest')}</option>
          <option value={latest}>{t('alarmTriangle.latest')}</option>
        </select>
        {isAlarmBinding && (
          <p className="text-xs text-muted-foreground">
            {t(field === latest ? 'alarmTriangle.latestHint' : 'alarmTriangle.highestHint')}
          </p>
        )}
      </div>
    </div>
  );
}
