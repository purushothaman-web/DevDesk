import test from 'node:test';
import assert from 'node:assert/strict';
import {
  convergeQueueChanges,
  formatSseFrame,
  isCursorExpired,
} from '../../backend/src/domain/liveQueue.ts';
import { createAuthMiddleware } from '../../backend/src/middleware/auth.middleware.js';
import { roleMiddleware } from '../../backend/src/middleware/role.middleware.js';
import { generateToken } from '../../backend/src/utils/jwt.js';

test('[FLOW3] converges disconnected changes to latest owner with zero duplicates and cuts off demoted agent', async () => {
  const initialRows = [
    { id: 't-1', version: 1, assignedToId: 'agent-1', status: 'OPEN' },
  ];

  // Two changes happen while disconnected: assigned to agent-2 (v2), then agent-3 (v3)
  const events = [
    { seq: 10, ticketId: 't-1', organizationId: 'org-a', eventType: 'ASSIGNED', ticketVersion: 2, assignedToId: 'agent-2', status: 'OPEN' },
    { seq: 11, ticketId: 't-1', organizationId: 'org-a', eventType: 'ASSIGNED', ticketVersion: 3, assignedToId: 'agent-3', status: 'IN_PROGRESS' },
  ];

  const firstPass = convergeQueueChanges(initialRows, events, 9);
  assert.equal(firstPass.rows.length, 1, 'No duplicate row');
  assert.equal(firstPass.rows[0].assignedToId, 'agent-3');
  assert.equal(firstPass.rows[0].version, 3);
  assert.equal(firstPass.nextCursor, 11);

  // Replay of events <= cursor 11 is deduplicated
  const replayed = convergeQueueChanges(firstPass.rows, events, firstPass.nextCursor);
  assert.equal(replayed.rows.length, 1);
  assert.equal(replayed.rows[0].assignedToId, 'agent-3');
  assert.equal(replayed.nextCursor, 11);

  // Demoted agent receives no further data
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key';
  const token = generateToken({ id: 'demoted-agent', email: 'd@a.test', role: 'AGENT', organizationId: 'org-a' });
  const mw = createAuthMiddleware({
    user: { findUnique: async () => ({ id: 'demoted-agent', email: 'd@a.test', role: 'USER', organizationId: 'org-a' }) },
  });
  const req = { headers: { authorization: `Bearer ${token}` } };
  await mw(req, { status: () => ({ json: () => {} }) }, () => {});
  let roleStatus = 200;
  roleMiddleware(['ADMIN', 'AGENT', 'SUPER_ADMIN'])(
    req,
    {
      status(c) {
        roleStatus = c;
        return { json: () => {} };
      },
    },
    () => {}
  );
  assert.equal(roleStatus, 403, 'Demoted agent must receive 403 on changes/events endpoints');
});

test('[SPEC3] formats SSE Last-Event-ID frames, detects expired cursors, and deduplicates replayed events', () => {
  const frame = formatSseFrame({
    id: 42,
    event: 'ticket-change',
    data: { ticketId: 't-1', ticketVersion: 4 },
  });
  assert.match(frame, /^id: 42\nevent: ticket-change\ndata: /);

  assert.equal(isCursorExpired(5, 10), true, 'Cursor older than retained window triggers snapshot');
  assert.equal(isCursorExpired(9, 10), false, 'Cursor contiguous with retained window does not expire');

  // Reconnect replay: Last-Event-ID=10 replays seq 10 and delivers seq 11; queue converges once
  const rows = [{ id: 't-1', version: 2, assignedToId: 'agent-2', status: 'OPEN' }];
  const replayBatch = [
    { seq: 10, ticketId: 't-1', organizationId: 'org-a', eventType: 'ASSIGNED', ticketVersion: 2, assignedToId: 'agent-2', status: 'OPEN' },
    { seq: 11, ticketId: 't-1', organizationId: 'org-a', eventType: 'STATUS_CHANGED', ticketVersion: 3, assignedToId: 'agent-2', status: 'IN_PROGRESS' },
  ];
  const converged = convergeQueueChanges(rows, replayBatch, 10);
  assert.equal(converged.rows.length, 1);
  assert.equal(converged.rows[0].status, 'IN_PROGRESS');
  assert.equal(converged.rows[0].version, 3);
  assert.equal(converged.nextCursor, 11);
});
