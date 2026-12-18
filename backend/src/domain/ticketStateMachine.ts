export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
export type UserRole = 'USER' | 'AGENT' | 'ADMIN' | 'SUPER_ADMIN';

export interface StatusTransitionInput {
  currentStatus: TicketStatus;
  targetStatus: TicketStatus;
  actorRole: UserRole;
  reopen?: boolean;
}

export type StatusTransitionResult =
  | { ok: true; idempotent: boolean }
  | { ok: false; statusCode: number; code: string; message: string };

const STAFF_ROLES: ReadonlySet<UserRole> = new Set(['AGENT', 'ADMIN', 'SUPER_ADMIN']);

const ALLOWED_TRANSITIONS: Record<TicketStatus, ReadonlySet<TicketStatus>> = {
  OPEN: new Set(['IN_PROGRESS', 'RESOLVED', 'CLOSED']),
  IN_PROGRESS: new Set(['OPEN', 'RESOLVED', 'CLOSED']),
  RESOLVED: new Set(['CLOSED', 'OPEN']),
  CLOSED: new Set(['OPEN']),
};

/**
 * Validates ticket status transitions with explicit reopen and idempotency rules.
 */
export function validateStatusTransition(input: StatusTransitionInput): StatusTransitionResult {
  const { currentStatus, targetStatus, actorRole, reopen = false } = input;

  if (!STAFF_ROLES.has(actorRole)) {
    return {
      ok: false,
      statusCode: 403,
      code: 'FORBIDDEN_STATUS_CHANGE',
      message: 'Only staff members may change ticket status',
    };
  }

  if (currentStatus === targetStatus) {
    return { ok: true, idempotent: true };
  }

  const allowedTargets = ALLOWED_TRANSITIONS[currentStatus];
  if (!allowedTargets || !allowedTargets.has(targetStatus)) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_STATUS_TRANSITION',
      message: `Cannot transition ticket from ${currentStatus} to ${targetStatus}`,
    };
  }

  if ((currentStatus === 'RESOLVED' || currentStatus === 'CLOSED') && targetStatus === 'OPEN') {
    if (!reopen) {
      return {
        ok: false,
        statusCode: 400,
        code: 'REOPEN_REQUIRED',
        message: `Reopening a ${currentStatus} ticket requires explicit reopen=true`,
      };
    }
    if (currentStatus === 'CLOSED' && actorRole !== 'ADMIN' && actorRole !== 'SUPER_ADMIN') {
      return {
        ok: false,
        statusCode: 403,
        code: 'FORBIDDEN_REOPEN',
        message: 'Only an admin may reopen a closed ticket',
      };
    }
  }

  return { ok: true, idempotent: false };
}
