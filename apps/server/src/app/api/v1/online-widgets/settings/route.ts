import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSessionUser } from '@/lib/auth-helpers';
import { prisma } from '@/lib/db';
import {
  allowed,
  completion,
  description,
  ModelError,
  resolveModel,
  savePersonal,
  serverModel,
} from '../model';

const input = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('system') }).strict(),
  z
    .object({
      mode: z.literal('personal'),
      model: z
        .string()
        .trim()
        .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/)
        .refine((name) => !/^sk-/i.test(name)),
      key: z
        .string()
        .trim()
        .min(8)
        .max(512)
        .regex(/^[!-~]+$/)
        .optional(),
    })
    .strict(),
]);
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const ok = (data: unknown) =>
  NextResponse.json({ data }, { headers: { 'Cache-Control': 'private, no-store' } });
async function handle(request: NextRequest) {
  const user = await getSessionUser(request);
  if (!user?.tenantId || !user.id) return fail('请先登录', 401);
  const scope = { tenantId: user.tenantId, ownerId: user.id };
  try {
    if (request.method === 'GET') return ok(await description(scope));
    if (!request.headers.get('content-type')?.startsWith('application/json'))
      return fail('请求格式错误', 415);
    const body = input.safeParse(await request.json().catch(() => null));
    if (!body.success) return fail('请检查模型名称和 API Key 格式', 400);
    const save = request.method === 'PUT';
    if (save && body.data.mode === 'system') {
      await prisma.widgetAiSettings.deleteMany({ where: scope });
      return ok(await description(scope));
    }
    if (!allowed(user.id)) return fail('请求较频繁，请稍后重试', 429);
    const config =
      body.data.mode === 'system' ? serverModel() : await resolveModel(scope, body.data);
    const result = await completion(
      config,
      [
        {
          role: 'system',
          content: 'Respond with one valid JSON object. No markdown. Example: {"ok":true}',
        },
        { role: 'user', content: 'Return the boolean true for key ok.' },
      ],
      request.signal,
      true,
    );
    if (!z.object({ ok: z.literal(true) }).safeParse(result).success)
      return fail('模型未通过 JSON 输出测试', 422);
    if (!save) return ok({ connected: true });
    await savePersonal(scope, config);
    return ok(await description(scope));
  } catch (e) {
    return fail(
      e instanceof ModelError
        ? e.message
        : e instanceof SyntaxError
          ? '模型未返回有效 JSON'
          : request.method === 'GET'
            ? '读取模型配置失败'
            : '模型连接或配置保存失败，请稍后重试',
      502,
    );
  }
}
export { handle as GET, handle as POST, handle as PUT };
