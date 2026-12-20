import test from 'node:test';
import assert from 'node:assert/strict';
import { runSlaBreachSweep } from '../../backend/src/services/sla.service.js';
import { validateStatusTransition } from '../../backend/src/domain/ticketStateMachine.ts';
import { validateAssignmentPolicy } from '../../backend/src/domain/tenantAssignment.ts';
import { planLegacyTenantBackfill } from '../../backend/src/domain/tenantMigration.ts';
import { createAuthMiddleware } from '../../backend/src/middleware/auth.middleware.js';
import { roleMiddleware } from '../../backend/src/middleware/role.middleware.js';
import { updateStatusSchema } from '../../backend/src/validators/status.schema.js';
import { assignTicketSchema } from '../../backend/src/validators/assign.schema.js';
import { generateToken } from '../../backend/src/utils/jwt.js';

function createInMemorySlaDb({ tickets = [] } = {}) {
  const state = {
    tickets: tickets.map((t) => ({ ...t })),
    deliveries: [],
    activityLogs: [],
  };

  const db = {
    state,
    ticket: {
      findMany: async ({ where }) =>
        state.tickets.filter(
          (t) =>
            t.isDeleted === where.isDeleted &&
            where.status.in.includes(t.status) &&
            t.slaDueAt &&
            t.slaDueAt < where.slaDueAt.lt &&
            t.slaBreachNotifiedAt === null
        ),
      findFirst: async ({ where }) =>
        state.tickets.find(
          (t) =>
            t.id === where.id &&
            t.organizationId === where.organizationId &&
            t.isDeleted === where.isDeleted &&
            where.status.in.includes(t.status)
        ) || null,
      update: async ({ where, data }) => {
        const t = state.tickets.find((x) => x.id === where.id);
        Object.assign(t, data);
        return t;
      },
    },
    slaDelivery: {
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const d of state.deliveries) {
          if (where.id && d.id !== where.id) continue;
          if (where.status?.in && !where.status.in.includes(d.status)) continue;
          if (where.OR) {
            const nowLt = where.OR.find((c) => c.leasedUntil?.lt)?.leasedUntil.lt;
            const leaseOk = d.leasedUntil === null || (nowLt && d.leasedUntil < nowLt);
            if (!leaseOk) continue;
          }
          if (where.ticket?.OR) {
            const t = state.tickets.find((x) => x.id === d.ticketId);
            const matchesTicket =
              t && (t.isDeleted || !where.ticket.OR[1].status.notIn.includes(t.status));
            if (!matchesTicket) continue;
          }
          Object.assign(d, data);
          count++;
        }
        return { count };
      },
      upsert: async ({ where, create }) => {
        const existing = state.deliveries.find(
          (d) =>
            d.ticketId === where.ticketId_dueAt.ticketId &&
            d.dueAt.getTime() === where.ticketId_dueAt.dueAt.getTime()
        );
        if (existing) return existing;
        const row = {
          id: `del-${state.deliveries.length + 1}`,
          attempts: 0,
          leasedUntil: null,
          leaseOwner: null,
          lastError: null,
          acceptedAt: null,
          nextRetryAt: null,
          createdAt: new Date(),
          ...create,
        };
        state.deliveries.push(row);
        return row;
      },
      findMany: async ({ where }) =>
        state.deliveries.filter((d) => {
          if (where.status?.in && !where.status.in.includes(d.status)) return false;
          if (where.attempts?.lt !== undefined && !(d.attempts < where.attempts.lt)) return false;
          const nowLt = where.OR?.find((c) => c.leasedUntil?.lt)?.leasedUntil.lt;
          if (nowLt && !(d.leasedUntil === null || d.leasedUntil < nowLt)) return false;
          const retryLte = where.AND?.[0]?.OR?.find((c) => c.nextRetryAt?.lte)?.nextRetryAt.lte;
          if (retryLte && !(d.nextRetryAt === null || d.nextRetryAt <= retryLte)) return false;
          return true;
        }),
      update: async ({ where, data }) => {
        const d = state.deliveries.find((x) => x.id === where.id);
        Object.assign(d, data);
        return d;
      },
    },
    activityLog: {
      create: async ({ data }) => {
        const log = { id: `log-${state.activityLogs.length + 1}`, ...data };
        state.activityLogs.push(log);
        return log;
      },
    },
    $transaction: async (fn) => fn(db),
  };

  return db;
}

