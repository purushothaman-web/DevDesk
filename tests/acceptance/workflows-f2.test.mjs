import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateInternalNotePolicy,
  validateHandoffProposal,
  validateHandoffDecision,
} from '../../backend/src/domain/collaboration.ts';
import { roleMiddleware } from '../../backend/src/middleware/role.middleware.js';

test('[FLOW2] races handoff acceptance against reassignment, replays duplicate decision, blocks revoked agent and requester', () => {
  const actorAgent2 = { id: 'agent-2', role: 'AGENT', organizationId: 'org-a' };
  const pendingHandoff = {
    id: 'ho-1',
    ticketId: 't-1',
    organizationId: 'org-a',
    fromUserId: 'agent-1',
    toAgentId: 'agent-2',
    status: 'PENDING',
    ticketVersionAtProposal: 3,
  };

  // Ticket was reassigned concurrently (version bumped to 4)
  const staleTicket = {
    id: 't-1',
    organizationId: 'org-a',
    assignedToId: 'agent-3',
    version: 4,
    isDeleted: false,
  };
  const raceLoss = validateHandoffDecision({
    actor: actorAgent2,
    handoff: pendingHandoff,
    ticket: staleTicket,
  });
  assert.equal(raceLoss.ok, false);
  assert.equal(raceLoss.statusCode, 409);

  // Duplicate decision on already-accepted handoff replays result
  const acceptedHandoff = { ...pendingHandoff, status: 'ACCEPTED' };
  const currentTicket = { ...staleTicket, version: 4, assignedToId: 'agent-2' };
  const replay = validateHandoffDecision({
    actor: actorAgent2,
    handoff: acceptedHandoff,
    ticket: currentTicket,
  });
  assert.equal(replay.ok, true);
  assert.equal(replay.replay, true);

  // Revoked/demoted agent (role USER) cannot accept
  const revoked = validateHandoffDecision({
    actor: { id: 'agent-2', role: 'USER', organizationId: 'org-a' },
    handoff: pendingHandoff,
    ticket: { ...staleTicket, version: 3 },
  });
  assert.equal(revoked.ok, false);
  assert.equal(revoked.statusCode, 403);

  // Requester (USER) cannot propose handoff or access staff-only note/handoff endpoints
  const requesterPropose = validateHandoffProposal({
    actor: { id: 'user-1', role: 'USER', organizationId: 'org-a' },
    ticket: { ...staleTicket, version: 3 },
    targetAgent: actorAgent2,
    hasPendingHandoff: false,
  });
  assert.equal(requesterPropose.ok, false);
  assert.equal(requesterPropose.statusCode, 403);

  let status = 200;
  roleMiddleware(['ADMIN', 'AGENT', 'SUPER_ADMIN'])(
    { user: { role: 'USER' } },
    {
      status(c) {
        status = c;
        return { json: () => {} };
      },
    },
    () => {}
  );
  assert.equal(status, 403);
});

test('[SPEC2] rejects foreign mention and revoked recipient while isolating private notes from requesters', () => {
  const ticketA = {
    id: 't-a',
    organizationId: 'org-a',
    assignedToId: 'agent-a1',
    version: 1,
    isDeleted: false,
  };
  const authorA = { id: 'agent-a1', role: 'AGENT', organizationId: 'org-a' };

  // Foreign mention (org-b) rejected
  const foreignMention = validateInternalNotePolicy({
    actor: authorA,
    ticket: ticketA,
    mentionedUsers: [{ id: 'agent-b1', role: 'AGENT', organizationId: 'org-b' }],
    requestedMentionIds: ['agent-b1'],
  });
  assert.equal(foreignMention.ok, false);
  assert.equal(foreignMention.statusCode, 400);

  // Revoked/demoted recipient (role USER) rejected
  const revokedMention = validateInternalNotePolicy({
    actor: authorA,
    ticket: ticketA,
    mentionedUsers: [{ id: 'demoted-a', role: 'USER', organizationId: 'org-a' }],
    requestedMentionIds: ['demoted-a'],
  });
  assert.equal(revokedMention.ok, false);
  assert.equal(revokedMention.statusCode, 400);

  // Same-tenant active staff mention succeeds
  const validMention = validateInternalNotePolicy({
    actor: authorA,
    ticket: ticketA,
    mentionedUsers: [{ id: 'agent-a2', role: 'AGENT', organizationId: 'org-a' }],
    requestedMentionIds: ['agent-a2'],
  });
  assert.equal(validMention.ok, true);

  // Requester denied posting internal notes
  const requesterNote = validateInternalNotePolicy({
    actor: { id: 'user-a', role: 'USER', organizationId: 'org-a' },
    ticket: ticketA,
    mentionedUsers: [],
    requestedMentionIds: [],
  });
  assert.equal(requesterNote.ok, false);
  assert.equal(requesterNote.statusCode, 403);
});
