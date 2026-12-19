import { prisma } from '../db/client.js';
import { ApiResponse } from '../utils/response.js';
import {
  createNoteSchema,
  proposeHandoffSchema,
  decideHandoffSchema,
} from '../validators/collaboration.schema.js';
import {
  validateInternalNotePolicy,
  validateHandoffProposal,
  validateHandoffDecision,
} from '../domain/collaboration.ts';

export const createNoteController = async (req, res, next) => {
  try {
    const { id: ticketId } = req.params;
    const { body, mentionedUserIds } = createNoteSchema.parse(req.body);

    const result = await prisma.$transaction(async (tx) => {
      const ticket = await tx.ticket.findFirst({
        where: { id: ticketId, isDeleted: false },
        select: { id: true, organizationId: true, assignedToId: true, version: true, isDeleted: true },
      });

      const mentionedUsers = mentionedUserIds.length
        ? await tx.user.findMany({
            where: { id: { in: mentionedUserIds } },
            select: { id: true, role: true, organizationId: true },
          })
        : [];

      const policy = validateInternalNotePolicy({
        actor: {
          id: req.user.id,
          role: req.user.role,
          organizationId: req.user.organizationId ?? null,
        },
        ticket,
        mentionedUsers,
        requestedMentionIds: mentionedUserIds,
      });

      if (!policy.ok) {
        return { error: { status: policy.statusCode, message: policy.message } };
      }

      const note = await tx.internalNote.create({
        data: {
          ticketId,
          organizationId: ticket.organizationId,
          authorId: req.user.id,
          body,
        },
      });

      if (mentionedUserIds.length > 0) {
        await tx.mention.createMany({
          data: mentionedUserIds.map((uid) => ({
            noteId: note.id,
            organizationId: ticket.organizationId,
            mentionedUserId: uid,
            link: `/tickets/${ticketId}#note-${note.id}`,
          })),
        });
      }

      const created = await tx.internalNote.findUnique({
        where: { id: note.id },
        include: { mentions: true },
      });
      return { note: created };
    });

    if (result.error) {
      return ApiResponse.error(res, result.error.status, result.error.message);
    }

    return ApiResponse.success(res, 201, 'Internal note added', result.note);
  } catch (error) {
    return next(error);
  }
};

export const getNotesController = async (req, res, next) => {
  try {
    const { id: ticketId } = req.params;
    const whereTicket = { id: ticketId, isDeleted: false };
    if (req.user.role !== 'SUPER_ADMIN') {
      whereTicket.organizationId = req.user.organizationId;
    }

    const ticket = await prisma.ticket.findFirst({ where: whereTicket, select: { id: true, organizationId: true } });
    if (!ticket) {
      return ApiResponse.error(res, 404, 'Ticket not found');
    }

    const notes = await prisma.internalNote.findMany({
      where: { ticketId, organizationId: ticket.organizationId },
      include: { mentions: true },
      orderBy: { createdAt: 'asc' },
    });

    return ApiResponse.success(res, 200, 'Internal notes fetched', notes);
  } catch (error) {
    return next(error);
  }
};

export const proposeHandoffController = async (req, res, next) => {
  try {
    const { id: ticketId } = req.params;
    const { targetAgentId, note, expectedVersion, requestId } = proposeHandoffSchema.parse(req.body);

    if (requestId && req.user.organizationId) {
      const cached = await prisma.idempotencyRecord.findUnique({
        where: {
          scope_organizationId_requestId: {
            scope: `handoff-propose:${ticketId}`,
            organizationId: req.user.organizationId,
            requestId,
          },
        },
      });
      if (cached) {
        return res.status(cached.statusCode).json(cached.responseBody);
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const ticket = await tx.ticket.findFirst({
        where: { id: ticketId, isDeleted: false },
        select: { id: true, organizationId: true, assignedToId: true, version: true, isDeleted: true },
      });

      const targetAgent = await tx.user.findUnique({
        where: { id: targetAgentId },
        select: { id: true, role: true, organizationId: true },
      });

      const pendingCount = ticket
        ? await tx.shiftHandoff.count({ where: { ticketId, status: 'PENDING' } })
        : 0;

      const policy = validateHandoffProposal({
        actor: {
          id: req.user.id,
          role: req.user.role,
          organizationId: req.user.organizationId ?? null,
        },
        ticket,
        targetAgent,
        hasPendingHandoff: pendingCount > 0,
        expectedVersion,
      });

      if (!policy.ok) {
        return { error: { status: policy.statusCode, message: policy.message } };
      }

      const handoff = await tx.shiftHandoff.create({
        data: {
          ticketId,
          organizationId: ticket.organizationId,
          fromUserId: req.user.id,
          toAgentId: targetAgentId,
          note,
          status: 'PENDING',
          ticketVersionAtProposal: ticket.version,
        },
      });

      const payload = { success: true, message: 'Shift handoff proposed', data: handoff };
      if (requestId) {
        await tx.idempotencyRecord.create({
          data: {
            scope: `handoff-propose:${ticketId}`,
            organizationId: ticket.organizationId,
            requestId,
            statusCode: 201,
            responseBody: payload,
          },
        });
      }

      return { handoff };
    });

    if (result.error) {
      return ApiResponse.error(res, result.error.status, result.error.message);
    }

    return ApiResponse.success(res, 201, 'Shift handoff proposed', result.handoff);
  } catch (error) {
    return next(error);
  }
};

