import { update, get } from 'idb-keyval';
import { apiClient } from '@/lib/api/client';
import { LibrarySaveSchema, type LibraryRecord, type LibrarySave } from '@thingsvis/schema';
const guestKey = 'thingsvis:guest:online-widgets:v1';

export async function listWidgets(cloud: boolean, widgetId?: string): Promise<LibraryRecord[]> {
  if (cloud) {
    const result = await apiClient.get<LibraryRecord[]>(
      '/online-widgets' + (widgetId ? '?widgetId=' + encodeURIComponent(widgetId) : ''),
    );
    if (!Array.isArray(result.data)) throw Error(result.error || '组件库加载失败');
    return result.data;
  }
  const records = (await get<LibraryRecord[]>(guestKey)) ?? [];
  return widgetId
    ? records.filter((r) => r.widgetId === widgetId)
    : records.filter((r, i) => records.findIndex((other) => other.widgetId === r.widgetId) === i);
}

export async function saveWidget(cloud: boolean, body: LibrarySave) {
  const value = LibrarySaveSchema.parse(body);
  if (cloud) {
    const result = await apiClient.post<LibraryRecord>('/online-widgets', value);
    if (!result.data?.version) throw Error(result.error || '保存失败');
    return result.data;
  }
  const { baseVersion, ...rest } = value;
  const item = { ...rest, version: baseVersion + 1, createdAt: new Date().toISOString() };
  await update<LibraryRecord[]>(guestKey, (items = []) => {
    if ((items.find((r) => r.widgetId === item.widgetId)?.version ?? 0) !== baseVersion)
      throw Error('版本已更新，请重新打开');
    return [item, ...items];
  });
  return item;
}
