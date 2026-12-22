import React, { useEffect, useRef, useState } from 'react';
import { Maximize, Minus, Plus, RotateCcw } from 'lucide-react';
import type { OnlineWidget } from '@thingsvis/schema';
import { inputs, ONLINE_TYPE, propKey, snapshotBindings } from './model';
import type { Draft } from './Inspector';
import { store } from '@/lib/store';
import { PropertyResolver } from '@thingsvis/ui';
import { run, documentFor, frameFor } from './runtime';

const samples = Array.from({ length: 61 }, (_, i) =>
  Math.round(1410 + i * 0.64 + Math.sin(i * 0.87) * 6 + Math.cos(i * 0.47) * 8),
);
export async function previewDocument(
  d: OnlineWidget,
  state: string,
  liveProps?: Record<string, unknown>,
) {
  const props = inputs(d, liveProps);
  if (!liveProps && 'history' in props && !props.history && 'speed' in props && state === '运行')
    props.history = samples.join(',');
  if (!liveProps && 'running' in props && state !== '运行') {
    Object.assign(props, { running: state });
    for (const key of ['speed', 'pressure', 'flow'])
      if (key in props) props[key] = state === '离线' ? null : 0;
  }
  return documentFor(await run({ source: d.source, props, width: d.width, height: d.height }));
}

export function Preview({ definition: d, bindings, tick }: Draft & { tick: number }) {
  const hasBinding = Object.values(bindings).some((b) => b.fieldPath);
  const [simulate, setSimulate] = useState(false);
  const live = hasBinding && !simulate;
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!live) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = store.subscribe((current, prev) => {
      if (
        !timer &&
        Object.values(bindings).some(
          (b) => current.dataSources[b.dataSourceId] !== prev.dataSources[b.dataSourceId],
        )
      ) {
        timer = setTimeout(() => {
          timer = undefined;
          setRefresh((v) => v + 1);
        }, 400);
      }
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [live, bindings]);
  const frame = useRef<HTMLIFrameElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [state, setState] = useState('运行');
  const [scale, setScale] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const hasPump =
    d.fields.some((f) => f.key === 'running') && d.fields.some((f) => f.key === 'speed');
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry)
        setScale(
          Math.min(
            1,
            (entry.contentRect.width - 48) / Math.max(d.width, 48),
            (entry.contentRect.height - 52) / Math.max(d.height, 48),
          ),
        );
    });
    if (area.current) observer.observe(area.current);
    return () => observer.disconnect();
  }, [d.width, d.height]);
  useEffect(() => {
    let alive = true;
    setBusy(true);
    const id = setTimeout(() => {
      const props = live
        ? PropertyResolver.resolve(
            {
              id: 'preview',
              visible: true,
              locked: false,
              schemaRef: {
                id: 'preview',
                type: ONLINE_TYPE,
                position: { x: 0, y: 0 },
                data: snapshotBindings(bindings),
                props: Object.fromEntries(d.fields.map((f) => [propKey(f.key), f.value])),
              },
            },
            store.getState().dataSources,
          )
        : undefined;
      previewDocument(d, hasPump ? state : '运行', props)
        .then((html) => {
          if (!alive || !frame.current) return;
          setError('');
          frameFor(frame.current);
          if (frame.current.srcdoc !== html) frame.current.srcdoc = html;
        })
        .catch((e) => {
          if (alive) setError(String(e.message || e));
        })
        .finally(() => {
          if (alive) setBusy(false);
        });
    }, 270);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [d, state, tick, hasPump, live, bindings, refresh]);
  const ratio = Math.max(0.01, scale * zoom);
  return (
    <main className="ow-stage">
      <div ref={area} className="ow-display">
        <div
          style={{
            width: d.width * ratio,
            height: d.height * ratio,
            position: 'relative',
            margin: 'auto',
          }}
        >
          <div
            className="ow-frame"
            style={{ width: d.width, height: d.height, transform: 'scale(' + ratio + ')' }}
          >
            <iframe sandbox="" ref={frame} title="组件预览" />
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>
      </div>
      {error ? (
        <div className="ow-warning" role="alert">
          预览失败，保留上次结果 · {error}
        </div>
      ) : (
        <div className="ow-sim">
          {hasBinding ? (
            <button aria-pressed={live} onClick={() => setSimulate((s) => !s)}>
              {live ? '已绑定 · 切到模拟' : '使用绑定数据'}
            </button>
          ) : (
            <span>{busy ? '渲染中…' : hasPump ? '模拟状态' : '模拟数据'}</span>
          )}
          {!live &&
            hasPump &&
            ['运行', '停止', '故障', '离线'].map((s) => (
              <button key={s} aria-pressed={s === state} onClick={() => setState(s)}>
                {s}
              </button>
            ))}
        </div>
      )}
      <div className="ow-zoom ow-surface">
        <button aria-label="缩小" onClick={() => setZoom(Math.max(0.3, zoom - 0.1))}>
          <Minus />
        </button>
        <button onClick={() => setZoom(1)} title="适应画布">
          {Math.round(100 * ratio)}%
        </button>
        <button aria-label="放大" onClick={() => setZoom(Math.min(2, zoom + 0.1))}>
          <Plus />
        </button>
        <button aria-label="实际大小" onClick={() => setZoom(1 / Math.max(scale, 0.01))}>
          <Maximize />
        </button>
        <button aria-label="复位" onClick={() => setZoom(1)}>
          <RotateCcw />
        </button>
      </div>
    </main>
  );
}
