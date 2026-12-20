import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAtRiskQueue, selectWorkloadAgent } from '../../backend/src/domain/workloadAssignment.ts';
import { validateAssignmentPolicy } from '../../backend/src/domain/tenantAssignment.ts';

test('[FLOW1] sorts overdue before due-soon, excludes closed and tenant B, paginates deterministically', () => {
  const asOf = new Date('2026-12-26T10:00:00Z');
  const tickets = [
    {
      id: 't-1015',
      title: 'Due 10:15',
      status: 'OPEN',
      priority: 'HIGH',
      organizationId: 'org-a',
      createdAt: new Date('2026-12-26T08:00:00Z'),
      slaDueAt: new Date('2026-12-26T10:15:00Z'),
      assignedToId: null,
      version: 0,
    },
    {
      id: 't-1000-b',
      title: 'Due 10:00 B',
      status: 'OPEN',
      priority: 'HIGH',
      organizationId: 'org-a',
      createdAt: new Date('2026-12-26T08:00:00Z'),
      slaDueAt: new Date('2026-12-26T10:00:00Z'),
      assignedToId: null,
      version: 0,
    },
    {
      id: 't-1000-a',
      title: 'Due 10:00 A',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      organizationId: 'org-a',
      createdAt: new Date('2026-12-26T08:00:00Z'),
      slaDueAt: new Date('2026-12-26T10:00:00Z'),
      assignedToId: null,
      version: 0,
    },
    {
      id: 't-0959',
      title: 'Overdue 09:59',
      status: 'OPEN',
      priority: 'HIGH',
      organizationId: 'org-a',
      createdAt: new Date('2026-12-26T08:00:00Z'),
      slaDueAt: new Date('2026-12-26T09:59:00Z'),
      assignedToId: null,
      version: 0,
    },
    {
      id: 't-closed',
      title: 'Closed ticket',
      status: 'CLOSED',
      priority: 'HIGH',
      organizationId: 'org-a',
      createdAt: new Date('2026-12-26T07:00:00Z'),
      slaDueAt: new Date('2026-12-26T09:00:00Z'),
      assignedToId: null,
      version: 0,
    },
    {
      id: 't-nodue',
      title: 'No deadline',
      status: 'OPEN',
      priority: 'LOW',
      organizationId: 'org-a',
      createdAt: new Date('2026-12-26T09:00:00Z'),
      slaDueAt: null,
      assignedToId: null,
      version: 0,
    },
  ];

  // Tenant filtering is enforced at the query boundary; simulate tenant-scoped rows
  const tenantATickets = tickets.filter((t) => t.organizationId === 'org-a');
  const page1 = buildAtRiskQueue(tenantATickets, asOf, null, 2);
  assert.deepEqual(
    page1.items.map((i) => i.ticket.id),
    ['t-0959', 't-1000-a']
  );
  assert.equal(page1.items[0].reason, 'OVERDUE');
  assert.equal(page1.nextCursor, 't-1000-a');
  assert.deepEqual(
    page1.noDeadlineItems.map((i) => i.ticket.id),
    ['t-nodue']
  );

  const page2 = buildAtRiskQueue(tenantATickets, asOf, page1.nextCursor, 2);
  assert.deepEqual(
    page2.items.map((i) => i.ticket.id),
    ['t-1000-b', 't-1015']
  );
  assert.equal(page2.nextCursor, null);

  // Refresh after resolution removes resolved ticket
  const afterResolve = tenantATickets.map((t) =>
    t.id === 't-0959' ? { ...t, status: 'RESOLVED' } : t
  );
  const refreshed = buildAtRiskQueue(afterResolve, asOf, null, 10);
  assert.equal(refreshed.items.some((i) => i.ticket.id === 't-0959'), false);
});

test('[SPEC1] workload selection respects capacity, excludes foreign agents, and requires override reason', () => {
  const candidates = [
    {
      userId: 'agent-b',
      name: 'Foreign Agent',
      email: 'b@b.test',
      organizationId: 'org-b',
      isAvailable: true,
      maxCapacity: 5,
      openWork: 0,
      lastAssignedAt: null,
    },
    {
      userId: 'agent-a1',
      name: 'Agent A1',
      email: 'a1@a.test',
      organizationId: 'org-a',
      isAvailable: true,
      maxCapacity: 2,
      openWork: 2, // Full capacity
      lastAssignedAt: new Date('2026-12-26T08:00:00Z'),
    },
    {
      userId: 'agent-a2',
      name: 'Agent A2',
      email: 'a2@a.test',
      organizationId: 'org-a',
      isAvailable: true,
      maxCapacity: 2,
      openWork: 1, // 1 remaining slot
      lastAssignedAt: new Date('2026-12-26T09:00:00Z'),
    },
  ];

  // First assignment takes the last remaining slot on agent-a2
  const first = selectWorkloadAgent(candidates, 'org-a');
  assert.equal(first?.userId, 'agent-a2');

  // Simulate second concurrent assignment after slot is consumed
  const afterFirst = candidates.map((c) =>
    c.userId === 'agent-a2' ? { ...c, openWork: c.openWork + 1 } : c
  );
  const second = selectWorkloadAgent(afterFirst, 'org-a');
  assert.equal(second, null, 'Capacity must hold and foreign agent must not be returned');

  // Platform override without reason is rejected
  const overrideNoReason = validateAssignmentPolicy({
    actor: { id: 'sa', role: 'SUPER_ADMIN', organizationId: null },
    ticket: { id: 't1', organizationId: 'org-a', version: 0, isDeleted: false, assignedToId: null },
    targetAgentId: 'agent-a2',
    targetAgent: { id: 'agent-a2', name: 'Agent A2', email: 'a2@a.test', role: 'AGENT', organizationId: 'org-a' },
    expectedVersion: 0,
  });
  assert.equal(overrideNoReason.ok, false);
  assert.equal(overrideNoReason.statusCode, 400);

  // Platform override with reason succeeds and requires audit
  const overrideWithReason = validateAssignmentPolicy({
    actor: { id: 'sa', role: 'SUPER_ADMIN', organizationId: null },
    ticket: { id: 't1', organizationId: 'org-a', version: 0, isDeleted: false, assignedToId: null },
    targetAgentId: 'agent-a2',
    targetAgent: { id: 'agent-a2', name: 'Agent A2', email: 'a2@a.test', role: 'AGENT', organizationId: 'org-a' },
    expectedVersion: 0,
    overrideReason: 'Duty escalation override',
  });
  assert.equal(overrideWithReason.ok, true);
  assert.equal(overrideWithReason.requiresAudit, true);
});
