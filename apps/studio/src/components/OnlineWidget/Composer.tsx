import React, { useState, useRef } from 'react';
import { ArrowUp, Database, ImagePlus, X, Check } from 'lucide-react';
import { availableFields, type InputField } from './context';
import { LocalActions } from './LocalActions';

async function resize(file: File) {
  if (
    !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    throw Error('请使用 10 MB 以内的 PNG、JPEG 或 WebP 图片');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('图片处理失败');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const q of [0.9, 0.75, 0.55]) {
      const image = canvas.toDataURL('image/jpeg', q);
      if (image.length <= 900000) return image;
    }
    throw Error('请裁剪图片后重试');
  } finally {
    bitmap.close();
  }
}

export type RequestContext = { prompt: string; fields: InputField[]; image?: string };
type Props = {
  prompt: string;
  setPrompt: (s: string) => void;
  board?: boolean;
  busy: boolean;
  placeholder: string;
  stop: () => void;
  report: (message: string) => void;
  send: (request: RequestContext, pasted?: string) => Promise<boolean>;
  makePrompt?: (request: RequestContext) => string;
};
const fieldId = (f: InputField) => JSON.stringify(f.binding);

export function Composer({
  board,
  busy,
  placeholder,
  stop,
  send,
  makePrompt,
  report,
  prompt,
  setPrompt,
}: Props) {
  const [image, setImage] = useState('');
  const [loading, setLoading] = useState(false);
  const [fields, setFields] = useState<InputField[]>([]);
  const [options, setOptions] = useState<InputField[] | null>(null);
  const [search, setSearch] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const ready = !!(prompt.trim() || image || fields.length) && !loading && !busy;
  function request() {
    const text =
      prompt.trim() ||
      (board
        ? '根据所选字段生成监控看板'
        : image
          ? '参考图片的布局和样式生成组件'
          : fields.length
            ? '根据所选物模型字段生成监控组件'
            : '');
    return { prompt: text, fields, ...(image ? { image } : {}) };
  }
  async function submit(pasted?: string) {
    if (busy || loading || (!ready && pasted === undefined)) return false;
    setOptions(null);
    if (await send(request(), pasted)) {
      setPrompt('');
      setImage('');
      setFields([]);
      return true;
    }
    return false;
  }
  const filtered = options?.filter((f) =>
    (f.group + ' ' + f.label + ' ' + f.binding.fieldPath)
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  return (
    <div className="ow-compose">
      {options && (
        <div className="ow-choices ow-surface">
          <h3>
            选择字段
            <button aria-label="完成选择" onClick={() => setOptions(null)}>
              <Check />
            </button>
          </h3>
          <input
            placeholder="搜索设备或字段"
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="ow-scroll">
            {!filtered?.length && (
              <p>{options.length ? '没有匹配的字段' : '暂无字段，请先接入物模型或数据源。'}</p>
            )}
            {filtered?.slice(0, 150).map((f) => {
              const checked = fields.some((x) => fieldId(f) === fieldId(x));
              return (
                <label key={fieldId(f)}>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!checked && fields.length >= 12}
                    onChange={() =>
                      setFields(
                        checked ? fields.filter((x) => fieldId(f) !== fieldId(x)) : [...fields, f],
                      )
                    }
                  />
                  <span>
                    {f.label} {f.unit}
                    <small>
                      {f.group} · {f.binding.fieldPath}
                    </small>
                  </span>
                </label>
              );
            })}
          </div>
          <small>最多 12 项，仅发送字段名、类型和单位</small>
        </div>
      )}
      {image && (
        <button
          className="ow-thumb"
          disabled={busy}
          title="移除参考图"
          onClick={() => setImage('')}
        >
          <img src={image} alt="参考图" />
          <X />
        </button>
      )}
      <textarea
        aria-label={board ? '看板需求' : '组件需求'}
        placeholder={placeholder}
        value={prompt}
        maxLength={4000}
        disabled={busy}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void submit();
          }
        }}
      />
      <div className="ow-tools">
        {!board && (
          <>
            <input
              ref={input}
              type="file"
              hidden
              accept="image/png,image/jpeg,image/webp"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                setLoading(true);
                try {
                  setImage(await resize(file));
                  report('');
                } catch (err) {
                  report(err instanceof Error ? err.message : '图片加载失败');
                } finally {
                  setLoading(false);
                }
              }}
            />
            <button
              disabled={busy || loading}
              title="发送时将参考图一并提交给模型"
              onClick={() => input.current?.click()}
            >
              <ImagePlus />
              {loading ? '处理中' : '参考图'}
            </button>
          </>
        )}
        <button
          disabled={busy}
          aria-pressed={!!options || !!fields.length}
          onClick={() => {
            setSearch('');
            setOptions(options ? null : availableFields());
          }}
        >
          <Database />
          {fields.length ? '字段 ' + fields.length : '物模型'}
        </button>
        {busy ? (
          <button title="停止生成" onClick={stop}>
            <X />
          </button>
        ) : (
          <button
            aria-label="发送需求"
            title="发送给在线模型（Enter）"
            className="ow-primary"
            disabled={!ready}
            onClick={() => void submit()}
          >
            <ArrowUp />
          </button>
        )}
      </div>
      {makePrompt && (
        <LocalActions
          busy={busy || loading}
          hasImage={!!image}
          build={() => makePrompt(request())}
          apply={submit}
        />
      )}
    </div>
  );
}