export const getHandoffsController = async (req, res, next) => {
  try {
    const { id: ticketId } = req.params;
    const whereTicket = { id: ticketId, isDeleted: false };
    if (req.user.role !== 'SUPER_ADMIN') {
      whereTicket.organizationId = req.user.organizationId;
    }

    const ticket = await prisma.ticket.findFirst({ where: whereTicket, select: { id: true, organizationId: true } });
    if (!ticket) {
      return ApiResponse.error(res, 404, 'Ticket not found');
    }

    const handoffs = await prisma.shiftHandoff.findMany({
      where: { ticketId, organizationId: ticket.organizationId },
      orderBy: { createdAt: 'desc' },
    });

    return ApiResponse.success(res, 200, 'Shift handoffs fetched', handoffs);
  } catch (error) {
    return next(error);
  }
};

export const decideHandoffController = async (req, res, next) => {
  try {
    const { id: handoffId } = req.params;
    const { decision, requestId } = decideHandoffSchema.parse(req.body);

    if (requestId && req.user.organizationId) {
      const cached = await prisma.idempotencyRecord.findUnique({
        where: {
          scope_organizationId_requestId: {
            scope: `handoff-decide:${handoffId}`,
            organizationId: req.user.organizationId,
            requestId,
          },
        },
      });
      if (cached) {
        return res.status(cached.statusCode).json(cached.responseBody);
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const handoff = await tx.shiftHandoff.findUnique({
        where: { id: handoffId },
      });

      const ticket = handoff
        ? await tx.ticket.findFirst({
            where: { id: handoff.ticketId, isDeleted: false },
            select: { id: true, organizationId: true, assignedToId: true, version: true, status: true, isDeleted: true },
          })
        : null;

      const policy = validateHandoffDecision({
        actor: {
          id: req.user.id,
          role: req.user.role,
          organizationId: req.user.organizationId ?? null,
        },
        handoff,
        ticket,
      });

      if (!policy.ok) {
        return { error: { status: policy.statusCode, message: policy.message } };
      }

      if (policy.replay) {
        return { handoff, replayed: true };
      }

      const now = new Date();
      if (decision === 'ACCEPT') {
        const updatedTicket = await tx.ticket.updateMany({
          where: { id: ticket.id, version: handoff.ticketVersionAtProposal, isDeleted: false },
          data: {
            assignedToId: handoff.toAgentId,
            version: { increment: 1 },
          },
        });
        if (updatedTicket.count !== 1) {
          return { error: { status: 409, message: 'Ticket was modified concurrently; handoff failed' } };
        }

        const updatedHandoff = await tx.shiftHandoff.update({
          where: { id: handoffId },
          data: { status: 'ACCEPTED', decidedAt: now },
        });

        await tx.activityLog.create({
          data: {
            ticketId: ticket.id,
            userId: req.user.id,
            action: 'HANDOFF_ACCEPTED',
            detail: 'Shift handoff accepted',
          },
        });

        await tx.ticketEvent.create({
          data: {
            ticketId: ticket.id,
            organizationId: handoff.organizationId,
            eventType: 'HANDOFF_ACCEPTED',
            ticketVersion: ticket.version + 1,
            assignedToId: handoff.toAgentId,
            status: ticket.status,
          },
        });

        const payload = { success: true, message: 'Handoff accepted', data: updatedHandoff };
        if (requestId) {
          await tx.idempotencyRecord.create({
            data: {
              scope: `handoff-decide:${handoffId}`,
              organizationId: handoff.organizationId,
              requestId,
              statusCode: 200,
              responseBody: payload,
            },
          });
        }
        return { handoff: updatedHandoff };
      }

      const declinedHandoff = await tx.shiftHandoff.update({
        where: { id: handoffId },
        data: { status: 'DECLINED', decidedAt: now },
      });

      await tx.activityLog.create({
        data: {
          ticketId: ticket.id,
          userId: req.user.id,
          action: 'HANDOFF_DECLINED',
          detail: 'Shift handoff declined',
        },
      });

      const payload = { success: true, message: 'Handoff declined', data: declinedHandoff };
      if (requestId) {
        await tx.idempotencyRecord.create({
          data: {
            scope: `handoff-decide:${handoffId}`,
            organizationId: handoff.organizationId,
            requestId,
            statusCode: 200,
            responseBody: payload,
          },
        });
      }
      return { handoff: declinedHandoff };
    });

    if (result.error) {
      return ApiResponse.error(res, result.error.status, result.error.message);
    }

    return ApiResponse.success(
      res,
      200,
      result.handoff.status === 'ACCEPTED' ? 'Handoff accepted' : 'Handoff declined',
      result.handoff
    );
  } catch (error) {
    return next(error);
  }
};
