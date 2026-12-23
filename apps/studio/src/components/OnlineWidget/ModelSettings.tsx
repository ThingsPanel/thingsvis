import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Cpu, LoaderCircle, Settings2, X } from 'lucide-react';
import { apiClient } from '@/lib/api/client';

type Profile = {
  system: { model: string; provider: string; configured: boolean };
  personal: string | null;
  defaultModel: string;
};
const path = '/online-widgets/settings';

// Never send credentials to an arbitrary API URL supplied in the embed query string.
function trustedHost() {
  const target = new URL(apiClient.getRequestUrl(path), window.location.origin);
  const local = (url: URL) => ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  return (
    target.origin === window.location.origin || (local(target) && local(new URL(location.href)))
  );
}

export function ModelSettings({ cloud, busy }: { cloud: boolean; busy: boolean }) {
  const [info, setInfo] = useState<Profile>();
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!cloud) return;
    const controller = new AbortController();
    setFailed(false);
    apiClient.get<Profile>(path, { signal: controller.signal, cache: 'no-store' }).then((r) => {
      if (controller.signal.aborted) return;
      if (r.data?.system) setInfo(r.data);
      else setFailed(true);
    });
    return () => controller.abort();
  }, [cloud, reload]);
  const label = !cloud
    ? '登录后使用在线模型'
    : failed
      ? '配置读取失败'
      : !info
        ? '读取模型…'
        : (info.personal ?? (info.system.configured ? info.system.model : '未配置模型'));
  return (
    <>
      <button
        type="button"
        className="ow-model-entry"
        aria-label="模型设置"
        title={label + ' · 模型设置'}
        disabled={busy || (cloud && !info && !failed)}
        onClick={() => {
          if (failed) setReload((x) => x + 1);
          else if (!cloud || info) setOpen(true);
        }}
      >
        <Cpu />
        <span>
          {info?.personal ? '个人 · ' : ''}
          {label}
        </span>
        <Settings2 />
        {failed ? '重试' : '模型设置'}
      </button>
      {open && (
        <SettingsPanel
          info={info}
          cloud={cloud}
          close={() => setOpen(false)}
          saved={(next) => {
            setInfo(next);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

function SettingsPanel({
  info,
  cloud,
  close,
  saved,
}: {
  info?: Profile;
  cloud: boolean;
  close: () => void;
  saved: (next: Profile) => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [personal, select] = useState(!!info?.personal);
  const [model, setModel] = useState(info?.personal ?? info?.defaultModel ?? 'deepseek-flash');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const active = useRef<AbortController>();
  useEffect(() => {
    const el = modal.current;
    el?.showModal();
    return () => {
      active.current?.abort();
      el?.close();
    };
  }, []);
  const reset = () => {
    setConnected(false);
    setError('');
  };
  const canSend = personal
    ? trustedHost() && !!model.trim() && !!(key.trim() || info?.personal)
    : !!info?.system.configured;
  const changed = personal ? model.trim() !== info?.personal || !!key.trim() : !!info?.personal;
  async function submit(save: boolean) {
    if (busy) return;
    if (personal && !trustedHost()) {
      setError('请从 ThingsVis 站内配置个人密钥');
      return;
    }
    if (personal && /^sk-/i.test(model.trim())) {
      setError('请将密钥填写在 API Key 输入框');
      return;
    }
    if (save && !personal && !window.confirm('恢复系统默认后，将删除当前账号的个人密钥。继续吗？'))
      return;
    const data = personal
      ? { mode: 'personal', model: model.trim(), key: key.trim() || undefined }
      : { mode: 'system' };
    const controller = new AbortController();
    active.current = controller;
    const params = { signal: controller.signal, redirect: 'error' as const };
    setBusy(save ? 'save' : 'test');
    reset();
    try {
      if (save) {
        const res = await apiClient.put<Profile>(path, data, params);
        if (!res.data?.system) throw Error(res.error || '配置保存失败');
        saved(res.data);
      } else {
        const res = await apiClient.post<{ connected: boolean }>(path, data, params);
        if (!res.data?.connected) throw Error(res.error || '连接失败');
        setConnected(true);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败');
    } finally {
      setBusy('');
    }
  }
  return (
    <dialog
      className="ow-settings ow-surface"
      ref={modal}
      aria-label="模型设置"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        if (busy !== 'save') close();
      }}
    >
      <header>
        <h3>
          <Settings2 />
          模型设置
        </h3>
        <button aria-label="关闭设置" onClick={close} disabled={busy === 'save'}>
          <X />
        </button>
      </header>
      {!cloud ? (
        <p>请先登录，再使用系统模型或配置个人 DeepSeek 密钥。</p>
      ) : !info ? (
        <p>正在读取配置…</p>
      ) : (
        <>
          <fieldset disabled={!!busy}>
            <div className="ow-modes">
              {[false, true].map((own) => (
                <button
                  key={String(own)}
                  aria-pressed={personal === own}
                  onClick={() => {
                    select(own);
                    reset();
                  }}
                >
                  {own ? '个人配置' : '系统默认'}
                </button>
              ))}
            </div>
            {personal ? (
              <>
                <label>
                  模型名称
                  <input
                    value={model}
                    maxLength={96}
                    onChange={(e) => {
                      setModel(e.target.value);
                      reset();
                    }}
                    placeholder={info.defaultModel}
                    spellCheck={false}
                  />
                </label>
                <label>
                  DeepSeek API Key
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={key}
                    onChange={(e) => {
                      setKey(e.target.value);
                      reset();
                    }}
                    disabled={!trustedHost()}
                    placeholder={info.personal ? '已加密保存，留空沿用' : '输入个人密钥'}
                    maxLength={512}
                  />
                </label>
                <p>
                  {trustedHost()
                    ? '仅当前账号使用，费用由个人 DeepSeek 账号承担。密钥由服务端加密保存。'
                    : '请从 ThingsVis 站内配置个人密钥。'}
                </p>
              </>
            ) : (
              <>
                <dl>
                  <dt>服务商</dt>
                  <dd>{info.system.provider}</dd>
                  <dt>模型名称</dt>
                  <dd>{info.system.model || '未配置'}</dd>
                  <dt>API Key</dt>
                  <dd>{info.system.configured ? '已配置 · 由服务器管理' : '未配置'}</dd>
                </dl>
                <p>
                  {info.system.configured
                    ? '组件和看板共用此模型，由服务端统一配置。'
                    : '请使用个人配置，或由管理员在服务端设置 DEEPSEEK_API_KEY。'}
                </p>
              </>
            )}
          </fieldset>
          <div aria-live="polite" className="ow-result">
            {error ? (
              <span role="alert">{error}</span>
            ) : connected ? (
              <span>
                <CheckCircle2 />
                连接成功，模型已返回有效响应
              </span>
            ) : busy ? (
              <span>
                <LoaderCircle className="animate-spin" />
                {busy === 'save' && !personal ? '正在恢复默认配置…' : '正在验证模型…'}
              </span>
            ) : null}
          </div>
          <footer>
            <button disabled={!canSend || !!busy} onClick={() => submit(false)}>
              测试连接
            </button>
            {personal || info.personal ? (
              <button
                className="ow-primary"
                disabled={!!busy || !changed || (personal && !canSend)}
                onClick={() => submit(true)}
              >
                {personal ? '验证并保存' : '恢复系统默认'}
              </button>
            ) : (
              <button className="ow-primary" onClick={close}>
                完成
              </button>
            )}
          </footer>
        </>
      )}
    </dialog>
  );
}
