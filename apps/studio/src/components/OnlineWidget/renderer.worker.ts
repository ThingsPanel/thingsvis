import { evaluate, type Job } from './execution';
self.onmessage = async ({ data }: { data: Job & { id: number } }) => {
  try {
    self.postMessage({ id: data.id, html: await evaluate(data) });
  } catch (e) {
    self.postMessage({
      id: data.id,
      error:
        (e as Error)?.message === 'interrupted'
          ? '执行超时，请检查循环'
          : String((e as Error)?.message || e).slice(0, 400),
    });
  }
};
