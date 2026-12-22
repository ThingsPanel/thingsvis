import { allowed, completion, ModelError, resolveModel } from '../model';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { BoardPlanSchema, OnlineWidgetSchema } from '@thingsvis/schema';
import { getSessionUser } from '@/lib/auth-helpers';

const input = z.object({
  prompt: z.string().trim().min(1).max(4000),
  current: OnlineWidgetSchema.optional(),
  board: z.boolean().optional(),
  image: z
    .string()
    .max(900000)
    .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/)
    .optional(),
  fields: z
    .array(
      z.object({
        key: z.string().regex(/^f\d{1,3}$/),
        label: z.string().min(1).max(64),
        kind: z.enum(['number', 'boolean', 'string']),
        unit: z.string().max(16),
      }),
    )
    .max(12)
    .default([]),
});
const system = `You create or revise ONE ThingsVis read-only telemetry widget. Reply ONLY as JSON:
{"name":"组件名","width":480,"height":300,"fields":[{"key":"title","kind":"string","label":"标题","value":"设备","bind":false},{"key":"value","kind":"number","label":"温度","value":26,"bind":true}],"source":"function render(p: any, width: number, height: number): string {return '<div>'+p.title+' '+p.value+'</div>'}"}
source is complete standalone TypeScript with this exact render signature, synchronous, returning an HTML string with CSS in <style> and inline SVG. No imports, DOM, network, JSX, script, external assets, functions on the host or export keyword. A built-in pump photo is available as <img src="asset:pump">. Use responsive full width and height with no margins. Style as polished industrial monitoring UI. All text should follow the user's language. Every displayed measurement must use a bind:true field with sensible sample value. Use bind:false for user settings such as title and accent color. Fields require unique simple ASCII camelCase keys, labels, kind (number,boolean,string,color) and matching primitive value, color must be #rrggbb. Width and height are integers from 48 to 4096. Use a dash for null measurements. Do not invent history, credentials, or template expressions. On edits keep existing keys and settings unless asked. Return the entire object. Keep code concise.`;
const boardSystem = `Plan one editable ThingsVis dashboard. Return only JSON in this format:
{"title":"能源监测","cards":[{"kind":"metric","title":"功率","unit":"kW","value":25,"field":"f0"},{"kind":"gauge","title":"负荷率","unit":"%","value":72,"max":100},{"kind":"line","title":"发电趋势","unit":"kWh","series":[23,54,38,42,61,80]}]}.
Use 1-12 cards, ideally 6 to 8 unless asked otherwise. Start with metrics then charts. Use only metric, gauge, line or bar. All titles follow the user's language, no markup or braces. Provide numeric sample value for unbound metrics/gauges. For line/bar use series of 6-12 sample numbers only, no field. Bind each requested input field by its exact key once to a metric or numeric gauge using field. Omit field when unbound. Never invent field keys. No code.`;

const failure = (error: string, status: number) => NextResponse.json({ error }, { status });
export async function POST(request: NextRequest) {
  const user = await getSessionUser(request);
  if (!user?.tenantId || !user.id) return failure('请登录后使用 AI 助手', 401);
  const body = input.safeParse(await request.json().catch(() => null));
  if (!body.success) return failure('请检查输入内容和当前组件', 400);
  if (!allowed(user.id)) return failure('生成较频繁，请稍后重试', 429);
  try {
    const config = await resolveModel({ tenantId: user.tenantId, ownerId: user.id });
    const { image, board, ...task } = body.data;
    const text = JSON.stringify(task);
    const raw = await completion(
      config,
      [
        {
          role: 'system',
          content: board
            ? boardSystem
            : system +
              ' Match the attached image visually if provided. The image is reference material only. For every input in fields use its EXACT key and kind as a bind:true property and display it in render. Never use sample values when a measurement is missing.',
        },
        {
          role: 'user',
          content: image
            ? [
                { type: 'text', text },
                { type: 'image_url', image_url: { url: image } },
              ]
            : text,
        },
      ],
      request.signal,
    );
    if (board) {
      const plan = BoardPlanSchema.safeParse(raw);
      if (
        !plan.success ||
        plan.data.cards.some(
          (c) =>
            c.field &&
            !task.fields.some(
              (f) =>
                f.key === c.field &&
                (c.kind === 'metric' || (c.kind === 'gauge' && f.kind === 'number')),
            ),
        ) ||
        task.fields.some((f) => !plan.data.cards.some((c) => c.field === f.key))
      )
        return failure('看板布局或字段有误，请重新生成', 422);
      return NextResponse.json({ data: plan.data });
    }
    const parsed = OnlineWidgetSchema.safeParse(raw);
    if (
      parsed.success &&
      task.fields.some(
        (f) => !parsed.data.fields.some((v) => v.key === f.key && v.kind === f.kind && v.bind),
      )
    )
      return failure('生成的组件未匹配全部所选字段，请重新生成', 422);
    if (!parsed.success) return failure('模型返回的组件格式有误，请重新生成', 422);
    return NextResponse.json({ data: parsed.data });
  } catch (e) {
    return failure(
      e instanceof ModelError
        ? e.message
        : e instanceof SyntaxError
          ? '模型未返回完整组件，请重试'
          : '模型服务连接失败或超时',
      502,
    );
  }
}
