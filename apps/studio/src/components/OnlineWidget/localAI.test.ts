import { describe, expect, it } from 'vitest';
import { localPrompt, parseLocalWidget } from './localAI';

const field = { key: 'f0', kind: 'number' as const, label: '转速', unit: 'rpm' };
const widget = {
  name: '风机',
  width: 320,
  height: 240,
  fields: [{ key: field.key, label: field.label, kind: field.kind, value: 900, bind: true }],
  source: 'function render(p: any) { return "<b>" + p.f0 + "</b>" }',
};

describe('local AI widget exchange', () => {
  it('includes the task and only the editable definition when revising', () => {
    const current = { ...widget, bindings: { f0: { dataSourceId: 'private-device' } } };
    const prompt = localPrompt('加大转速字号', current, false, [], false);
    expect(prompt).toContain('加大转速字号');
    expect(prompt).toContain(JSON.stringify(widget));
    expect(prompt).not.toContain('private-device');
  });

  it('includes selected metadata, size and a valid example without copying empty source', () => {
    const prompt = localPrompt('', widget, true, [field], true);
    expect(prompt).toContain(JSON.stringify([field]));
    expect(prompt).toContain('"width":320');
    expect(prompt).toContain('另附参考图');
    expect(prompt).not.toContain('p.f0');
    const example = prompt.split('\n').find((line) => line.startsWith('{"name"'));
    expect(parseLocalWidget(example ?? '', []).name).toBe('温度卡');
  });

  it('accepts plain JSON and fenced replies, ignoring model-supplied bindings', () => {
    const json = JSON.stringify({ ...widget, bindings: { f0: { dataSourceId: 'wrong' } } });
    expect(parseLocalWidget(json, [field])).toEqual(widget);
    expect(parseLocalWidget('```json\n' + json + '\n```', [field])).toEqual(widget);
  });

  it('rejects malformed output and missing or incompatible selected fields', () => {
    expect(() => parseLocalWidget('partial', [])).toThrow(/JSON/);
    expect(() => parseLocalWidget(JSON.stringify({ ...widget, width: 0 }), [])).toThrow(/width/);
    for (const fields of [
      [],
      [{ ...widget.fields[0], bind: false }],
      [{ ...widget.fields[0], kind: 'string', value: '900' }],
    ]) {
      expect(() => parseLocalWidget(JSON.stringify({ ...widget, fields }), [field])).toThrow(
        /转速/,
      );
    }
  });
});
