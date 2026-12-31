import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const mocks = vi.hoisted(() => ({ auth: vi.fn(), verify: vi.fn() }));
vi.mock('./auth', () => ({ auth: mocks.auth }));
vi.mock('./platform-session', () => ({ verifyAccess: mocks.verify }));
import { getSessionUser } from './auth-helpers';
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'test-only-A9s7d6F5g4H3j2K1l0ZxCvBnMqWe');
  mocks.auth.mockResolvedValue({ user: { id: 'cookie-user' } });
});
it('does not substitute cookies for revoked explicit Bearer credentials', async () => {
  mocks.verify.mockRejectedValue(new Error('revoked'));
  const request = new NextRequest('http://localhost/api/v1/uploads', {
    headers: { authorization: 'Bearer revoked' },
  });
  expect(await getSessionUser(request)).toBeNull();
  expect(mocks.auth).not.toHaveBeenCalled();
});
it('retains standalone cookie access when no explicit authorization is present', async () => {
  expect(await getSessionUser(new NextRequest('http://localhost/api/v1/uploads'))).toEqual({
    id: 'cookie-user',
  });
});
