import { prisma } from '../db/client.js';
import { ApiResponse } from '../utils/response.js';
import { sendSlaBreachEmail } from '../services/mail.service.js';
import { classifyDeliveryError } from '../domain/deliveryTruth.ts';
import { openTicketStatuses } from '../utils/sla.js';

export const getDeliveriesController = async (req, res, next) => {
  try {
    const where = {};
    if (req.user.role !== 'SUPER_ADMIN') {
      where.organizationId = req.user.organizationId;
    } else if (req.query.organizationId) {
      where.organizationId = String(req.query.organizationId);
    }

    const deliveries = await prisma.slaDelivery.findMany({
      where,
      include: {
        ticket: { select: { id: true, title: true, status: true, priority: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });

    const nowMs = Date.now();
    const items = deliveries.map((d) => {
      let nextSafeAction = 'NONE';
      if (d.status === 'FAILED') {
        nextSafeAction = d.nextRetryAt && d.nextRetryAt.getTime() > nowMs ? 'WAIT_BACKOFF' : 'RETRY_NOW';
      } else if (d.status === 'UNCERTAIN') {
        nextSafeAction = 'RECONCILE_MANUALLY';
      }
      return {
        ...d,
        ageMs: Math.max(0, nowMs - d.dueAt.getTime()),
        actualDelayMs: d.acceptedAt ? Math.max(0, d.acceptedAt.getTime() - d.dueAt.getTime()) : null,
        nextSafeAction,
      };
    });

    return ApiResponse.success(res, 200, 'Escalation deliveries fetched', items);
  } catch (error) {
    return next(error);
  }
};

export const retryDeliveryController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { requestId, expectedAttempts } = req.body || {};

    if (requestId && req.user.organizationId) {
      const cached = await prisma.idempotencyRecord.findUnique({
        where: {
          scope_organizationId_requestId: {
            scope: `delivery-retry:${id}`,
            organizationId: req.user.organizationId,
            requestId: String(requestId),
          },
        },
      });
      if (cached) {
        return res.status(cached.statusCode).json(cached.responseBody);
      }
    }

    const existing = await prisma.slaDelivery.findUnique({
      where: { id },
      include: {
        ticket: {
          select: {
            id: true,
            title: true,
            status: true,
            isDeleted: true,
            slaDueAt: true,
            user: { select: { id: true, name: true, email: true } },
          },
        },
      },
    });

    if (!existing) {
      return ApiResponse.error(res, 404, 'Delivery record not found');
    }
    if (req.user.role !== 'SUPER_ADMIN' && existing.organizationId !== req.user.organizationId) {
      return ApiResponse.error(res, 404, 'Delivery record not found');
    }

    if (existing.status === 'UNCERTAIN') {
      return ApiResponse.error(res, 409, 'Delivery outcome is uncertain; manual reconciliation required');
    }
    if (existing.status !== 'FAILED' && existing.status !== 'QUEUED') {
      return ApiResponse.error(res, 409, `Cannot retry delivery in ${existing.status} state`);
    }
    if (!existing.ticket || existing.ticket.isDeleted || !openTicketStatuses.includes(existing.ticket.status)) {
      return ApiResponse.error(res, 409, 'Resolved or closed ticket cannot be retried');
    }
    if (expectedAttempts !== undefined && existing.attempts !== expectedAttempts) {
      return ApiResponse.error(res, 409, 'Delivery was modified concurrently');
    }

    const now = new Date();
    const leaseUntil = new Date(now.getTime() + 30_000);
    const claimed = await prisma.slaDelivery.updateMany({
      where: {
        id,
        status: { in: ['FAILED', 'QUEUED'] },
        attempts: existing.attempts,
        OR: [{ leasedUntil: null }, { leasedUntil: { lt: now } }],
      },
      data: {
        status: 'LEASED',
        leasedUntil: leaseUntil,
        leaseOwner: `admin-${req.user.id}`,
      },
    });

    if (claimed.count !== 1) {
      return ApiResponse.error(res, 409, 'Delivery already claimed by another retry');
    }

    try {
      await sendSlaBreachEmail(
        existing.ticket.user.email,
        existing.ticket.user.name,
        existing.ticket.title,
        existing.ticket.slaDueAt
      );

      const updated = await prisma.$transaction(async (tx) => {
        const del = await tx.slaDelivery.update({
          where: { id },
          data: {
            status: 'ACCEPTED',
            acceptedAt: now,
            leasedUntil: null,
            leaseOwner: null,
            lastError: null,
          },
        });
        await tx.ticket.update({
          where: { id: existing.ticket.id },
          data: { slaBreachNotifiedAt: now },
        });
        await tx.activityLog.create({
          data: {
            ticketId: existing.ticket.id,
            userId: req.user.id,
            action: 'SLA_DELIVERY_RETRIED',
            detail: `Manual escalation retry accepted by operator ${req.user.id}`,
          },
        });
        return del;
      });

      const payload = { success: true, message: 'Escalation retry accepted', data: updated };
      if (requestId) {
        await prisma.idempotencyRecord.create({
          data: {
            scope: `delivery-retry:${id}`,
            organizationId: existing.organizationId,
            requestId: String(requestId),
            statusCode: 200,
            responseBody: payload,
          },
        });
      }

      return ApiResponse.success(res, 200, 'Escalation retry accepted', updated);
    } catch (err) {
      const { outcome, reason } = classifyDeliveryError(err);
      const updated = await prisma.slaDelivery.update({
        where: { id },
        data: {
          status: outcome,
          attempts: existing.attempts + 1,
          lastError: reason,
          leasedUntil: null,
          leaseOwner: null,
        },
      });
      return ApiResponse.error(res, 502, `Retry failed (${outcome}): ${reason}`, updated);
    }
  } catch (error) {
    return next(error);
  }
};
