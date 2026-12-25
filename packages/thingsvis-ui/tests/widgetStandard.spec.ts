import { describe, expect, it } from 'vitest';
import { CanvasThemeOverridesSchema, NEW_CANVAS_THEME, validateCanvasTheme } from '@thingsvis/schema';
import { widgetDensity } from '../src/utils/cardStyle';
import { createCanvasThemeOverrideStyle, normalizeCanvasThemeOverrides } from '../src/utils/canvasThemeOverrides';

describe('canvas appearance', () => {
  it('keeps old dashboards on their original theme and density', () => {
    expect(validateCanvasTheme(NEW_CANVAS_THEME)).toBe('violet');
    expect(validateCanvasTheme(undefined)).toBe('dawn');
    expect(widgetDensity({}, 240)).toBeUndefined();
    const base = { stylePreset: 'standard', card: { enabled: true, showSubtitle: false, titleFontSize: 16 } } as const;
    expect(widgetDensity({ stylePreset: 'standard' }, 120)).toBe('standard');
    expect(widgetDensity(base, 319)).toBe('compact');
    expect(widgetDensity(base, 320)).toBe('standard');
    expect(widgetDensity(base, 240, 'standard')).toBe('standard');
    expect(widgetDensity(base, 390, 'touch')).toBe('touch');
  });

  it('preserves zero, validates density and does not persist CSS units', () => {
    const overrides = { density: 'compact', cardPadding: '0', cardRadius: '4' };
    expect(CanvasThemeOverridesSchema.parse(overrides)).toEqual(overrides);
    expect(normalizeCanvasThemeOverrides(overrides)).toEqual(overrides);
    expect(createCanvasThemeOverrideStyle(overrides)).toEqual({
      '--w-density': 'compact', '--w-custom-inset': '0px', '--w-custom-radius': '4px',
    });
    const invalid = { density: 'small', cardPadding: '33', cardRadius: '-1', surface: 'url(file)' };
    expect(createCanvasThemeOverrideStyle(invalid)).toEqual({});
    expect(normalizeCanvasThemeOverrides(invalid)).toBeUndefined();
  });

  it('supports older foreground tokens without overriding explicit choices', () => {
    expect(createCanvasThemeOverrideStyle({ textPrimary: '#abc' })).toMatchObject({ '--w-fg': '#abc' });
    expect(createCanvasThemeOverrideStyle({ textPrimary: '#abc', fg: '#fff' })).toMatchObject({ '--w-fg': '#fff' });
  });
});
