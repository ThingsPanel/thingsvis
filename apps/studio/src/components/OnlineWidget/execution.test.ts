// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { evaluate } from './execution';
import { pump } from './starter';
import { inputs } from './model';

const job = { source: pump.source, props: inputs(pump), width: 560, height: 360 };
describe('TypeScript widget execution', () => {
  it('renders a real template and accepts property updates', async () => {
    expect(await evaluate(job)).toContain('1450');
    expect(await evaluate({ ...job, props: { ...job.props, speed: 2100 } })).toContain('2100');
  });
  it('does not expose host capabilities or share globals', async () => {
    expect(
      await evaluate({
        ...job,
        source:
          "function render(){globalThis.flag=1;return [typeof fetch,typeof window,typeof process].join(',')}",
      }),
    ).toBe('undefined,undefined,undefined');
    expect(
      await evaluate({ ...job, source: 'function render(){return typeof globalThis.flag}' }),
    ).toBe('undefined');
  });
  it('interrupts infinite loops and recovers', async () => {
    await expect(
      evaluate({ ...job, source: 'function render(){while(true){}}' }),
    ).rejects.toBeTruthy();
    await expect(evaluate({ ...job, source: 'function render(){return 42}' })).rejects.toThrow(
      /HTML/,
    );
    expect(await evaluate(job)).toContain('1450');
  });
});
