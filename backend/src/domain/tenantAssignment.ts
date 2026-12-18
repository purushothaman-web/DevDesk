import type { UserRole } from './ticketStateMachine.ts';

export interface AssignmentActor {
  id: string;
  role: UserRole;
  organizationId: string | null;
}

export interface AssignmentTicket {
  id: string;
  organizationId: string;
  version: number;
  isDeleted: boolean;
  assignedToId: string | null;
}

export interface AssignmentTargetAgent {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  organizationId: string | null;
}

export interface AssignmentValidationInput {
  actor: AssignmentActor;
  ticket: AssignmentTicket | null;
  targetAgentId: string | null;
  targetAgent: AssignmentTargetAgent | null;
  expectedVersion?: number;
  overrideReason?: string;
}

export type AssignmentValidationResult =
  | { ok: true; action: 'ASSIGN' | 'UNASSIGN'; requiresAudit: boolean }
  | { ok: false; statusCode: number; code: string; message: string };

const ASSIGN_ROLES: ReadonlySet<UserRole> = new Set(['AGENT', 'ADMIN', 'SUPER_ADMIN']);

/**
 * Enforces strict same-tenant assignment, live AGENT status, optimistic version,
 * and mandatory audit reason for platform overrides.
 */
export function validateAssignmentPolicy(
  input: AssignmentValidationInput
): AssignmentValidationResult {
  const { actor, ticket, targetAgentId, targetAgent, expectedVersion, overrideReason } = input;

  if (!ASSIGN_ROLES.has(actor.role)) {
    return {
      ok: false,
      statusCode: 403,
      code: 'FORBIDDEN_ASSIGNMENT',
      message: 'Only staff members may assign tickets',
    };
  }

  if (!ticket || ticket.isDeleted) {
    return {
      ok: false,
      statusCode: 404,
      code: 'TICKET_NOT_FOUND',
      message: 'Ticket not found',
    };
  }

  const isPlatformActor = actor.role === 'SUPER_ADMIN';
  if (!isPlatformActor && actor.organizationId !== ticket.organizationId) {
    return {
      ok: false,
      statusCode: 404,
      code: 'TICKET_NOT_FOUND',
      message: 'Ticket not found',
    };
  }

  if (isPlatformActor && actor.organizationId !== ticket.organizationId) {
    if (!overrideReason || overrideReason.trim().length < 3) {
      return {
        ok: false,
        statusCode: 400,
        code: 'OVERRIDE_REASON_REQUIRED',
        message: 'Platform override requires a reason of at least 3 characters',
      };
    }
  }

  if (expectedVersion !== undefined && ticket.version !== expectedVersion) {
    return {
      ok: false,
      statusCode: 409,
      code: 'VERSION_CONFLICT',
      message: 'Ticket was modified concurrently; reload and retry',
    };
  }

  if (targetAgentId === null) {
    return {
      ok: true,
      action: 'UNASSIGN',
      requiresAudit: isPlatformActor && actor.organizationId !== ticket.organizationId,
    };
  }

  if (!targetAgent || targetAgent.organizationId !== ticket.organizationId) {
    return {
      ok: false,
      statusCode: 404,
      code: 'AGENT_NOT_FOUND',
      message: 'Target agent not found in ticket organization',
    };
  }

  if (targetAgent.role !== 'AGENT') {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_AGENT_ROLE',
      message: 'Target user is not an active agent',
    };
  }

  return {
    ok: true,
    action: 'ASSIGN',
    requiresAudit: isPlatformActor && actor.organizationId !== ticket.organizationId,
  };
}
