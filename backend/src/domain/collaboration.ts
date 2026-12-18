import type { UserRole } from './ticketStateMachine.ts';

export interface StaffMember {
  id: string;
  role: UserRole;
  organizationId: string | null;
}

export interface HandoffTicket {
  id: string;
  organizationId: string;
  assignedToId: string | null;
  version: number;
  isDeleted: boolean;
}

export interface HandoffRecord {
  id: string;
  ticketId: string;
  organizationId: string;
  fromUserId: string;
  toAgentId: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED';
  ticketVersionAtProposal: number;
}

const STAFF_ROLES: ReadonlySet<UserRole> = new Set(['AGENT', 'ADMIN', 'SUPER_ADMIN']);

export function validateInternalNotePolicy(input: {
  actor: StaffMember;
  ticket: HandoffTicket | null;
  mentionedUsers: readonly StaffMember[];
  requestedMentionIds: readonly string[];
}): { ok: true } | { ok: false; statusCode: number; message: string } {
  const { actor, ticket, mentionedUsers, requestedMentionIds } = input;

  if (!STAFF_ROLES.has(actor.role)) {
    return { ok: false, statusCode: 403, message: 'Requesters cannot post internal notes' };
  }
  if (!ticket || ticket.isDeleted) {
    return { ok: false, statusCode: 404, message: 'Ticket not found' };
  }
  if (actor.role !== 'SUPER_ADMIN' && actor.organizationId !== ticket.organizationId) {
    return { ok: false, statusCode: 404, message: 'Ticket not found' };
  }

  const foundById = new Map(mentionedUsers.map((u) => [u.id, u]));
  for (const mentionId of requestedMentionIds) {
    const target = foundById.get(mentionId);
    if (!target || target.organizationId !== ticket.organizationId || !STAFF_ROLES.has(target.role)) {
      return {
        ok: false,
        statusCode: 400,
        message: 'Mentioned user must be active staff in the same organization',
      };
    }
  }

  return { ok: true };
}

export function validateHandoffProposal(input: {
  actor: StaffMember;
  ticket: HandoffTicket | null;
  targetAgent: StaffMember | null;
  hasPendingHandoff: boolean;
  expectedVersion?: number;
}): { ok: true } | { ok: false; statusCode: number; message: string } {
  const { actor, ticket, targetAgent, hasPendingHandoff, expectedVersion } = input;

  if (!STAFF_ROLES.has(actor.role)) {
    return { ok: false, statusCode: 403, message: 'Only staff may propose handoffs' };
  }
  if (!ticket || ticket.isDeleted) {
    return { ok: false, statusCode: 404, message: 'Ticket not found' };
  }
  if (actor.role !== 'SUPER_ADMIN' && actor.organizationId !== ticket.organizationId) {
    return { ok: false, statusCode: 404, message: 'Ticket not found' };
  }

  const isAssignee = ticket.assignedToId === actor.id;
  const isAdmin = actor.role === 'ADMIN' || actor.role === 'SUPER_ADMIN';
  if (!isAssignee && !isAdmin) {
    return { ok: false, statusCode: 403, message: 'Only the current assignee or tenant admin may propose a handoff' };
  }

  if (expectedVersion !== undefined && ticket.version !== expectedVersion) {
    return { ok: false, statusCode: 409, message: 'Ticket version conflict; reload and retry' };
  }

  if (hasPendingHandoff) {
    return { ok: false, statusCode: 409, message: 'A pending handoff already exists for this ticket' };
  }

  if (!targetAgent || targetAgent.organizationId !== ticket.organizationId || targetAgent.role !== 'AGENT') {
    return { ok: false, statusCode: 400, message: 'Handoff target must be an active agent in the same organization' };
  }

  return { ok: true };
}

export function validateHandoffDecision(input: {
  actor: StaffMember;
  handoff: HandoffRecord | null;
  ticket: HandoffTicket | null;
}): { ok: true; replay: boolean } | { ok: false; statusCode: number; message: string } {
  const { actor, handoff, ticket } = input;

  if (!handoff || !ticket || ticket.isDeleted) {
    return { ok: false, statusCode: 404, message: 'Handoff not found' };
  }
  if (actor.organizationId !== handoff.organizationId || actor.role !== 'AGENT') {
    return { ok: false, statusCode: 403, message: 'Revoked or non-agent user cannot decide handoff' };
  }
  if (handoff.toAgentId !== actor.id) {
    return { ok: false, statusCode: 403, message: 'Only the target agent may decide this handoff' };
  }

  if (handoff.status === 'ACCEPTED' || handoff.status === 'DECLINED') {
    return { ok: true, replay: true };
  }

  if (handoff.status !== 'PENDING') {
    return { ok: false, statusCode: 409, message: 'Handoff is no longer pending' };
  }

  if (ticket.version !== handoff.ticketVersionAtProposal) {
    return { ok: false, statusCode: 409, message: 'Ticket was modified concurrently; handoff is stale' };
  }

  return { ok: true, replay: false };
}
