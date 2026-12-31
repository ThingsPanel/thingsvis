import { authSecret } from '@/lib/auth-secret';
import { auth } from './auth';
import { NextRequest } from 'next/server';
import { verifyAccess } from './platform-session';

/**
 * Get current user from NextAuth session OR Bearer token
 * Supports both NextAuth (for server-side rendering) and JWT Bearer tokens (for API)
 */
export async function getSessionUser(request?: NextRequest) {
  authSecret();
  // Explicit Bearer credentials must not fall back to an unrelated browser cookie.
  if (!request?.headers.has('authorization')) return (await auth())?.user ?? null;

  try {
    const authHeader = request.headers.get('authorization');

    if (!authHeader?.startsWith('Bearer ')) {
      return null;
    }

    const token = authHeader.substring(7);

    const payload = await verifyAccess(token);

    // Return user object matching session user format
    return {
      id: payload.sub as string,
      email: payload.email as string,
      name: payload.name as string | null,
      role: payload.role as string,
      tenantId: payload.tenantId as string,
    };
  } catch {
    return null;
  }
}

/**
 * Require authentication for API routes
 * Throws error if user is not authenticated
 */
export async function requireAuth(request: NextRequest) {
  const user = await getSessionUser(request);

  if (!user) {
    throw new Error('Unauthorized');
  }

  return user;
}
