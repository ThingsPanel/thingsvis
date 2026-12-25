import { describe, expect, it } from 'vitest';
import { resolveFillTextColor } from './themeContext';

describe('button foreground', () => {
  it('uses the same contrast rule for long and short hex colors', () => {
    expect(resolveFillTextColor('#fff')).toBe('#101828');
    expect(resolveFillTextColor('#56d6ff')).toBe('#101828');
    expect(resolveFillTextColor('#000')).toBe('#ffffff');
    expect(resolveFillTextColor('#625ada')).toBe('#ffffff');
    expect(resolveFillTextColor('var(--accent)', 'currentColor')).toBe('currentColor');
  });
});
