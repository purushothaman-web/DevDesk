import { prisma } from "../db/client.js";
import { sendSlaBreachEmail as defaultSendSlaBreachEmail } from "./mail.service.js";
import { openTicketStatuses } from "../utils/sla.js";
import {
  classifyDeliveryError,
  computeBackoffMs,
  DEFAULT_LEASE_MS,
  MAX_DELIVERY_ATTEMPTS,
} from "../domain/deliveryTruth.ts";

const SLA_SWEEP_INTERVAL_MS = Number.parseInt(process.env.SLA_SWEEP_INTERVAL_MS || "60000", 10);

export const runSlaBreachSweep = async ({
  db = prisma,
  sendSlaBreachEmail = defaultSendSlaBreachEmail,
  now = new Date(),
  leaseOwner = `sweep-${process.pid}`,
  leaseMs = DEFAULT_LEASE_MS,
} = {}) => {
  // 1. Cancel pending/failed deliveries for tickets that are no longer open or are deleted
  await db.slaDelivery.updateMany({
    where: {
      status: { in: ["QUEUED", "FAILED"] },
      ticket: {
        OR: [
          { isDeleted: true },
          { status: { notIn: openTicketStatuses } },
        ],
      },
    },
    data: { status: "CANCELLED", leasedUntil: null, leaseOwner: null },
  });

  // 2. Ensure breached open tickets have a queued SlaDelivery row keyed by (ticketId, dueAt)
  const breachedTickets = await db.ticket.findMany({
    where: {
      isDeleted: false,
      status: { in: openTicketStatuses },
      slaDueAt: { lt: now },
      slaBreachNotifiedAt: null,
    },
    select: {
      id: true,
      organizationId: true,
      slaDueAt: true,
    },
  });

  for (const ticket of breachedTickets) {
    if (!ticket.slaDueAt) continue;
    await db.slaDelivery.upsert({
      where: {
        ticketId_dueAt: {
          ticketId: ticket.id,
          dueAt: ticket.slaDueAt,
        },
      },
      create: {
        ticketId: ticket.id,
        organizationId: ticket.organizationId,
        dueAt: ticket.slaDueAt,
        status: "QUEUED",
      },
      update: {},
    });
  }

  // 3. Find claimable delivery rows (QUEUED or retryable FAILED, not leased, not UNCERTAIN)
  const candidates = await db.slaDelivery.findMany({
    where: {
      status: { in: ["QUEUED", "FAILED"] },
      attempts: { lt: MAX_DELIVERY_ATTEMPTS },
      OR: [{ leasedUntil: null }, { leasedUntil: { lt: now } }],
      AND: [
        { OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }] },
      ],
    },
    orderBy: { createdAt: "asc" },
  });

  let acceptedCount = 0;

  for (const candidate of candidates) {
    const leaseUntil = new Date(now.getTime() + leaseMs);
    const claimed = await db.slaDelivery.updateMany({
      where: {
        id: candidate.id,
        status: { in: ["QUEUED", "FAILED"] },
        OR: [{ leasedUntil: null }, { leasedUntil: { lt: now } }],
      },
      data: {
        status: "LEASED",
        leasedUntil: leaseUntil,
        leaseOwner,
      },
    });

    if (claimed.count !== 1) {
      continue; // Another sweep claimed this row
    }

    // 4. Recheck ticket is still open, non-deleted, and same-tenant before sending
    const ticket = await db.ticket.findFirst({
      where: {
        id: candidate.ticketId,
        organizationId: candidate.organizationId,
        isDeleted: false,
        status: { in: openTicketStatuses },
      },
      select: {
        id: true,
        title: true,
        slaDueAt: true,
        user: { select: { id: true, name: true, email: true } },
      },
    });

    if (!ticket) {
      await db.slaDelivery.update({
        where: { id: candidate.id },
        data: { status: "CANCELLED", leasedUntil: null, leaseOwner: null },
      });
      continue;
    }

    // 5. Deliver and record truth
    try {
      await sendSlaBreachEmail(
        ticket.user.email,
        ticket.user.name,
        ticket.title,
        ticket.slaDueAt
      );

      await db.$transaction(async (tx) => {
        await tx.slaDelivery.update({
          where: { id: candidate.id },
          data: {
            status: "ACCEPTED",
            acceptedAt: now,
            leasedUntil: null,
            leaseOwner: null,
            lastError: null,
          },
        });
        await tx.ticket.update({
          where: { id: ticket.id },
          data: { slaBreachNotifiedAt: now },
        });
        await tx.activityLog.create({
          data: {
            ticketId: ticket.id,
            userId: ticket.user.id,
            action: "SLA_BREACHED",
            detail: "SLA breached and escalation notification accepted",
          },
        });
      });

      acceptedCount++;
    } catch (error) {
      const { outcome, reason } = classifyDeliveryError(error);
      const nextAttempts = candidate.attempts + 1;
      const nextRetryAt =
        outcome === "FAILED"
          ? new Date(now.getTime() + computeBackoffMs(nextAttempts))
          : null;

      await db.slaDelivery.update({
        where: { id: candidate.id },
        data: {
          status: outcome,
          attempts: nextAttempts,
          lastError: reason,
          nextRetryAt,
          leasedUntil: null,
          leaseOwner: null,
        },
      });
    }
  }

  return acceptedCount;
};

export const startSlaScheduler = () => {
  if (process.env.ENABLE_LOCAL_SLA_SCHEDULER !== "true") {
    return;
  }
  if (!Number.isFinite(SLA_SWEEP_INTERVAL_MS) || SLA_SWEEP_INTERVAL_MS < 15000) {
    console.warn("SLA scheduler disabled due to invalid SLA_SWEEP_INTERVAL_MS");
    return;
  }

  setInterval(() => {
    runSlaBreachSweep().catch((error) => {
      console.error("SLA sweep failed:", error);
    });
  }, SLA_SWEEP_INTERVAL_MS);
};
