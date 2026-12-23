import React, { useEffect, useRef, useState } from 'react';
import { Check, ClipboardPaste, Copy, X } from 'lucide-react';

// Embedded editors may be denied clipboard-write by the parent page.
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const previous = document.activeElement;
    const area = document.createElement('textarea');
    area.readOnly = true;
    area.value = text;
    area.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.append(area);
    try {
      area.select();
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      area.remove();
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    }
  }
}

type Props = {
  busy: boolean;
  hasImage: boolean;
  build: () => string;
  apply: (result: string) => Promise<boolean>;
};

export function LocalActions({ busy, hasImage, build, apply }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [manual, setManual] = useState('');
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 3000);
    return () => clearTimeout(id);
  }, [copied]);
  function open(text = '') {
    setError('');
    setManual(text);
    dialog.current?.showModal();
    input.current?.focus();
    if (text) requestAnimationFrame(() => input.current?.select());
  }
  async function copy() {
    const text = build();
    if (await copyText(text)) setCopied(true);
    else open(text);
  }
  async function preview() {
    setError('');
    try {
      if (await apply(result)) {
        setResult('');
        setCopied(false);
        dialog.current?.close();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '无法预览，请检查组件代码。');
    }
  }
  return (
    <>
      <div className="ow-local">
        <span>本地 AI</span>
        <button
          type="button"
          onClick={copy}
          disabled={busy}
          title="复制需求、组件定义和所选字段，交给本地 AI 生成"
        >
          {copied ? <Check /> : <Copy />}
          <span aria-live="polite">{copied ? '已复制' : '复制提示词'}</span>
        </button>
        <button type="button" onClick={() => open()} disabled={busy}>
          <ClipboardPaste />
          粘贴结果
        </button>
      </div>
      {hasImage && <small className="ow-local-note">参考图请单独发给本地 AI。</small>}
      <dialog
        ref={dialog}
        className="ow-surface ow-settings ow-import"
        aria-label={manual ? '手动复制提示词' : '粘贴本地 AI 结果'}
        onKeyDown={(e) => {
          e.stopPropagation();
          if ((e.ctrlKey || e.metaKey) && e.key === 's') e.preventDefault();
        }}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <header>
          <h3>{manual ? '手动复制提示词' : '粘贴本地 AI 结果'}</h3>
          <button aria-label="关闭" disabled={busy} onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </header>
        <p>
          {manual
            ? '浏览器限制了自动复制。请全选下方提示词并复制给本地 AI。'
            : '粘贴 AI 返回的完整组件 JSON。预览通过后应用到草稿，可撤销。'}
        </p>
        <textarea
          ref={input}
          aria-label={manual ? '组件提示词' : '组件 JSON'}
          spellCheck={false}
          placeholder='{"name":"温度卡","width":480,"height":300,"fields":[…],"source":"…"}'
          value={manual || result}
          readOnly={!!manual || busy}
          onChange={(e) => {
            setResult(e.target.value);
            setError('');
          }}
        />
        {error && <p role="alert">{error}</p>}
        <footer>
          <button disabled={busy} onClick={() => dialog.current?.close()}>
            {manual ? '完成' : '取消'}
          </button>
          {!manual && (
            <button className="ow-primary" disabled={busy || !result.trim()} onClick={preview}>
              {busy ? '正在校验…' : '应用并预览'}
            </button>
          )}
        </footer>
      </dialog>
    </>
  );
}
