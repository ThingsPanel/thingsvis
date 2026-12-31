import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const verify = vi.hoisted(() => vi.fn());
vi.mock('next-auth', () => ({ default: () => ({ auth: (handler: unknown) => handler }) }));
vi.mock('@/lib/platform-session', () => ({ verifyAccess: verify }));
import middleware from './middleware';
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'test-only-A9s7d6F5g4H3j2K1l0ZxCvBnMqWe');
});
it('rejects a revoked Bearer even when a browser cookie session is present', async () => {
  verify.mockRejectedValue(new Error('revoked'));
  const request = new NextRequest('http://localhost/api/v1/dashboards', {
    headers: { authorization: 'Bearer revoked' },
  });
  Object.assign(request, { auth: { user: { id: 'cookie-user' } } });
  expect((await (middleware as any)(request)).status).toBe(401);
});
it('keeps standalone cookies and handler-owned public and upload authentication', async () => {
  const request = new NextRequest('http://localhost/api/v1/dashboards');
  Object.assign(request, { auth: { user: { id: 'cookie-user' } } });
  expect((await (middleware as any)(request)).status).toBe(200);
  const upload = new NextRequest('http://localhost/api/v1/uploads');
  expect((await (middleware as any)(upload)).status).toBe(200);
});
