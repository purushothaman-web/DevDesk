import { prisma } from '../db/client.js';
import { ApiResponse } from '../utils/response.js';
import { formatSseFrame, isCursorExpired } from '../domain/liveQueue.ts';

const STAFF_ROLES = new Set(['AGENT', 'ADMIN', 'SUPER_ADMIN']);

export const getTicketChangesController = async (req, res, next) => {
  try {
    const afterParam = req.query.after;
    const afterSeq = afterParam !== undefined ? Number.parseInt(String(afterParam), 10) : 0;

    if (Number.isNaN(afterSeq) || afterSeq < 0) {
      return ApiResponse.error(res, 400, 'Invalid cursor');
    }

    const orgId =
      req.user.role === 'SUPER_ADMIN' && req.query.organizationId
        ? String(req.query.organizationId)
        : req.user.organizationId;

    if (!orgId) {
      return ApiResponse.error(res, 400, 'Organization scope is required');
    }

    const earliest = await prisma.ticketEvent.findFirst({
      where: { organizationId: orgId },
      orderBy: { seq: 'asc' },
      select: { seq: true },
    });

    if (isCursorExpired(afterSeq, earliest?.seq ?? null)) {
      const latest = await prisma.ticketEvent.findFirst({
        where: { organizationId: orgId },
        orderBy: { seq: 'desc' },
        select: { seq: true },
      });
      return ApiResponse.success(res, 200, 'Cursor expired; full snapshot required', {
        snapshotRequired: true,
        events: [],
        nextCursor: latest?.seq ?? 0,
      });
    }

    const events = await prisma.ticketEvent.findMany({
      where: {
        organizationId: orgId,
        seq: { gt: afterSeq },
      },
      orderBy: { seq: 'asc' },
      take: 100,
    });

    const nextCursor = events.length > 0 ? events[events.length - 1].seq : afterSeq;
    return ApiResponse.success(res, 200, 'Ticket changes fetched', {
      snapshotRequired: false,
      events,
      nextCursor,
    });
  } catch (error) {
    return next(error);
  }
};

export const streamTicketEventsController = async (req, res, next) => {
  try {
    const orgId = req.user.organizationId;
    if (!orgId) {
      return ApiResponse.error(res, 400, 'Organization scope is required');
    }

    const lastEventHeader = req.headers['last-event-id'];
    const rawCursor = lastEventHeader ?? req.query.after ?? '0';
    let cursor = Number.parseInt(String(rawCursor), 10);
    if (Number.isNaN(cursor) || cursor < 0) cursor = 0;

    const maxDurationMs = Math.min(
      25_000,
      Math.max(200, Number.parseInt(process.env.SSE_MAX_DURATION_MS || '8000', 10))
    );
    const pollIntervalMs = Math.min(
      2000,
      Math.max(50, Number.parseInt(process.env.SSE_POLL_INTERVAL_MS || '500', 10))
    );

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const deadline = Date.now() + maxDurationMs;
    let closed = false;
    req.on('close', () => {
      closed = true;
    });

    const sendEvents = async () => {
      if (closed) return false;

      // Recheck live membership & role before emitting any scoped data
      const liveUser = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { role: true, organizationId: true },
      });
      if (!liveUser || !STAFF_ROLES.has(liveUser.role) || liveUser.organizationId !== orgId) {
        res.write(formatSseFrame({ event: 'access-revoked', data: { reason: 'ACCESS_REVOKED' } }));
        res.end();
        closed = true;
        return false;
      }

      const events = await prisma.ticketEvent.findMany({
        where: { organizationId: orgId, seq: { gt: cursor } },
        orderBy: { seq: 'asc' },
        take: 50,
      });

      for (const ev of events) {
        cursor = ev.seq;
        res.write(formatSseFrame({ id: ev.seq, event: 'ticket-change', data: ev }));
      }
      return true;
    };

    const ok = await sendEvents();
    if (!ok) return;

    const timer = setInterval(async () => {
      if (closed) {
        clearInterval(timer);
        return;
      }
      if (Date.now() >= deadline) {
        clearInterval(timer);
        res.write(
          formatSseFrame({
            event: 'stream-end',
            data: { reason: 'FUNCTION_DEADLINE', nextCursor: cursor },
          })
        );
        res.end();
        closed = true;
        return;
      }
      try {
        const keepGoing = await sendEvents();
        if (!keepGoing) clearInterval(timer);
      } catch {
        clearInterval(timer);
        if (!closed) {
          res.end();
          closed = true;
        }
      }
    }, pollIntervalMs);
  } catch (error) {
    return next(error);
  }
};
