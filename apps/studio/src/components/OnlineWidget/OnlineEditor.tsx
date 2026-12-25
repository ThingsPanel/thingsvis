import React, { useEffect, useRef, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import {
  ArrowLeft,
  Check,
  CodeXml,
  FileCode2,
  History,
  LoaderCircle,
  Play,
  Redo2,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import { OnlineWidgetSchema, type OnlineWidget, type OnlineWidgetRecord } from '@thingsvis/schema';
import { apiClient } from '@/lib/api/client';
import { Inspector, type Draft } from './Inspector';
import { Preview, previewDocument } from './Preview';
import { listWidgets, saveWidget } from './libraryStore';
import { Examples, empty, examples } from './Examples';
import { ModelSettings } from './ModelSettings';
import { WidgetIconPicker } from './WidgetIcon';
import { Composer, type RequestContext } from './Composer';
import { describeFields, registerDevices } from './context';
import { localPrompt, parseLocalWidget } from './localAI';
import './editor.css';

type Props = {
  seed?: Draft;
  initial: OnlineWidgetRecord | null;
  cloud: boolean;
  onSave: (r: OnlineWidgetRecord) => void;
  onClose: () => void;
};
const ts = [javascript({ typescript: true })],
  schema = [json()];
const toDraft = (r: OnlineWidgetRecord): Draft => ({
  definition: r.definition,
  bindings: r.bindings,
});
const message = (e: unknown) => (e instanceof Error ? e.message : '操作失败');
const clean = (draft: Draft): Draft => ({
  ...draft,
  bindings: Object.fromEntries(
    Object.entries(draft.bindings).filter(([k]) =>
      draft.definition.fields.some((f) => f.key === k && f.bind),
    ),
  ),
});

export default function OnlineEditor({ initial, seed, cloud, onSave, onClose }: Props) {
  const [id] = useState(() => initial?.widgetId ?? crypto.randomUUID());
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState<Draft>(() =>
    initial ? toDraft(initial) : (seed ?? { definition: empty, bindings: {} }),
  );
  const { definition: d } = draft;
  const [past, setPast] = useState<Draft[]>([]);
  const [future, setFuture] = useState<Draft[]>([]);
  const [sourceMode, setSourceMode] = useState(false);
  const [fieldText, setFieldText] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<{ user: string; answer: string }[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [versions, setVersions] = useState<OnlineWidgetRecord[] | null>(null);
  const chat = useRef<HTMLDivElement>(null);
  const changed =
    fieldText !== null ||
    JSON.stringify(draft) !==
      JSON.stringify(saved ? toDraft(saved) : { definition: empty, bindings: {} });
  const pristine = !saved && !seed && d.source === empty.source && !d.fields.length;
  const isExample = !saved && !seed && examples.some((ex) => ex.source === d.source);
  const locked = !!busy || fieldText !== null;
  const cancel = useRef<AbortController>();
  useEffect(() => () => cancel.current?.abort(), []);
  useEffect(() => {
    if (chat.current) chat.current.scrollTop = chat.current.scrollHeight;
  }, [messages, busy, sourceMode]);
  const change = (next: Draft) => {
    setPast((p) => [...p.slice(-39), draft]);
    setDraft(clean(next));
    setFuture([]);
    setError('');
    setFieldText(null);
  };
  function travel(undo: boolean) {
    const stack = undo ? past : future;
    const next = stack[stack.length - 1];
    if (!next) return;
    (undo ? setFuture : setPast)((v) => [...v, draft]);
    (undo ? setPast : setFuture)(stack.slice(0, -1));
    setDraft(next);
    setError('');
  }
  function close() {
    if (busy === 'save') return;
    if ((changed || busy) && !window.confirm('退出并放弃未保存的修改？')) return;
    cancel.current?.abort();
    onClose();
  }
  const describe = (fields: RequestContext['fields']) =>
    describeFields(fields, pristine ? [] : d.fields.map((f) => f.key));
  async function generate({ prompt: text, fields, image }: RequestContext, pasted?: string) {
    if (locked) return false;
    const local = pasted !== undefined;
    if (!local && !cloud) {
      setError('在线生成需要登录。也可以复制提示词，使用本地 AI。');
      return false;
    }
    setBusy(local ? 'import' : 'ai');
    setError('');
    cancel.current = new AbortController();
    try {
      const descriptions = describe(fields);
      const bindings = { ...draft.bindings };
      descriptions.forEach(({ key }, i) => {
        const field = fields[i];
        if (field) bindings[key] = field.binding;
      });
      let next: OnlineWidget;
      if (local) {
        next = parseLocalWidget(pasted, descriptions);
      } else {
        const res = await apiClient.post<OnlineWidget>(
          '/online-widgets/generate',
          { prompt: text, fields: descriptions, image, ...(!pristine ? { current: d } : {}) },
          { signal: cancel.current.signal },
        );
        if (!res.data) throw Error(res.error || '生成失败');
        next = OnlineWidgetSchema.parse(res.data);
      }
      next.icon = d.icon;
      if (pristine) {
        if (d.name.trim() && d.name !== empty.name) next.name = d.name.trim();
        if (d.width !== empty.width) next.width = d.width;
        if (d.height !== empty.height) next.height = d.height;
      }
      const lost = Object.keys(draft.bindings).filter(
        (k) => !next.fields.some((f) => f.bind && f.key === k),
      );
      if (lost.length && !window.confirm('本次修改会移除绑定 ' + lost.join('、') + '，是否继续？'))
        return false;
      await previewDocument(next, '运行');
      if (cancel.current.signal.aborted) return false;
      registerDevices(fields);
      change({ definition: next, bindings });
      setMessages((prev) => [
        ...prev,
        {
          user: local ? text || '导入本地 AI 结果' : text,
          answer:
            (local ? '已导入「' : '已更新「') +
            next.name +
            '」，可绑定 ' +
            next.fields.filter((f) => f.bind).length +
            ' 个字段。',
        },
      ]);
      return true;
    } catch (e) {
      if (local) throw e;
      setError(cancel.current.signal.aborted ? '生成已取消' : message(e));
      return false;
    } finally {
      setBusy('');
    }
  }
  async function save() {
    if (locked || pristine) return;
    const parsed = OnlineWidgetSchema.safeParse(d);
    if (!parsed.success) {
      setError('请检查名称、宽高（48–4096）及属性定义');
      return;
    }
    if (Object.values(draft.bindings).some((b) => !b.fieldPath)) {
      setError('请选择完整的数据字段或清除绑定');
      return;
    }
    setBusy('save');
    setError('');
    try {
      await previewDocument(parsed.data, '运行');
      const item = await saveWidget(cloud, {
        ...draft,
        definition: parsed.data,
        widgetId: id,
        baseVersion: saved?.version ?? 0,
      });
      if (!('source' in item.definition)) throw Error('无效的组件版本');
      const record = { ...item, definition: item.definition };
      setSaved(record);
      setDraft(toDraft(record));
      onSave(record);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy('');
    }
  }
  async function history() {
    if (versions) {
      setVersions(null);
      return;
    }
    try {
      setVersions(
        (await listWidgets(cloud, id)).filter(
          (r): r is OnlineWidgetRecord => 'source' in r.definition,
        ),
      );
    } catch (e) {
      setError(message(e));
    }
  }
  function applyFields() {
    try {
      const definition = OnlineWidgetSchema.parse({ ...d, fields: JSON.parse(fieldText || '') });
      change({ definition, bindings: draft.bindings });
    } catch {
      setError('属性定义无效。请检查 JSON、唯一键名、字段类型和默认值。');
    }
  }
  return (
    <div
      className="ow"
      role="dialog"
      aria-modal="true"
      aria-label="组件编辑器"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          if (versions) setVersions(null);
          else if (!busy) close();
        }
        if ((e.ctrlKey || e.metaKey) && e.key === 's') {
          e.preventDefault();
          void save();
        }
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="ow-top">
        <div className="ow-surface ow-bar">
          <button title="返回画布" aria-label="返回画布" className="ow-primary" onClick={close}>
            <ArrowLeft />
          </button>
          <b>组件编辑器</b>
          <em />
          <WidgetIconPicker
            name={d.name}
            icon={d.icon}
            disabled={locked}
            onChange={(icon) => change({ ...draft, definition: { ...d, icon } })}
          />
          <input
            aria-label="组件名称"
            value={d.name}
            maxLength={64}
            disabled={locked}
            onChange={(e) => change({ ...draft, definition: { ...d, name: e.target.value } })}
          />
        </div>
        <div className="ow-surface ow-bar">
          <button title="撤销" disabled={locked || !past.length} onClick={() => travel(true)}>
            <Undo2 />
          </button>
          <button title="重做" disabled={locked || !future.length} onClick={() => travel(false)}>
            <Redo2 />
          </button>
          <em />
          <button
            className="ow-action"
            disabled={locked || pristine}
            onClick={() => setTick((t) => t + 1)}
          >
            <Play fill="currentColor" />
            运行
          </button>
        </div>
        <div className="ow-surface ow-bar">
          <span className="ow-status">
            {isExample ? (
              '示例 · 未保存'
            ) : pristine ? (
              '新建组件'
            ) : saved && !changed ? (
              <>
                <Check />
                已保存 v{saved.version}
              </>
            ) : cloud ? (
              '未保存'
            ) : (
              '本地组件'
            )}
          </span>
          <button disabled={!saved || locked} onClick={history}>
            <History />
            版本记录
          </button>
          <button
            className="ow-primary"
            disabled={pristine || locked || (!!saved && !changed)}
            onClick={save}
          >
            {busy === 'save' ? '正在保存…' : '保存到组件库'}
          </button>
          {versions && (
            <div className="ow-history ow-surface">
              <h3>
                版本记录
                <button onClick={() => setVersions(null)}>
                  <X />
                </button>
              </h3>
              {versions.map((r) => (
                <div key={r.version}>
                  <span>
                    v{r.version} · {r.definition.name}
                    <small>{new Date(r.createdAt).toLocaleString()}</small>
                  </span>
                  <button
                    className="ow-action"
                    onClick={() => {
                      change(toDraft(r));
                      setVersions(null);
                    }}
                  >
                    载入
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="ow-body">
        <aside className="ow-surface ow-left">
          <nav>
            <button
              aria-pressed={!sourceMode}
              onClick={() => setSourceMode(false)}
              disabled={fieldText !== null}
            >
              <Sparkles />
              AI 助手
            </button>
            <button aria-pressed={sourceMode} onClick={() => setSourceMode(true)}>
              <CodeXml />
              源码
            </button>
          </nav>
          {!sourceMode && <ModelSettings cloud={cloud} busy={!!busy} />}
          {sourceMode ? (
            <>
              <div className="ow-files">
                <button aria-pressed={fieldText === null} disabled={fieldText !== null}>
                  index.ts
                </button>
                {fieldText === null ? (
                  <button
                    disabled={locked}
                    onClick={() => setFieldText(JSON.stringify(d.fields, null, 2))}
                  >
                    属性定义
                  </button>
                ) : (
                  <>
                    <button className="ow-action" onClick={applyFields}>
                      应用属性
                    </button>
                    <button
                      onClick={() => {
                        setError('');
                        setFieldText(null);
                      }}
                    >
                      取消
                    </button>
                  </>
                )}
              </div>
              <div className="ow-source">
                <CodeMirror
                  key={String(fieldText === null)}
                  height="100%"
                  readOnly={!!busy}
                  extensions={fieldText === null ? ts : schema}
                  value={fieldText ?? d.source}
                  onChange={(text) =>
                    fieldText !== null
                      ? setFieldText(text)
                      : change({ ...draft, definition: { ...d, source: text } })
                  }
                  basicSetup={{ foldGutter: false, lineNumbers: true }}
                />
              </div>
            </>
          ) : (
            <>
              <div className={'ow-conversation' + (pristine ? ' ow-new' : '')}>
                <div className="ow-scroll ow-chat" ref={chat}>
                  {pristine && !busy && (
                    <>
                      <h3>试试这些需求</h3>
                      <div className="ow-prompts">
                        {[
                          '做一张电机状态卡，显示转速和电流，离线时显示灰色',
                          '生成温湿度仪表，温度超过 35 °C 时标红',
                          '设计一个深色储能电池，按剩余电量动态填充',
                        ].map((t) => (
                          <button type="button" key={t} onClick={() => setPrompt(t)}>
                            {t}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  {!pristine && !messages.length && (
                    <>
                      <h3>
                        <Sparkles />
                        {isExample ? '编辑示例' : '修改组件'}
                      </h3>
                      <p>
                        {isExample
                          ? '当前使用模拟数据。可以调整样式，或在右侧绑定设备字段。'
                          : '描述要修改的部分，或直接编辑源码。'}
                      </p>
                    </>
                  )}
                  {messages.map(({ user, answer }, i) => (
                    <React.Fragment key={i}>
                      <div className="ow-prompt">{user}</div>
                      <div className="ow-answer">
                        <Sparkles />
                        {answer}
                      </div>
                    </React.Fragment>
                  ))}
                  {busy === 'ai' ? (
                    <div className="ow-answer">
                      <LoaderCircle className="animate-spin" />
                      正在生成组件…
                    </div>
                  ) : (
                    !pristine && (
                      <button className="ow-file" onClick={() => setSourceMode(true)}>
                        <FileCode2 />
                        index.ts
                        <CodeXml />
                      </button>
                    )
                  )}
                </div>
                <Composer
                  prompt={prompt}
                  setPrompt={setPrompt}
                  busy={!!busy}
                  report={setError}
                  send={generate}
                  makePrompt={({ prompt, fields, image }) =>
                    localPrompt(prompt, d, pristine, describe(fields), !!image)
                  }
                  stop={() => cancel.current?.abort()}
                  placeholder={
                    pristine
                      ? '描述你需要的组件，或添加参考图、选择物模型字段…'
                      : '描述你想修改的内容…'
                  }
                />
              </div>
            </>
          )}
        </aside>
        {pristine && !sourceMode ? (
          <Examples
            busy={locked}
            code={() => setSourceMode(true)}
            choose={(definition) => {
              change({ definition: { ...definition, icon: d.icon }, bindings: {} });
            }}
          />
        ) : (
          <Preview {...draft} tick={tick} />
        )}
        <fieldset disabled={locked} className="ow-fields">
          <Inspector draft={draft} change={change} />
        </fieldset>
      </div>
      {error && (
        <div className="ow-alert" role="alert">
          {error}
          <button aria-label="关闭提示" onClick={() => setError('')}>
            <X />
          </button>
        </div>
      )}
    </div>
  );
}
