import { base64url, EncryptJWT, jwtDecrypt, jwtVerify } from 'jose';
import { z } from 'zod';
import { authSecret } from './auth-secret';
import { platformIdentityURL, verifyPlatformIdentity } from './platform-identity';
import {
  EMBED_SSO_LOGIN_SOURCE,
  LOCAL_AUTH_TYPE,
  SSO_AUTH_TYPE,
  STANDALONE_LOGIN_SOURCE,
} from './validators/auth';

const identity = z.object({
  id: z.string().min(1),
  tenantId: z.string().min(1),
  email: z.string().email(),
  name: z.string().nullish(),
  role: z.enum(['SUPER_ADMIN', 'TENANT_ADMIN', 'EDITOR', 'VIEWER']),
});
const audience = 'thingsvis:thingspanel:sso:v1';

function settings() {
  const url = platformIdentityURL(
    process.env.THINGSPANEL_API_URL || process.env.THINGSPANEL_ORIGIN,
  );
  const key = process.env.THINGSPANEL_SSO_KEY || '';
  if (!/^[A-Za-z0-9_-]{43}$/.test(key) || key === authSecret()) {
    throw new Error('Missing independent session configuration');
  }
  return { origin: url.href, key: base64url.decode(key) };
}

// Keep the existing opaque Bearer interface, including Go dashboard export.
// The host credential is sealed with JOSE, never placed in a readable JWT claim.
export async function issueEmbedded(
  token: string,
  host: z.infer<typeof identity>,
  user: { id: string; email: string; tenantId: string },
  ttl: number,
) {
  const { origin, key } = settings();
  return new EncryptJWT({
    email: user.email,
    name: host.name,
    role: host.role,
    tenantId: user.tenantId,
    authType: SSO_AUTH_TYPE,
    loginSource: EMBED_SSO_LOGIN_SOURCE,
    hostId: host.id,
    hostSpace: host.tenantId,
    hostEmail: host.email,
    credential: token,
  })
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setIssuedAt()
    .setSubject(user.id)
    .setAudience(audience)
    .setIssuer(origin)
    .setExpirationTime(ttl + Math.floor(Date.now() / 1000))
    .encrypt(key);
}

export async function verifyAccess(token: string) {
  if (token.split('.').length === 3) {
    const secret = authSecret();
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
      algorithms: ['HS256'],
      requiredClaims: ['sub', 'exp', 'iat'],
    });
    if (
      payload.authType !== LOCAL_AUTH_TYPE ||
      payload.loginSource !== STANDALONE_LOGIN_SOURCE ||
      payload.type === 'refresh'
    )
      throw new Error('Invalid local session');
    return payload;
  }
  const { origin, key } = settings();
  const { payload } = await jwtDecrypt(token, key, {
    issuer: origin,
    audience,
    keyManagementAlgorithms: ['dir'],
    contentEncryptionAlgorithms: ['A256GCM'],
    requiredClaims: ['sub', 'iat', 'exp'],
  });
  if (
    payload.authType !== SSO_AUTH_TYPE ||
    payload.loginSource !== EMBED_SSO_LOGIN_SOURCE ||
    typeof payload.credential !== 'string'
  )
    throw new Error('Invalid embedded session');
  const host = await verifyPlatformIdentity('thingspanel', payload.credential);
  if (
    host.id !== payload.hostId ||
    host.tenantId !== payload.hostSpace ||
    host.email !== payload.hostEmail ||
    host.role !== payload.role
  )
    throw new Error('Session changed');
  return {
    sub: payload.sub,
    email: payload.email,
    name: host.name,
    role: host.role,
    tenantId: payload.tenantId,
    authType: SSO_AUTH_TYPE,
    loginSource: EMBED_SSO_LOGIN_SOURCE,
  };
}
