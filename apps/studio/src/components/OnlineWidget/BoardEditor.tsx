import React, { useEffect, useState, useRef } from 'react';
import { LayoutDashboard, X, Sparkles, Link2, LoaderCircle } from 'lucide-react';
import { BoardPlanSchema, type BoardPlan, type NodeSchemaType } from '@thingsvis/schema';
import { store } from '@/lib/store';
import { apiClient } from '@/lib/api/client';
import { ModelSettings } from './ModelSettings';
import { Composer, type RequestContext } from './Composer';
import { registerDevices, describeFields, type InputField } from './context';
import { boardNodes, rowsFor, type Card } from './board';
import './editor.css';

function Graphic({ card: c }: { card: Card }) {
  if (c.kind === 'metric')
    return (
      <strong>
        {c.field ? '—' : c.value} <small>{c.unit}</small>
      </strong>
    );
  if (c.kind === 'gauge')
    return (
      <div className="ow-gauge">
        <strong>
          {c.field ? '—' : c.value} {c.unit}
        </strong>
      </div>
    );
  const series = c.series || [];
  const min = Math.min(0, ...series),
    range = Math.max(1, Math.max(...series) - min);
  const scale = (v: number) => 38 - ((v - min) * 35) / range;
  return (
    <svg viewBox="0 0 120 40" preserveAspectRatio="none" className="ow-series">
      {c.kind === 'bar' ? (
        series.map((v, i) => (
          <rect
            key={i}
            rx="1"
            x={(i * 120) / series.length}
            y={scale(v)}
            width={80 / series.length}
            height={39 - scale(v)}
            fill="currentColor"
          />
        ))
      ) : (
        <polyline
          points={series
            .map((v, i) => [(i * 120) / Math.max(1, series.length - 1), scale(v)].join(','))
            .join(' ')}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

export default function BoardEditor({
  cloud,
  onClose,
  insert,
}: {
  cloud: boolean;
  onClose: () => void;
  insert: (nodes: NodeSchemaType[]) => void;
}) {
  const [plan, setPlan] = useState<BoardPlan>();
  const [inputs, setInputs] = useState<InputField[]>([]);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cancel = useRef<AbortController>();
  useEffect(() => () => cancel.current?.abort(), []);
  async function generate({ prompt, fields }: RequestContext) {
    if (!cloud) {
      setError('请登录后使用 AI 生成看板');
      return false;
    }
    cancel.current = new AbortController();
    setError('');
    setBusy(true);
    try {
      const result = await apiClient.post<BoardPlan>(
        '/online-widgets/generate',
        { prompt, board: true, fields: describeFields(fields) },
        { signal: cancel.current.signal },
      );
      if (!result.data) throw Error(result.error || '生成失败');
      setPlan(BoardPlanSchema.parse(result.data));
      setInputs(fields);
      return true;
    } catch (e) {
      setError(
        cancel.current.signal.aborted ? '生成已取消' : e instanceof Error ? e.message : '生成失败',
      );
      return false;
    } finally {
      setBusy(false);
    }
  }
  function apply() {
    if (!plan) return;
    const { canvas, nodesById, gridState } = store.getState();
    if (
      Object.keys(nodesById).length &&
      !window.confirm('画布已有组件，新看板将叠加在原有内容上。继续添加？')
    )
      return;
    try {
      const nodes = boardNodes(
        plan,
        inputs,
        canvas.width || 1440,
        canvas.height || 900,
        canvas.mode === 'grid' ? (gridState?.settings?.cols ?? 24) : undefined,
      );
      registerDevices(inputs);
      insert(nodes);
      onClose();
    } catch {
      setError('看板布局无效，请重新生成');
    }
  }
  return (
    <div
      className="ow ow-modal"
      role="dialog"
      aria-label="AI 生成看板"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') onClose();
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <section className="ow-surface ow-dialog ow-board">
        <h3>
          <Sparkles />
          AI 生成看板
          <button title="关闭" onClick={onClose}>
            <X />
          </button>
        </h3>
        <div className="ow-layout">
          {busy ? (
            <div className="ow-empty">
              <LoaderCircle className="animate-spin" />
              正在生成布局…
            </div>
          ) : plan ? (
            <>
              <b>{plan.title}</b>
              {rowsFor(plan).map((row, i) => (
                <div key={i}>
                  {row.map((c, j) => (
                    <section key={j}>
                      <small>
                        {c.title} {c.field ? <Link2 /> : ' · 示例'}
                      </small>
                      <Graphic card={c} />
                    </section>
                  ))}
                </div>
              ))}
            </>
          ) : (
            <div className="ow-empty">
              <LayoutDashboard />
              描述看板内容，或选择物模型字段
            </div>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        <ModelSettings busy={busy} cloud={cloud} />
        <Composer
          prompt={prompt}
          setPrompt={setPrompt}
          board
          busy={busy}
          send={generate}
          stop={() => cancel.current?.abort()}
          report={setError}
          placeholder="例如，生成空压站看板，展示功率、排气压力、负荷率和用电趋势"
        />
        {plan && (
          <footer>
            <small>布局预览 · 未绑定的卡片使用示例数据</small>
            <button className="ow-primary" disabled={busy} onClick={apply}>
              添加到画布
            </button>
          </footer>
        )}
      </section>
    </div>
  );
}
