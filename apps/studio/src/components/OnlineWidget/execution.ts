import variant from '@jitl/quickjs-wasmfile-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import { transform } from 'sucrase';

const engine = newQuickJSWASMModuleFromVariant(variant);
export type Job = { source: string; props: Record<string, unknown>; width: number; height: number };
let previous = '',
  compiled = '';
export async function evaluate(job: Job) {
  if (job.source.length > 50000) throw Error('源码长度超出限制');
  const vm = await engine;
  if (previous !== job.source) {
    compiled = transform(job.source, {
      transforms: ['typescript'],
      disableESTransforms: true,
    }).code;
    previous = job.source;
  }
  // Fresh realm for every evaluation, no host functions, imports, network or DOM.
  const end = Date.now() + 80;
  const result = vm.evalCode(
    '(()=>{"use strict";\n' +
      compiled +
      '\nreturn render(' +
      JSON.stringify(job.props) +
      ',' +
      JSON.stringify(job.width) +
      ',' +
      JSON.stringify(job.height) +
      ');})()',
    {
      memoryLimitBytes: 8 * 1024 * 1024,
      maxStackSizeBytes: 256 * 1024,
      shouldInterrupt: () => Date.now() > end,
    },
  );
  if (typeof result !== 'string' || !result.trim() || result.length > 200000)
    throw Error('render 需要返回非空 HTML 字符串（最多 20 万字符）');
  return result;
}
