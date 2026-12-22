import { defineWidget } from '@thingsvis/widget-sdk';
import { z } from 'zod';
import { definitionOf, inputs, ONLINE_TYPE } from './model';
import { documentFor, frameFor, run } from './runtime';
import type { WidgetMainModule } from '@thingsvis/schema';

export const onlineEntry: WidgetMainModule = defineWidget({
  id: ONLINE_TYPE,
  name: '自定义组件',
  category: 'custom',
  defaultSize: { width: 480, height: 300 },
  schema: z.object({ tvSnapshot: z.string().default('') }),
  controls: { groups: [] },
  render(el, props, ctx) {
    const frame = document.createElement('iframe');
    frameFor(frame);
    el.append(frame);
    let last = '',
      destroyed = false;
    let snapshot = '',
      definition: ReturnType<typeof definitionOf> = null;
    let busy = false,
      queued = false;
    let current = props,
      context = ctx;
    const render = async () => {
      if (destroyed) return;
      if (busy) {
        queued = true;
        return;
      }
      if (snapshot !== current.tvSnapshot) {
        snapshot = current.tvSnapshot;
        definition = definitionOf(snapshot);
      }
      const def = definition;
      if (!def) {
        frame.srcdoc = '<small>无效组件</small>';
        last = '';
        return;
      }
      const job = {
        source: def.source,
        props: inputs(def, current),
        width: context?.size?.width ?? def.width,
        height: context?.size?.height ?? def.height,
      };
      const key = JSON.stringify(job);
      if (last === key) return;
      last = key;
      busy = true;

      try {
        const doc = await documentFor(await run(job));
        if (!destroyed) {
          frame.title = def.name;
          if (frame.srcdoc !== doc) frame.srcdoc = doc;
        }
      } catch (e) {
        if (!destroyed) {
          frame.srcdoc = await documentFor('<small>组件渲染失败</small>');
          frame.title = String(e);
        }
      } finally {
        busy = false;
        if (queued) {
          queued = false;
          void render();
        }
      }
    };
    void render();
    return {
      update(next, nextCtx) {
        current = next;
        context = nextCtx;
        void render();
      },
      destroy() {
        destroyed = true;
        frame.remove();
      },
    };
  },
});
