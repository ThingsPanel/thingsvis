import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST, PUT } from './route';
import { resolveModel } from '../model';

const db = vi.hoisted(() => ({ findUnique: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() }));
const session = vi.hoisted(() => vi.fn());
vi.mock('@/lib/db', () => ({ prisma: { widgetAiSettings: db } }));
vi.mock('@/lib/auth-helpers', () => ({ getSessionUser: session }));

const scope = { tenantId: 'alpha', ownerId: 'account' };
const fakeKey = 'test-personal-not-for-production';
const draft = { mode: 'personal', model: 'deepseek-flash', key: fakeKey };
const request = (method: string, data?: unknown) =>
  new NextRequest('http://localhost/api/v1/online-widgets/settings', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
const send = vi.fn();
beforeEach(() => {
  vi.stubEnv('AI_SETTINGS_SECRET', 'test-only-secret-for-vitest-not-for-real-world-use');
  vi.stubEnv('AI_API_KEY', 'synthetic-use-only');
  vi.stubEnv('AI_BASE_URL', 'https://provider.example.test');
  vi.stubEnv('AI_MODEL', 'system-model');
  session.mockResolvedValue({ tenantId: scope.tenantId, id: scope.ownerId });
  vi.stubGlobal('fetch', send);
  send.mockImplementation(async () =>
    Response.json({ choices: [{ message: { content: '{"ok":true}' } }] }),
  );
});
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('keeps the account credential encrypted and reuses it only for its owner', async () => {
  const res = await PUT(request('PUT', draft));
  expect(res.status).toBe(200);
  expect(send.mock.calls[0]?.[0]).toBe('https://api.deepseek.com/chat/completions');
  const record = db.upsert.mock.calls[0]?.[0].create;
  expect(record).toMatchObject({ ...scope, model: draft.model });
  expect(record.sealedKey).not.toContain(fakeKey);
  db.findUnique.mockImplementation(({ where }) =>
    where.tenantId_ownerId.ownerId === scope.ownerId ? record : null,
  );
  expect((await resolveModel(scope)).key).toBe(fakeKey);
  expect((await resolveModel({ ...scope, ownerId: 'another' })).model).toBe('system-model');
  const json = await (await GET(request('GET'))).text();
  expect(json).toContain('deepseek-flash');
  for (const secret of [fakeKey, record.sealedKey, 'synthetic-use-only'])
    expect(json).not.toContain(secret);
  expect((await PUT(request('PUT', { mode: 'system' }))).status).toBe(200);
  expect(db.deleteMany).toHaveBeenCalledWith({ where: scope });
});
it('neither testing nor a failed save changes the stored key', async () => {
  expect((await POST(request('POST', { mode: 'system' }))).status).toBe(200);
  expect(send.mock.calls[0]?.[0]).toBe('https://provider.example.test/chat/completions');
  send.mockResolvedValueOnce(new Response('upstream detail', { status: 401 }));
  const response = await PUT(request('PUT', draft));
  expect(response.status).toBe(502);
  expect(await response.text()).not.toContain('upstream detail');
  expect(db.upsert).not.toHaveBeenCalled();
  expect(db.deleteMany).not.toHaveBeenCalled();
});
it('requires login and disallows browser-specified endpoints', async () => {
  session.mockResolvedValueOnce(null);
  expect((await GET(request('GET'))).status).toBe(401);
  expect(
    (await PUT(request('PUT', { ...draft, base: 'https://unconfigured.example.test' }))).status,
  ).toBe(400);
  expect(send).not.toHaveBeenCalled();
});
