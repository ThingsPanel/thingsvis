import type { Job } from './execution';

let worker: Worker | undefined;
let sequence = 0;
const pending = new Map<
  number,
  {
    resolve: (html: string) => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }
>();
function reset() {
  worker?.terminate();
  worker = undefined;
  for (const task of pending.values()) {
    clearTimeout(task.timer);
    task.reject(Error('组件执行超时或运行环境加载失败'));
  }
  pending.clear();
}
export function run(job: Job): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!worker) {
      worker = new Worker(new URL('./renderer.worker.ts', import.meta.url));
      worker.onerror = reset;
      worker.onmessage = ({ data }) => {
        const task = pending.get(data.id);
        if (!task) return;
        clearTimeout(task.timer);
        pending.delete(data.id);
        if (data.error) task.reject(Error(data.error));
        else task.resolve(data.html);
      };
    }
    const id = ++sequence;
    pending.set(id, { resolve, reject, timer: setTimeout(reset, 10000) });
    worker.postMessage({ ...job, id });
  });
}
let photo: Promise<string> | undefined;
function pumpImage() {
  return (photo ??= fetch('/widget-pump.webp')
    .then((r) => {
      if (!r.ok) throw Error('泵图片加载失败');
      return r.blob();
    })
    .then(
      (blob) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        }),
    ));
}

// Render only static output, in an opaque-origin, scriptless and network-denied document.
export async function documentFor(html: string) {
  const fragment = document.createElement('template');
  fragment.innerHTML = html;
  fragment.content
    .querySelectorAll(
      'script,iframe,object,embed,link,base,meta,form,template,foreignObject,audio,video,source,portal',
    )
    .forEach((e) => e.remove());
  const nodes = fragment.content.querySelectorAll('*');
  if (nodes.length > 3000) throw Error('组件元素数量超过限制');
  for (const el of Array.from(nodes)) {
    for (const attr of Array.from(el.attributes)) {
      if (/^on|href$|^srcset$|^action$|^ping$|^target$/i.test(attr.name))
        el.removeAttribute(attr.name);
    }
    if (el.getAttribute('src') === 'asset:pump') el.setAttribute('src', await pumpImage());
  }
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><style>*{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;overflow:hidden;font:14px system-ui,'Microsoft YaHei',sans-serif}</style></head><body>${fragment.innerHTML}</body></html>`;
}

export function frameFor(frame: HTMLIFrameElement) {
  frame.setAttribute('sandbox', '');
  frame.referrerPolicy = 'no-referrer';
  frame.style.cssText = 'display:block;border:none;width:100%;height:100%;pointer-events:none';
  frame.tabIndex = -1;
}
