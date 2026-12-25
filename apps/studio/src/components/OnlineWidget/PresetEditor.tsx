import React, { useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { json } from '@codemirror/lang-json';
import { Layers, X } from 'lucide-react';
import type { LibraryRecord, NodeSchemaType } from '@thingsvis/schema';
import {
  makeFieldBindingExpression,
  parseFieldBindingExpression,
} from '../RightPanel/bindingStorage';
import { availableFields, registerDevices } from './context';
import { saveWidget } from './libraryStore';
import { preset } from './reuse';
import { WidgetIconPicker } from './WidgetIcon';
import './editor.css';

const extensions = [json()];
export type PresetDraft = {
  name: string;
  icon?: string;
  nodes: NodeSchemaType[];
  item?: LibraryRecord;
};
export default function PresetEditor({
  draft,
  cloud,
  onClose,
  onSave,
}: {
  draft: PresetDraft;
  cloud: boolean;
  onClose: () => void;
  onSave: (r: LibraryRecord) => void;
}) {
  const [name, setName] = useState(draft.name);
  const [icon, setIcon] = useState(draft.icon);
  const [index, select] = useState(0);
  const [fields] = useState(availableFields);
  const [props, setProps] = useState(() =>
    draft.nodes.map((n) => JSON.stringify(n.props ?? {}, null, 2)),
  );
  const [remap, setRemap] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const bindings = Array.from(
    new Set(draft.nodes.flatMap((n) => n.data?.map((b) => b.expression) ?? [])),
  ).filter((b) => parseFieldBindingExpression(b));
  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      const nodes = draft.nodes.map((n, i) => ({
        ...n,
        props: JSON.parse(props[i] ?? '{}'),
        data: n.data?.flatMap((b) => {
          const choice = remap[b.expression];
          if (!choice) return [b];
          if (choice === 'clear') return [];
          const next = fields[Number(choice)];
          if (!next) throw Error('请重新选择字段');
          return [{ ...b, expression: makeFieldBindingExpression(next.binding) }];
        }),
      }));
      const definition = { ...preset(name, nodes), icon };
      const record = await saveWidget(cloud, {
        definition,
        widgetId: draft.item?.widgetId ?? crypto.randomUUID(),
        baseVersion: draft.item?.version ?? 0,
        bindings: {},
      });
      registerDevices(Object.values(remap).flatMap((k) => fields[Number(k)] ?? []));
      onSave(record);
      onClose();
    } catch (e) {
      setError(
        e instanceof SyntaxError
          ? '属性 JSON 格式有误'
          : e instanceof Error && e.name !== 'ZodError'
            ? e.message
            : '请检查名称和属性，最多保存 64 个组件，内容上限 60 万字符。',
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <div
      className="ow ow-modal"
      role="dialog"
      aria-label="保存预设"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (!saving && e.key === 'Escape') onClose();
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="ow-surface ow-dialog">
        <h3>
          <Layers />
          {draft.nodes.length > 1 ? '组合组件' : '组件副本'}
          <button title="关闭" disabled={saving} onClick={onClose}>
            <X />
          </button>
        </h3>
        <div className="ow-preset-name">
          <WidgetIconPicker name={name} icon={icon} preset disabled={saving} onChange={setIcon} />
          <input
            value={name}
            aria-label="预设名称"
            maxLength={64}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="ow-preset">
          <div className="ow-scroll">
            {draft.nodes.map((n, i) => (
              <button key={n.id} aria-pressed={index === i} onClick={() => select(i)}>
                {n.name || n.type}
              </button>
            ))}
          </div>
          <div className="ow-props-code" aria-label="组件属性">
            <CodeMirror
              key={index}
              extensions={extensions}
              height="258px"
              value={props[index]}
              basicSetup={{ foldGutter: false, lineNumbers: true }}
              onChange={(text) => setProps((prev) => prev.map((v, i) => (i === index ? text : v)))}
            />
          </div>
        </div>
        {bindings.map((b) => {
          const source = parseFieldBindingExpression(b);
          if (!source) return null;
          return (
            <label className="ow-map" key={b}>
              <span>
                {fields.find((f) => f.binding.dataSourceId === source.dataSourceId)?.group ??
                  '原数据源'}{' '}
                · {source.fieldPath}
              </span>
              <select
                aria-label="更换字段"
                value={remap[b] ?? ''}
                onChange={(e) => setRemap({ ...remap, [b]: e.target.value })}
              >
                <option value="">保留绑定</option>
                <option value="clear">清除绑定</option>
                {fields.map((f, i) => (
                  <option key={i} value={i}>
                    {f.group} · {f.label}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
        <small>保留布局和属性，省略事件与数据源配置。拖入画布后可单独编辑。</small>
        {error && <p role="alert">{error}</p>}
        <footer>
          <button onClick={onClose} disabled={saving}>
            取消
          </button>
          <button className="ow-primary" disabled={!name.trim() || saving} onClick={save}>
            保存到组件库
          </button>
        </footer>
      </div>
    </div>
  );
}