test('[R1] rejects transport failure without early sent marker, then accepts on retry', async () => {
  const due = new Date('2026-12-26T09:00:00Z');
  const t1 = new Date('2026-12-26T10:00:00Z');
  const db = createInMemorySlaDb({
    tickets: [
      {
        id: 't-1',
        title: 'Overdue ticket',
        organizationId: 'org-a',
        status: 'OPEN',
        isDeleted: false,
        slaDueAt: due,
        slaBreachNotifiedAt: null,
        user: { id: 'u-1', name: 'Alice', email: 'alice@a.test' },
      },
      {
        id: 't-closed',
        title: 'Closed ticket',
        organizationId: 'org-a',
        status: 'CLOSED',
        isDeleted: false,
        slaDueAt: due,
        slaBreachNotifiedAt: null,
        user: { id: 'u-1', name: 'Alice', email: 'alice@a.test' },
      },
    ],
  });

  // Sweep 1: transport rejects with 550
  let sentCalls = 0;
  const accepted1 = await runSlaBreachSweep({
    db,
    now: t1,
    leaseOwner: 'sweep-1',
    sendSlaBreachEmail: async () => {
      sentCalls++;
      const err = new Error('Mailbox unavailable');
      err.code = 'EENVELOPE';
      throw err;
    },
  });

  assert.equal(accepted1, 0);
  assert.equal(sentCalls, 1, 'Closed ticket must send nothing');
  assert.equal(db.state.tickets[0].slaBreachNotifiedAt, null, 'No early sent marker on failure');
  assert.equal(db.state.deliveries[0].status, 'FAILED');
  assert.equal(db.state.deliveries[0].attempts, 1);
  assert.equal(db.state.activityLogs.length, 0);

  // Sweep 2 before backoff expires: should not claim yet
  const tBeforeBackoff = new Date(t1.getTime() + 5_000);
  const acceptedEarly = await runSlaBreachSweep({
    db,
    now: tBeforeBackoff,
    leaseOwner: 'sweep-2',
    sendSlaBreachEmail: async () => {
      sentCalls++;
    },
  });
  assert.equal(acceptedEarly, 0);
  assert.equal(sentCalls, 1);

  // Sweep 3 after backoff expires: concurrent sweeps, only one claims & sends
  const tAfterBackoff = new Date(t1.getTime() + 60_000);
  const [resA, resB] = await Promise.all([
    runSlaBreachSweep({
      db,
      now: tAfterBackoff,
      leaseOwner: 'sweep-a',
      sendSlaBreachEmail: async () => {
        sentCalls++;
      },
    }),
    runSlaBreachSweep({
      db,
      now: tAfterBackoff,
      leaseOwner: 'sweep-b',
      sendSlaBreachEmail: async () => {
        sentCalls++;
      },
    }),
  ]);

  assert.equal(resA + resB, 1, 'Exactly one sweep accepts');
  assert.equal(sentCalls, 2);
  assert.equal(db.state.deliveries[0].status, 'ACCEPTED');
  assert.ok(db.state.tickets[0].slaBreachNotifiedAt instanceof Date);
  assert.equal(db.state.activityLogs.length, 1);
});

test('[R1] quarantines ambiguous timeout as UNCERTAIN and blocks auto retry', async () => {
  const db = createInMemorySlaDb({
    tickets: [
      {
        id: 't-timeout',
        title: 'Timeout ticket',
        organizationId: 'org-a',
        status: 'OPEN',
        isDeleted: false,
        slaDueAt: new Date('2026-12-26T09:00:00Z'),
        slaBreachNotifiedAt: null,
        user: { id: 'u-1', name: 'Alice', email: 'alice@a.test' },
      },
    ],
  });

  await runSlaBreachSweep({
    db,
    now: new Date('2026-12-26T10:00:00Z'),
    sendSlaBreachEmail: async () => {
      const err = new Error('Socket timed out');
      err.code = 'ETIMEDOUT';
      throw err;
    },
  });

  assert.equal(db.state.deliveries[0].status, 'UNCERTAIN');

  let retried = false;
  await runSlaBreachSweep({
    db,
    now: new Date('2026-12-26T12:00:00Z'),
    sendSlaBreachEmail: async () => {
      retried = true;
    },
  });
  assert.equal(retried, false, 'UNCERTAIN delivery must not be auto-retried');
});

