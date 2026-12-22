import { hkdfSync } from 'node:crypto';
import { CompactEncrypt, compactDecrypt } from 'jose';
import { prisma } from '@/lib/db';
import { authSecret } from '@/lib/auth-secret';

const deepseekBase = 'https://api.deepseek.com';
const defaultModel = 'deepseek-flash';
type Scope = { tenantId: string; ownerId: string };
export type AIModel = { base: string; model: string; key: string; deepseek: boolean };
export class ModelError extends Error {}

export function serverModel(): AIModel {
  const base = (process.env.AI_BASE_URL || deepseekBase).replace(/\/+$/, '');
  const deepseek = URL.canParse(base) && new URL(base).origin === deepseekBase;
  const model = process.env.AI_MODEL || (deepseek ? defaultModel : '');
  const key = process.env.AI_API_KEY || (deepseek ? process.env.DEEPSEEK_API_KEY : '') || '';
  return { base, model, key, deepseek };
}

const quotas = new Map<string, number[]>();
export function allowed(id: string) {
  const now = Date.now();
  for (const [user, times] of quotas) if (times.every((t) => t < now - 60000)) quotas.delete(user);
  const recent = (quotas.get(id) ?? []).filter((t) => t > now - 60000);
  if (recent.length >= 8) return false;
  quotas.set(id, [...recent, now]);
  return true;
}

function encryptionKey(scope: Scope) {
  const secret = process.env.AI_SETTINGS_SECRET || authSecret();
  if (secret.length < 32) throw new ModelError('请管理员检查 AI_SETTINGS_SECRET 配置');
  return new Uint8Array(
    hkdfSync(
      'sha256',
      secret,
      'thingsvis-widget-ai-v1',
      JSON.stringify([scope.tenantId, scope.ownerId]),
      32,
    ),
  );
}
const where = (scope: Scope) => ({ tenantId_ownerId: scope });
export async function description(scope: Scope) {
  const personal = await prisma.widgetAiSettings.findUnique({
    where: where(scope),
    select: { model: true },
  });
  const cfg = serverModel();
  return {
    system: {
      model: cfg.model,
      provider: cfg.deepseek ? 'DeepSeek' : '兼容服务',
      configured: !!(cfg.key && cfg.model && URL.canParse(cfg.base)),
    },
    personal: personal?.model ?? null,
    defaultModel,
  };
}

export async function resolveModel(
  scope: Scope,
  override?: { model: string; key?: string },
): Promise<AIModel> {
  if (override?.key)
    return { base: deepseekBase, deepseek: true, model: override.model, key: override.key };
  const record = await prisma.widgetAiSettings.findUnique({ where: where(scope) });
  if (!record) {
    if (override) throw new ModelError('请输入个人 API Key');
    return serverModel();
  }
  const key = encryptionKey(scope);
  try {
    const { plaintext } = await compactDecrypt(record.sealedKey, key, {
      keyManagementAlgorithms: ['dir'],
      contentEncryptionAlgorithms: ['A256GCM'],
    });
    return {
      base: deepseekBase,
      deepseek: true,
      model: override?.model ?? record.model,
      key: new TextDecoder().decode(plaintext),
    };
  } catch {
    throw new ModelError('个人密钥已失效，请重新输入或切换到系统默认');
  }
}

export async function savePersonal(scope: Scope, config: AIModel) {
  const sealedKey = await new CompactEncrypt(new TextEncoder().encode(config.key))
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .encrypt(encryptionKey(scope));
  const data = { model: config.model, sealedKey };
  await prisma.widgetAiSettings.upsert({
    where: where(scope),
    create: { ...scope, ...data },
    update: data,
  });
}

export async function completion(
  config: AIModel,
  messages: unknown[],
  signal: AbortSignal,
  probe = false,
) {
  const { base, model, key, deepseek } = config;
  if (!URL.canParse(base)) throw new ModelError('模型服务地址配置错误');
  if (!key || !model) throw new ModelError('尚未配置模型，请打开「模型设置」');
  const res = await fetch(base + '/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages,
      response_format: { type: 'json_object' },
      max_tokens: probe ? 256 : 6000,
      ...(probe && deepseek ? { temperature: 0 } : {}),
      ...(deepseek ? { thinking: { type: 'disabled' } } : {}),
    }),
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(probe ? 20000 : 90000)]),
  });
  if (!res.ok) {
    const reason: Record<number, string> = {
      400: '请检查模型名称和输入格式',
      401: 'API Key 无效',
      402: '模型账户余额不足',
      403: '无权访问此模型',
      404: '未找到模型或服务地址',
      429: '模型请求过于频繁',
    };
    throw new ModelError(reason[res.status] || '模型服务请求失败（' + res.status + '）');
  }
  const output = (await res.json()).choices?.[0]?.message?.content;
  if (typeof output !== 'string') throw new ModelError('模型未返回文本');
  return JSON.parse(output.replace(/^\s*```(?:json)?|\s*```\s*$/g, '')) as unknown;
}
