import { afterEach, describe, expect, it } from 'vitest';
import { mountWidget } from '../../test-utils/widgetLifecycle';
import Main from './src/index';

function getCardRoot(element: HTMLElement): HTMLElement | null {
  return element.firstElementChild as HTMLElement | null;
}

describe('interaction/value-card widget', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('leaves the content inset to the host card and does not render a plugin-owned card surface', () => {
    const harness = mountWidget(Main, {
      locale: 'zh',
      props: Main.schema.parse({}),
    });

    const cardRoot = getCardRoot(harness.element);
    expect(cardRoot?.style.padding).toBe('');
    expect(cardRoot?.style.boxSizing).toBe('border-box');
    const style = cardRoot?.getAttribute('style') ?? '';
    expect(style).not.toContain('background:');
    expect(style).not.toContain('box-shadow:');
    expect(style).not.toContain('border:');

    harness.destroy();
  });

  it('shows only icon, title, value, and suffix by default', () => {
    const harness = mountWidget(Main, {
      locale: 'zh',
      props: Main.schema.parse({}),
    });

    const html = harness.element.innerHTML;
    expect(html).toContain('总览数值');
    expect(html).toContain('0.00');
    expect(html).toContain('元');
    expect(html).not.toContain('较上月');
    expect(html).not.toContain('▲');
    expect(html).not.toContain('▼');
    expect(html).not.toContain('￥');

    harness.destroy();
  });

  it('renders a bound summary with a unit and a real history, then drops the chart when narrowed', () => {
    const props = Main.schema.parse({
      iconPosition: 'topRight',
      title: '在线设备',
      value: 1192,
      suffix: '台',
      precision: 0,
      subtitle: '较昨日 +152 台',
      sourceLabel: '园区总表',
      updateLabel: '16:30 更新',
      sparkline: [{ value: 10 }, { value: 12 }, { value: 11 }],
    });
    const harness = mountWidget(Main, { locale: 'zh', props });
    const el = harness.element;
    harness.update({ props, size: { width: 300, height: 112 } });
    expect(el.querySelector('[data-value-card-layout="summary"]')).not.toBeNull();
    expect(el.querySelector('[data-value-card-value]')?.textContent).toContain('1,192');
    expect(el.querySelector('[data-value-card-value]')?.textContent).toContain('台');
    expect(el.querySelector('[data-value-card-subtitle]')?.textContent).toContain('较昨日 +152 台');
    expect(el.querySelector('[data-value-card-sparkline] polyline')?.getAttribute('points')).toBe(
      '0.00,31.00 50.00,3.00 100.00,17.00',
    );
    expect(el.querySelector('[data-value-card-meta]')).toBeNull();
    harness.update({ props, size: { width: 300, height: 168 } });
    expect(el.querySelector('[data-value-card-meta]')?.textContent).toContain('园区总表  ·  16:30 更新');
    harness.update({ props: { ...props, sparkline: [] }, size: { width: 300, height: 112 } });
    expect(el.querySelector('[data-value-card-sparkline]')).toBeNull();
    harness.update({ props, size: { width: 136, height: 80 } });
    expect(el.querySelector('[data-value-card-sparkline]')).toBeNull();
    expect(el.textContent).toContain('较昨日 +152 台');
    harness.destroy();
  });

  it('uses a persisted device-model unit over the default suffix', () => {
    const harness = mountWidget(Main, {
      locale: 'zh',
      props: Main.schema.parse({ title: 'illuminance', value: 178, suffix: '元', unit: 'lux' }),
    });

    const html = harness.element.innerHTML;
    expect(html).toContain('illuminance');
    expect(html).toContain('178.00');
    expect(html).toContain('lux');
    expect(html).not.toContain('元');

    harness.destroy();
  });

  it('does not add a second inset when persistence supplies a transparent background', () => {
    const harness = mountWidget(Main, {
      locale: 'zh',
      props: Main.schema.parse({}),
      baseStyle: {
        background: {
          color: 'transparent',
          opacity: 1,
        },
      },
    });

    const cardRoot = getCardRoot(harness.element);
    expect(cardRoot?.style.padding).toBe('');

    harness.destroy();
  });

  it('leaves padding to the host for an auto card with a transparent background', () => {
    const harness = mountWidget(Main, {
      locale: 'zh',
      props: Main.schema.parse({}),
      baseStyle: {
        background: {
          color: 'transparent',
          opacity: 1,
        },
        card: {
          enabled: true,
          appearance: 'auto',
        },
      },
    });

    const cardRoot = getCardRoot(harness.element);
    expect(cardRoot?.style.padding).toBe('');

    harness.destroy();
  });

  it('leaves padding to the host for legacy enabled cards', () => {
    const harness = mountWidget(Main, {
      locale: 'zh',
      props: Main.schema.parse({}),
      baseStyle: {
        background: { color: 'transparent', opacity: 1 },
        card: { enabled: true },
      },
    });

    const cardRoot = getCardRoot(harness.element);
    expect(cardRoot?.style.padding).toBe('');

    harness.destroy();
  });
});
