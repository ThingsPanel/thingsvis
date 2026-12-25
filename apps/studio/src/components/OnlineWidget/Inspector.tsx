import React, { useState } from 'react';
import { ChevronDown, Database, Link2, SlidersHorizontal } from 'lucide-react';
import type { OnlineWidget, OnlineWidgetSave } from '@thingsvis/schema';
import { store } from '@/lib/store';
import FieldPicker, { type FieldPickerValue } from '../RightPanel/FieldPicker';
import { WidgetIconPicker } from './WidgetIcon';
export type Draft = Pick<OnlineWidgetSave, 'definition' | 'bindings'>;

export function Inspector({ draft, change }: { draft: Draft; change: (d: Draft) => void }) {
  const { definition: d, bindings } = draft;
  const [open, setOpen] = useState('');
  const edit = (patch: Partial<OnlineWidget>) =>
    change({ ...draft, definition: { ...d, ...patch } });
  const fields = d.fields.map((f, i) => {
    const set = (value: typeof f.value) =>
      edit({ fields: d.fields.map((field, j) => (j === i ? { ...field, value } : field)) });
    const control =
      f.kind === 'boolean' ? (
        <button
          type="button"
          aria-label={f.label}
          role="switch"
          aria-checked={!!f.value}
          className="ow-toggle"
          onClick={() => set(!f.value)}
        >
          <i />
        </button>
      ) : f.kind === 'color' ? (
        <label className="ow-color">
          <input type="color" value={String(f.value)} onChange={(e) => set(e.target.value)} />
          {String(f.value).toUpperCase()}
        </label>
      ) : (
        <input
          aria-label={f.label}
          type={f.kind === 'number' ? 'number' : 'text'}
          step={f.kind === 'number' ? 'any' : undefined}
          value={String(f.value)}
          onChange={(e) => set(f.kind === 'number' ? Number(e.target.value) : e.target.value)}
        />
      );
    if (!f.bind)
      return (
        <div key={f.key} className="ow-row">
          <span>{f.label}</span>
          {control}
        </div>
      );
    const sel = bindings[f.key];
    function bind(next: FieldPickerValue | null) {
      const updated = { ...bindings };
      if (next) updated[f.key] = next;
      else delete updated[f.key];
      change({ ...draft, bindings: updated });
    }
    return (
      <div key={f.key} className="ow-field">
        <div className="ow-row">
          <span>{f.label}</span>
          <button
            className="ow-binding"
            title={sel?.dataSourceId || '选择数据源字段'}
            onClick={() => setOpen(open === f.key ? '' : f.key)}
          >
            <Database />
            <span>{sel?.fieldPath || '选择字段'}</span>
            <ChevronDown />
          </button>
        </div>
        {open === f.key && (
          <div className="ow-picker">
            <FieldPicker
              kernelStore={store}
              targetKind={f.kind}
              value={sel ?? null}
              onChange={bind}
            />
            {sel && (
              <button className="ow-action" onClick={() => bind(null)}>
                清除绑定
              </button>
            )}
          </div>
        )}
      </div>
    );
  });
  return (
    <aside className="ow-surface ow-inspector">
      <h2>
        <SlidersHorizontal />
        属性
      </h2>
      <div className="ow-scroll">
        <section>
          <h3>基础设置</h3>
          <div className="ow-sizes">
            {(['width', 'height'] as const).map((k) => (
              <label key={k}>
                {k === 'width' ? '宽度' : '高度'}
                <input
                  type="number"
                  min="48"
                  max="4096"
                  value={d[k]}
                  onChange={(e) => edit({ [k]: Number(e.target.value) })}
                />
              </label>
            ))}
          </div>
          <div className="ow-row">
            <span>组件图标</span>
            <WidgetIconPicker
              name={d.name}
              icon={d.icon}
              showLabel
              onChange={(icon) => edit({ icon })}
            />
          </div>
          {fields.filter((_, i) => !d.fields[i]?.bind)}
        </section>
        {!d.fields.length && (
          <section>
            <h3>
              <Link2 />
              数据绑定
            </h3>
            <p className="ow-no-fields">生成组件或选择示例后，可在这里绑定数据源。</p>
          </section>
        )}
        {d.fields.some((f) => f.bind) && (
          <>
            <section>
              <h3>
                <Link2 />
                数据绑定
              </h3>
              {fields.filter((_, i) => d.fields[i]?.bind)}
            </section>
            <section>
              <details>
                <summary>未绑定时的默认值</summary>
                {d.fields.map(
                  (f, i) =>
                    f.bind && (
                      <div className="ow-row" key={f.key}>
                        <span>{f.label}</span>
                        {f.kind === 'boolean' ? (
                          <input
                            type="checkbox"
                            checked={!!f.value}
                            onChange={(e) =>
                              edit({
                                fields: d.fields.map((v, j) =>
                                  i === j ? { ...v, value: e.target.checked } : v,
                                ),
                              })
                            }
                          />
                        ) : (
                          <input
                            type={f.kind === 'number' ? 'number' : 'text'}
                            value={String(f.value)}
                            onChange={(e) =>
                              edit({
                                fields: d.fields.map((v, j) =>
                                  i === j
                                    ? {
                                        ...v,
                                        value:
                                          f.kind === 'number'
                                            ? Number(e.target.value)
                                            : e.target.value,
                                      }
                                    : v,
                                ),
                              })
                            }
                          />
                        )}
                      </div>
                    ),
                )}
              </details>
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