test('[R2] enforces same-tenant assignment across roles, version conflicts, and demotion', async () => {
  const ticketA = {
    id: 'ticket-a',
    organizationId: 'org-a',
    version: 2,
    isDeleted: false,
    assignedToId: null,
  };
  const agentA = { id: 'agent-a', name: 'Agent A', email: 'a@a.test', role: 'AGENT', organizationId: 'org-a' };
  const agentB = { id: 'agent-b', name: 'Agent B', email: 'b@b.test', role: 'AGENT', organizationId: 'org-b' };

  // Foreign agent rejected even for SUPER_ADMIN
  const crossTenant = validateAssignmentPolicy({
    actor: { id: 'sa', role: 'SUPER_ADMIN', organizationId: null },
    ticket: ticketA,
    targetAgentId: agentB.id,
    targetAgent: agentB,
    expectedVersion: 2,
    overrideReason: 'Escalation test',
  });
  assert.equal(crossTenant.ok, false);
  assert.equal(crossTenant.statusCode, 404);

  // Stale version returns 409
  const stale = validateAssignmentPolicy({
    actor: { id: 'admin-a', role: 'ADMIN', organizationId: 'org-a' },
    ticket: ticketA,
    targetAgentId: agentA.id,
    targetAgent: agentA,
    expectedVersion: 1,
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.statusCode, 409);

  // Same-tenant agent succeeds for ADMIN
  const valid = validateAssignmentPolicy({
    actor: { id: 'admin-a', role: 'ADMIN', organizationId: 'org-a' },
    ticket: ticketA,
    targetAgentId: agentA.id,
    targetAgent: agentA,
    expectedVersion: 2,
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.action, 'ASSIGN');

  // Old JWT after demotion sees live USER role from DB
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key';
  const oldAgentToken = generateToken({ id: 'u-demoted', email: 'd@a.test', role: 'AGENT', organizationId: 'org-a' });
  const mockDb = {
    user: {
      findUnique: async () => ({ id: 'u-demoted', email: 'd@a.test', role: 'USER', organizationId: 'org-a' }),
    },
  };
  const mw = createAuthMiddleware(mockDb);
  const req = { headers: { authorization: `Bearer ${oldAgentToken}` } };
  let nextCalled = false;
  const res = { status: () => ({ json: () => {} }) };
  await mw(req, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.equal(req.user.role, 'USER', 'authMiddleware must attach live DB role, not stale JWT role');

  let roleStatus = 200;
  const roleRes = {
    status(code) {
      roleStatus = code;
      return { json: () => {} };
    },
  };
  roleMiddleware(['ADMIN', 'AGENT'])(req, roleRes, () => {});
  assert.equal(roleStatus, 403, 'Demoted user must be denied staff endpoint');
});

test('[R3] enforces state machine transitions, idempotency, and requester denial', () => {
  const userDenied = validateStatusTransition({
    currentStatus: 'OPEN',
    targetStatus: 'IN_PROGRESS',
    actorRole: 'USER',
  });
  assert.equal(userDenied.ok, false);
  assert.equal(userDenied.statusCode, 403);

  const replay = validateStatusTransition({
    currentStatus: 'IN_PROGRESS',
    targetStatus: 'IN_PROGRESS',
    actorRole: 'AGENT',
  });
  assert.equal(replay.ok, true);
  assert.equal(replay.idempotent, true);

  const closedWithoutReopen = validateStatusTransition({
    currentStatus: 'CLOSED',
    targetStatus: 'OPEN',
    actorRole: 'ADMIN',
    reopen: false,
  });
  assert.equal(closedWithoutReopen.ok, false);
  assert.equal(closedWithoutReopen.statusCode, 400);

  const closedReopenByAgent = validateStatusTransition({
    currentStatus: 'CLOSED',
    targetStatus: 'OPEN',
    actorRole: 'AGENT',
    reopen: true,
  });
  assert.equal(closedReopenByAgent.ok, false);
  assert.equal(closedReopenByAgent.statusCode, 403);

  const closedReopenByAdmin = validateStatusTransition({
    currentStatus: 'CLOSED',
    targetStatus: 'OPEN',
    actorRole: 'ADMIN',
    reopen: true,
  });
  assert.equal(closedReopenByAdmin.ok, true);
  assert.equal(closedReopenByAdmin.idempotent, false);
});

test('[R4] blocks legacy tenant cutover when unmapped owner exists and passes after reconciliation', () => {
  const tickets = [
    { id: 't1', userId: 'u1' },
    { id: 't2', userId: 'u-orphan' },
  ];
  const usersWithOrphan = [{ id: 'u1', organizationId: 'org-a' }];

  const blocked = planLegacyTenantBackfill(tickets, usersWithOrphan);
  assert.equal(blocked.canCutover, false);
  assert.equal(blocked.unresolvedCount, 1);
  assert.equal(blocked.quarantined[0].reason, 'ORPHAN_OWNER');

  const usersResolved = [
    { id: 'u1', organizationId: 'org-a' },
    { id: 'u-orphan', organizationId: 'org-a' },
  ];
  const ready = planLegacyTenantBackfill(tickets, usersResolved);
  assert.equal(ready.canCutover, true);
  assert.equal(ready.resolvedCount, ready.totalTickets);
  assert.equal(ready.unresolvedCount, 0);
});

test('[QA1] rejects empty, malformed, and boundary inputs before I/O', () => {
  assert.equal(updateStatusSchema.safeParse({}).success, false);
  assert.equal(updateStatusSchema.safeParse({ status: 'UNKNOWN' }).success, false);
  assert.equal(updateStatusSchema.safeParse({ status: 'OPEN', expectedVersion: -1 }).success, false);
  assert.equal(updateStatusSchema.safeParse({ status: 'IN_PROGRESS', expectedVersion: 0 }).success, true);

  assert.equal(assignTicketSchema.safeParse({ assignedToId: 'not-a-uuid' }).success, false);
  assert.equal(assignTicketSchema.safeParse({ assignedToId: null, reason: 'ab' }).success, false);
  assert.equal(assignTicketSchema.safeParse({ assignedToId: null }).success, true);
});

test('[QA2] denies anonymous requests without side effects', async () => {
  const mw = createAuthMiddleware({});
  let status = 200;
  let body = null;
  let nextCalled = false;
  const res = {
    status(code) {
      status = code;
      return {
        json(payload) {
          body = payload;
        },
      };
    },
  };

  await mw({ headers: {} }, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(status, 401);
  assert.equal(body.error, 'No token provided');
});
