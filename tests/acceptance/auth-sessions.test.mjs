import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveOAuthSignInPolicy } from '../../backend/src/domain/authSessions.ts';
import { createAuthMiddleware } from '../../backend/src/middleware/auth.middleware.js';
import { generateToken } from '../../backend/src/utils/jwt.js';

test('[AUTH1] enforces explicit Google account linking, session revocation, and session isolation', async () => {
  // Unverified Google profile rejected
  const unverified = resolveOAuthSignInPolicy(
    { provider: 'google', providerUserId: 'g-1', email: 'a@a.test', emailVerified: false },
    null
  );
  assert.equal(unverified.ok, false);
  assert.equal(unverified.statusCode, 401);

  // Verified Google email WITHOUT explicit link must NOT infer tenant membership
  const unlinked = resolveOAuthSignInPolicy(
    { provider: 'google', providerUserId: 'g-1', email: 'a@a.test', emailVerified: true },
    null
  );
  assert.equal(unlinked.ok, false);
  assert.equal(unlinked.statusCode, 403);

  // Verified Google profile WITH explicit ExternalIdentity link succeeds
  const linked = resolveOAuthSignInPolicy(
    { provider: 'google', providerUserId: 'g-1', email: 'a@a.test', emailVerified: true },
    {
      id: 'ext-1',
      userId: 'u-1',
      provider: 'google',
      providerUserId: 'g-1',
      user: { id: 'u-1', email: 'a@a.test', name: 'Alice', role: 'ADMIN', organizationId: 'org-a' },
    }
  );
  assert.equal(linked.ok, true);
  assert.equal(linked.user.organizationId, 'org-a');

  // Revoked session rejects token in authMiddleware
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key';
  const token = generateToken({ id: 'u-1', email: 'a@a.test', role: 'ADMIN', organizationId: 'org-a', sessionId: 'sess-revoked' });
  const mw = createAuthMiddleware({
    session: {
      findUnique: async () => ({
        id: 'sess-revoked',
        userId: 'u-1',
        revokedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
      }),
    },
    user: {
      findUnique: async () => ({ id: 'u-1', email: 'a@a.test', role: 'ADMIN', organizationId: 'org-a' }),
    },
  });

  let status = 200;
  let nextCalled = false;
  await mw(
    { headers: { authorization: `Bearer ${token}` } },
    {
      status(c) {
        status = c;
        return { json: () => {} };
      },
    },
    () => {
      nextCalled = true;
    }
  );
  assert.equal(nextCalled, false);
  assert.equal(status, 401);
});
