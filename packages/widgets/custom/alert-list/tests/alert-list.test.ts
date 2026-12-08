import { expect, it } from 'vitest';
import { mountWidget } from '../../../test-utils/widgetLifecycle';
import { Main } from '../src';

it('only renders device records after binding, with examples available for the editor catalog', () => {
  expect(Main.sampleData?.items).toEqual(Main.standaloneDefaults?.items);
  expect(Main.sampleData?.items).toHaveLength(3);
  const widget = mountWidget(Main, { locale: 'zh' });
  expect(widget.element.textContent).toContain('暂无告警');
  expect(Main.previewDefaults?.items).toEqual([]);
  widget.update({ props: { items: null } });
  expect(widget.element.textContent).toContain('等待设备告警数据');
  expect(widget.element.textContent).not.toContain('冷水机组');
  widget.update({ props: { items: [{ level: 'warning', title: 'Device alarm' }] } });
  expect(widget.element.textContent).toContain('Device alarm');
  widget.update({ props: { items: [] } });
  expect(widget.element.textContent).toContain('暂无告警');
  expect(widget.element.textContent).not.toContain('Device alarm');
  widget.update({ props: { items: null }, locale: 'en' });
  expect(widget.element.textContent).toContain('Waiting for device alarm data');
  widget.destroy();
});
