import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { base64url, SignJWT, type JWTPayload } from 'jose';
import { issueEmbedded, verifyAccess } from './platform-session';
const secret = 'test-only-A9s7d6F5g4H3j2K1l0ZxCvBnMqWe';
const host = { id: 'u1', tenantId: 't1', email: 'u@example.com', role: 'EDITOR' as const };
const local = { id: 'vis-user', tenantId: 'vis-tenant', email: 'shadow@example.com' };
let current: typeof host;
let fetcher: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.stubEnv('AUTH_SECRET', secret);
  vi.stubEnv('THINGSPANEL_API_URL', 'http://backend:9999');
  vi.stubEnv('THINGSPANEL_SSO_KEY', base64url.encode(new Uint8Array(32).fill(17)));
  current = { ...host };
  fetcher = vi.fn(async () => new Response(JSON.stringify({ code: 200, data: current })));
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it('seals upstream credentials and checks the platform on every access', async () => {
  const token = await issueEmbedded('host-token', host, local, 120);
  expect(token.split('.')).toHaveLength(5);
  expect(token).not.toContain('host-token');
  expect(await verifyAccess(token)).toMatchObject({
    sub: local.id,
    tenantId: local.tenantId,
    role: 'EDITOR',
  });
  await verifyAccess(token);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls[0][1]).toMatchObject({
    headers: { 'x-token': 'host-token' },
    redirect: 'error',
    cache: 'no-store',
  });
});
it.each(['id', 'tenantId', 'email', 'role'] as const)(
  'rejects changed platform %s',
  async (field) => {
    const token = await issueEmbedded('host-token', host, local, 120);
    current = {
      ...host,
      [field]: field === 'role' ? 'VIEWER' : field === 'email' ? 'changed@example.com' : 'changed',
    } as typeof host;
    await expect(verifyAccess(token)).rejects.toThrow();
  },
);
it('rejects revoked, unavailable, expired and wrong-key sessions', async () => {
  const token = await issueEmbedded('host-token', host, local, 120);
  fetcher.mockResolvedValueOnce(new Response('', { status: 401 }));
  await expect(verifyAccess(token)).rejects.toThrow();
  fetcher.mockRejectedValueOnce(new Error('offline'));
  await expect(verifyAccess(token)).rejects.toThrow();
  await expect(verifyAccess(await issueEmbedded('host-token', host, local, -10))).rejects.toThrow();
  vi.stubEnv('THINGSPANEL_SSO_KEY', base64url.encode(new Uint8Array(32).fill(19)));
  await expect(verifyAccess(token)).rejects.toThrow();
});
it('supports legacy origin configuration and requires an independent deployment key', async () => {
  vi.stubEnv('THINGSPANEL_API_URL', '');
  vi.stubEnv('THINGSPANEL_ORIGIN', 'http://127.0.0.1:9999');
  await verifyAccess(await issueEmbedded('host-token', host, local, 120));
  vi.stubEnv('THINGSPANEL_SSO_KEY', '');
  await expect(issueEmbedded('host-token', host, local, 120)).rejects.toThrow();
});
it('keeps local access but rejects refresh and historical non-revocable SSO JWTs', async () => {
  const sign = (payload: JWTPayload) =>
    new SignJWT(payload)
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('u')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode(secret));
  await expect(
    verifyAccess(await sign({ authType: 'LOCAL', loginSource: 'standalone' })),
  ).resolves.toMatchObject({ sub: 'u' });
  await expect(
    verifyAccess(await sign({ authType: 'LOCAL', loginSource: 'standalone', type: 'refresh' })),
  ).rejects.toThrow();
  await expect(
    verifyAccess(await sign({ authType: 'SSO', loginSource: 'embed-sso' })),
  ).rejects.toThrow();
});
