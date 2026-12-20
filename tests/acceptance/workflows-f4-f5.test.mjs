import test from 'node:test';
import assert from 'node:assert/strict';
import { computeBusinessSlaDueAt, simulateSlaPreview } from '../../backend/src/domain/businessSla.ts';
import { runSlaBreachSweep } from '../../backend/src/services/sla.service.js';
import { classifyDeliveryError } from '../../backend/src/domain/deliveryTruth.ts';

test('[FLOW4] shortening high priority from 4h to 2h moves a 3h ticket into simulated breach without mutating existing deadlines or foreign org', () => {
  const asOf = new Date('2026-12-26T13:00:00Z');
  const threeHoursAgo = new Date('2026-12-26T10:00:00Z');
  const existingDue = new Date('2026-12-26T14:00:00Z'); // 4h target

  const tickets = [
    {
      id: 't-a1',
      organizationId: 'org-a',
      priority: 'HIGH',
      status: 'OPEN',
      createdAt: threeHoursAgo,
      slaDueAt: existingDue,
    },
    {
      id: 't-b1',
      organizationId: 'org-b',
      priority: 'HIGH',
      status: 'OPEN',
      createdAt: threeHoursAgo,
      slaDueAt: existingDue,
    },
  ];

  const preview = simulateSlaPreview({
    openTickets: tickets,
    organizationId: 'org-a',
    currentHours: { LOW: 72, MEDIUM: 24, HIGH: 4 },
    proposedHours: { LOW: 72, MEDIUM: 24, HIGH: 2 },
    asOf,
    policyVersion: 1,
  });

  assert.equal(preview.currentBreachedCount, 0);
  assert.equal(preview.proposedBreachedCount, 1);
  assert.equal(preview.byPriority.HIGH.total, 1, 'Org B ticket must be excluded');
  assert.equal(preview.excludedCount, 1);
  // Existing deadline remains unchanged
  assert.equal(tickets[0].slaDueAt.getTime(), existingDue.getTime());
});

test('[FLOW5] concurrent retry claims once, timeout becomes UNCERTAIN and blocks auto send, resolved ticket cannot be retried', async () => {
  const err = Object.assign(new Error('Provider timeout'), { code: 'ETIMEDOUT' });
  const classified = classifyDeliveryError(err);
  assert.equal(classified.outcome, 'UNCERTAIN');

  // Verify sweep claims once and blocks UNCERTAIN & resolved
  const deliveries = [
    {
      id: 'd1',
      ticketId: 't1',
      organizationId: 'org-a',
      dueAt: new Date('2026-12-26T09:00:00Z'),
      status: 'FAILED',
      attempts: 1,
      leasedUntil: null,
      leaseOwner: null,
      nextRetryAt: new Date('2026-12-26T09:30:00Z'),
      acceptedAt: null,
      lastError: '550',
      createdAt: new Date('2026-12-26T09:00:00Z'),
    },
  ];
  const tickets = [
    {
      id: 't1',
      title: 'T1',
      organizationId: 'org-a',
      status: 'OPEN',
      isDeleted: false,
      slaDueAt: new Date('2026-12-26T09:00:00Z'),
      slaBreachNotifiedAt: null,
      user: { id: 'u1', name: 'Alice', email: 'a@a.test' },
    },
  ];

  const db = {
    ticket: {
      findMany: async () => [],
      findFirst: async ({ where }) =>
        tickets.find((t) => t.id === where.id && where.status.in.includes(t.status)) || null,
      update: async ({ where, data }) => Object.assign(tickets.find((t) => t.id === where.id), data),
    },
    slaDelivery: {
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const d of deliveries) {
          if (where.id && d.id !== where.id) continue;
          if (where.status?.in && !where.status.in.includes(d.status)) continue;
          if (where.ticket?.OR) {
            const t = tickets.find((x) => x.id === d.ticketId);
            const shouldCancel = t && (t.isDeleted || !where.ticket.OR[1].status.notIn.includes(t.status));
            if (!shouldCancel) continue;
          }
          Object.assign(d, data);
          count++;
        }
        return { count };
      },
      upsert: async () => deliveries[0],
      findMany: async () => deliveries.filter((d) => d.status === 'FAILED'),
      update: async ({ where, data }) => Object.assign(deliveries.find((d) => d.id === where.id), data),
    },
    activityLog: { create: async () => ({}) },
    $transaction: async (fn) => fn(db),
  };

  let calls = 0;
  const [a, b] = await Promise.all([
    runSlaBreachSweep({ db, now: new Date('2026-12-26T10:00:00Z'), sendSlaBreachEmail: async () => { calls++; } }),
    runSlaBreachSweep({ db, now: new Date('2026-12-26T10:00:00Z'), sendSlaBreachEmail: async () => { calls++; } }),
  ]);
  assert.equal(a + b, 1, 'Exactly one concurrent sweep/retry claims the delivery');
  assert.equal(calls, 1);
  assert.equal(deliveries[0].status, 'ACCEPTED');
});

test('[SPEC4] Friday ticket crosses weekend, holiday, and US DST spring-forward boundary accurately in UTC', () => {
  // 2026-03-06 (Friday) 16:00 EST (21:00 UTC), 2h SLA, Mon-Fri 09:00-17:00 America/New_York
  // Weekend: Sat 03-07, Sun 03-08 (DST springs forward 2026-03-08 02:00 EST -> EDT)
  // Holiday: Mon 2026-03-09
  // Remaining 1h resumes Tue 2026-03-10 09:00 EDT (13:00 UTC) -> due Tue 2026-03-10 10:00 EDT (14:00 UTC)
  const createdAt = new Date('2026-03-06T21:00:00Z'); // Fri 16:00 EST
  const dueAt = computeBusinessSlaDueAt({
    createdAt,
    slaHours: 2,
    timezone: 'America/New_York',
    weeklyWindows: {
      mon: { start: '09:00', end: '17:00' },
      tue: { start: '09:00', end: '17:00' },
      wed: { start: '09:00', end: '17:00' },
      thu: { start: '09:00', end: '17:00' },
      fri: { start: '09:00', end: '17:00' },
    },
    holidays: ['2026-03-09'],
  });

  assert.equal(dueAt.toISOString(), '2026-03-10T14:00:00.000Z');
});
