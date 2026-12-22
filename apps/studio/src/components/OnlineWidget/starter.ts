import type { OnlineWidget } from '@thingsvis/schema';

export const blank: OnlineWidget = {
  name: '未命名组件',
  width: 440,
  height: 240,
  fields: [
    { key: 'title', label: '标题', kind: 'string', value: '温度', bind: false },
    { key: 'value', label: '温度', kind: 'number', value: 26.5, bind: true },
  ],
  source: `function render(p: any, width: number, height: number): string {
  return \`<div style="height:100%;display:grid;place-content:center;
    background:white;border-radius:14px;text-align:center;color:#475569">
    <span>\${p.title}</span>
    <strong style="font-size:40px;color:#6965db">\${p.value ?? '—'} °C</strong>
  </div>\`
}`,
};

export const pump: OnlineWidget = {
  name: '循环泵状态卡',
  width: 560,
  height: 360,
  fields: [
    { key: 'title', label: '标题', kind: 'string', value: '1 号循环泵', bind: false },
    { key: 'color', label: '曲线颜色', kind: 'color', value: '#6e66d7', bind: false },
    { key: 'trend', label: '显示趋势图', kind: 'boolean', value: true, bind: false },
    { key: 'running', label: '运行状态', kind: 'string', value: '运行中', bind: true },
    { key: 'speed', label: '转速', kind: 'number', value: 1450, bind: true },
    { key: 'pressure', label: '出口压力', kind: 'number', value: 0.42, bind: true },
    { key: 'flow', label: '流量', kind: 'number', value: 32.8, bind: true },
    { key: 'history', label: '转速历史', kind: 'string', value: '', bind: true },
  ],
  source: `function render(p: any, width: number, height: number): string {
  const state = ({true:'运行中',false:'停止',1:'运行中',0:'停止'} as any)[p.running] || p.running || '离线'
  const color = state==='运行中' ? '#099765' : state==='故障' ? '#d34b54' : '#64748b'
  const value = (v: any) => state==='离线' ? '—' : (v ?? '—')
  // 历史值按时间升序排列。空数据时不绘制模拟曲线。
  const series = Array.isArray(p.history) ? p.history : String(p.history||'').split(',').filter(Boolean)
  const a = series.map((v:any)=>Number(v?.value ?? v)).filter(Number.isFinite)
  const lo = Math.min(...a), hi = Math.max(...a)
  const line = a.map((v:number,i:number)=>
    (500*i/(a.length-1)) + ',' + (42-28*(v-lo)/(hi-lo||1))).join(' ')
  return \`
  <style>
    main{height:100%;padding:3.5vw 4vw;display:flex;flex-direction:column;gap:2.4vh;background:white;color:#121826;border-radius:2vw;font-size:2.6vw;font-variant-numeric:tabular-nums}
    header,section,footer,article{display:flex;align-items:center;justify-content:space-between}
    header{font-size:4.2vw;font-weight:700}
    aside{color:\${color};background:\${color}13;border-radius:4vw;padding:1vw 1.7vw;font-size:2.45vw}
    section{flex:1;min-height:0}
    img{width:46%;height:100%;object-fit:contain}
    article{align-items:stretch;flex-direction:column;justify-content:center;width:50%;padding-left:4vw;border-left:1px solid #e5eaf2}
    small,footer{font-size:2.45vw;color:#637187}
    strong{font-size:8vw;letter-spacing:-.26vw}
    b{font-size:4.1vw}
    span{display:block}
    footer{border-top:1px solid #e5eaf2;padding-top:2vw}
    svg{display:block;width:100%;height:17vh}
  </style>
  <main>
    <header>\${p.title}<aside>●  \${state}</aside></header>
    <section>
      <img src="asset:pump">
      <article><small>转速</small>
        <div><strong>\${value(p.speed)}</strong> <small>rpm</small></div>
        <section style="flex:none;border-top:1px solid #e5eaf2;margin-top:1.5vw;padding-top:1.5vw">
          <div><small>出口压力</small><span><b>\${value(p.pressure)}</b> MPa</span></div>
          <div><small>流量</small><span><b>\${value(p.flow)}</b> m³/h</span></div>
        </section>
      </article>
    </section>
    \${p.trend ? \`<div><footer>转速趋势<small>\${a.length>1?'最近 '+a.length+' 个点':'暂无历史数据'}</small></footer>
    \${a.length>1?\`<svg viewBox="0 0 500 60" preserveAspectRatio="none">
      <defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="\${p.color}" stop-opacity=".25"/><stop offset="1" stop-color="\${p.color}" stop-opacity=".01"/></linearGradient></defs>
      <polygon fill="url(#g)" points="0,60 \${line} 500,60"/>
      <polyline points="\${line}" fill="none" stroke="\${p.color}" stroke-width="2"/>
    </svg>\` : ''}</div>\` : ''}
  </main>\`
}`,
};
