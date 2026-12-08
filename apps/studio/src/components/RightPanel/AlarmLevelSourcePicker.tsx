import { useId, useState } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { DataBinding } from '@thingsvis/schema';
import {
  alarmTriangleFields,
  getAlarmTriangleSource,
  setAlarmTriangleSource,
  type AlarmTriangleMode,
} from '@thingsvis/kernel';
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
import { getBinding } from './bindingStorage';

type Props = {
  bindings?: DataBinding[];
  contextDeviceId?: string;
  updateNode: (changes: ReturnType<typeof setAlarmTriangleSource>) => void;
};

export function AlarmLevelSourcePicker({ bindings, contextDeviceId, updateNode }: Props) {
  const { t } = useTranslation('editor');
  const fieldId = useId();
  const [open, setOpen] = useState(false);
  const [groupId, setGroupId] = useState('__all__');
  const devices = usePlatformDeviceStore((state) => state.devices);
  const groups = usePlatformDeviceStore((state) => state.groups);
  const binding = getBinding(bindings, 'level');
  const selection = getAlarmTriangleSource(bindings);
  const boundDeviceId = selection && parseDeviceDataSourceId(selection.sourceId);
  const deviceId = boundDeviceId || contextDeviceId;
  const mode = selection?.mode ?? 'current';
  const deviceName =
    devices.find((device) => device.deviceId === deviceId)?.deviceName ||
    (deviceId &&
      dataSourceManager
        .getAllConfigs()
        .find((source) => source.id === getDeviceDataSourceId(deviceId))?.name);

  function bind(id: string, name: string | undefined, display: AlarmTriangleMode) {
    ensurePlatformDeviceDataSource({ deviceId: id, deviceName: name });
    const dataSourceId = getDeviceDataSourceId(id);
    updateNode(setAlarmTriangleSource(bindings, dataSourceId, display));
    if (window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'thingsvis:requestFieldData',
          payload: { dataSourceId, deviceId: id, fieldIds: alarmTriangleFields[display] },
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
              contextDeviceId ? bind(contextDeviceId, deviceName, mode) : setOpen(true)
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
              onClick={() => updateNode(setAlarmTriangleSource(bindings))}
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
          onSelect={(device) => bind(device.deviceId, device.deviceName, mode)}
        />
      </div>
      {selection && deviceId ? (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">{t(`alarmTriangle.${mode}Hint`)}</summary>
          <label htmlFor={fieldId} className="mt-2 block">
            {t('alarmTriangle.display')}
          </label>
          <select
            id={fieldId}
            value={mode}
            onChange={(event) =>
              bind(deviceId, deviceName, event.target.value === 'latest' ? 'latest' : 'current')
            }
            className="mt-1 h-8 w-full rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="current">{t('alarmTriangle.current')}</option>
            <option value="latest">{t('alarmTriangle.latest')}</option>
          </select>
        </details>
      ) : (
        <p className="text-xs text-muted-foreground">
          {t(binding ? 'alarmTriangle.existingBinding' : 'alarmTriangle.currentHint')}
        </p>
      )}
    </div>
  );
}
