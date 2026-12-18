export interface VerifiedOAuthProfile {
  provider: 'google';
  providerUserId: string;
  email: string;
  emailVerified: boolean;
}

export interface LinkedIdentityRecord {
  id: string;
  userId: string;
  provider: string;
  providerUserId: string;
  user: {
    id: string;
    email: string;
    name: string;
    role: string;
    organizationId: string | null;
  };
}

/**
 * Enforces G4B / AUTH1:
 * - Requires verified identity from OAuth provider.
 * - Never infers tenant membership from Google email.
 * - Only signs in when an explicit ExternalIdentity link exists.
 */
export function resolveOAuthSignInPolicy(
  profile: VerifiedOAuthProfile | null,
  linked: LinkedIdentityRecord | null
):
  | { ok: true; user: LinkedIdentityRecord['user'] }
  | { ok: false; statusCode: number; message: string } {
  if (!profile || !profile.emailVerified) {
    return {
      ok: false,
      statusCode: 401,
      message: 'Verified provider identity is required',
    };
  }

  if (!linked || !linked.user || !linked.user.organizationId) {
    return {
      ok: false,
      statusCode: 403,
      message: 'Google account is not explicitly linked to an active workspace member',
    };
  }

  return { ok: true, user: linked.user };
}
