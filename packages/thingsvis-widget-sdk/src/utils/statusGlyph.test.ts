import { describe, expect, it } from 'vitest';
import { statusKind, tableStatusGlyph } from './statusGlyph';

describe('semantic status glyphs', () => {
  it.each([['在线','online'],['离线','offline'],['严重','critical'],['告警','warning'],['维护','maintenance']])(
    'uses a theme token for %s', (text, key) => {
      expect(statusKind(text)).toBe(key);
      expect(tableStatusGlyph('deviceStatus', text)).toContain('--w-status-' + key);
    },
  );

  it('leaves arbitrary body cells and unknown values alone', () => {
    expect(tableStatusGlyph('message', '告警')).toBe('');
    expect(tableStatusGlyph('status', 'other')).toBe('');
    expect(tableStatusGlyph('status', '<img>')).toBe('');
  });
});
