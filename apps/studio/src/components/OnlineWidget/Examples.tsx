import React from 'react';
import { ArrowUpRight, CodeXml, LayoutGrid } from 'lucide-react';
import type { OnlineWidget } from '@thingsvis/schema';
import { blank, pump } from './starter';

export const empty: OnlineWidget = {
  name: '未命名组件',
  width: 480,
  height: 300,
  fields: [],
  source: `function render(p: any, width: number, height: number): string {
  return '<div style="display:grid;place-items:center;height:100%"></div>'
}`,
};

const level: OnlineWidget = {
  name: '液位监测',
  width: 420,
  height: 260,
  fields: [
    { key: 'title', label: '标题', kind: 'string', value: '储水罐液位', bind: false },
    { key: 'accent', label: '液位颜色', kind: 'color', value: '#069eaa', bind: false },
    { key: 'level', label: '液位百分比', kind: 'number', value: 68, bind: true },
  ],
  source: `function render(p: any, width: number, height: number): string {
  const value = p.level == null ? null : Math.max(0,Math.min(100,Number(p.level)))
  const fill = value == null ? 0 : value
  return '<main style="height:100%;background:#ffffff;display:flex;align-items:center;justify-content:space-around;color:#172635">' +
    '<div><span style="font-size:5vw">'+p.title+'</span><div style="font:bold 13vw system-ui">'+(value??'—')+'<small style="font-size:5vw"> %</small></div></div>' +
    '<div style="background:#e9f6f7;border-radius:5vw;width:26%;height:70%;overflow:hidden;display:flex;align-items:end"><div style="background:'+p.accent+';height:'+fill+'%;width:100%"></div></div></main>'
}`,
};
const load: OnlineWidget = {
  name: '负载仪表',
  width: 420,
  height: 260,
  fields: [
    { key: 'title', label: '标题', kind: 'string', value: '设备负载', bind: false },
    { key: 'accent', label: '指针颜色', kind: 'color', value: '#786ce2', bind: false },
    { key: 'load', label: '负载率', kind: 'number', value: 72, bind: true },
  ],
  source: `function render(p: any, width: number, height: number): string {
  const value = p.load == null ? null : Math.max(0,Math.min(100,Number(p.load)))
  const arc = 'd="M40 124 A90 90 0 0 1 220 124" pathLength="100" fill="none" stroke-width="17" stroke-linecap="round"'
  return '<svg width="100%" height="100%" viewBox="0 0 260 164" style="background:#fff">' +
    '<path '+arc+' stroke="#eeeefa"/><path '+arc+' stroke="'+p.accent+'" stroke-dasharray="'+(value??0)+' 100"/>' +
    '<g text-anchor="middle" fill="#192236"><text x="130" y="112" font-size="32" font-weight="bold">'+(value??'—')+'%</text>' +
    '<text x="130" y="144" font-size="14">'+p.title+'</text></g></svg>'
}`,
};
export const examples = [pump, { ...blank, name: '温度数值卡' }, level, load];
type Props = { choose: (d: OnlineWidget) => void; code: () => void; busy: boolean };

export function Examples({ choose, code, busy }: Props) {
  return (
    <main className="ow-stage ow-welcome">
      <div className="ow-examples">
        <h3>
          <LayoutGrid />
          从示例开始<small>模拟数据</small>
        </h3>
        <div className="ow-cards">
          {examples.map((item, i) => (
            <button
              aria-label={item.name}
              key={item.name}
              disabled={busy}
              onClick={() => choose(item)}
            >
              <div className={'ow-sample ow-sample-' + i}>
                {i === 0 ? (
                  <>
                    <img src="/widget-pump.webp" alt="" />
                    <div>
                      <small>1 号循环泵</small>
                      <strong>
                        1450 <em>rpm</em>
                      </strong>
                    </div>
                  </>
                ) : i === 1 ? (
                  <div>
                    <small>温度</small>
                    <strong>
                      26.5 <em>°C</em>
                    </strong>
                  </div>
                ) : i === 2 ? (
                  <>
                    <div>
                      <small>储水罐液位</small>
                      <strong>
                        68 <em>%</em>
                      </strong>
                    </div>
                    <i />
                  </>
                ) : (
                  <svg viewBox="0 0 200 105" aria-hidden="true">
                    <path
                      d="M20 92A80 80 0 0 1 180 92"
                      fill="none"
                      stroke="#e6e6f7"
                      strokeWidth="14"
                      strokeLinecap="round"
                    />
                    <path
                      d="M20 92A80 80 0 0 1 180 92"
                      pathLength="100"
                      strokeDasharray="72 100"
                      fill="none"
                      stroke="#786ce2"
                      strokeWidth="14"
                      strokeLinecap="round"
                    />
                    <text
                      x="100"
                      y="89"
                      fontSize="36"
                      fontWeight="bold"
                      textAnchor="middle"
                      fill="#192236"
                    >
                      72%
                    </text>
                  </svg>
                )}
              </div>
              <span>
                {item.name}
                <ArrowUpRight />
              </span>
            </button>
          ))}
        </div>
        <button className="ow-action" onClick={code} disabled={busy}>
          <CodeXml />
          从空白源码开始
        </button>
      </div>
    </main>
  );
}
