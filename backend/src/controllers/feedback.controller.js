import crypto from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../db/client.js';
import { ApiResponse } from '../utils/response.js';
import { evaluateSatisfactionSubmission } from '../domain/selfService.ts';

const submitSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional(),
});

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

export const getFeedbackInviteController = async (req, res, next) => {
  try {
    const tokenHash = hashToken(req.params.token);
    const invite = await prisma.satisfactionInvite.findUnique({
      where: { tokenHash },
      include: {
        ticket: { select: { title: true, status: true } },
      },
    });

    const now = new Date();
    if (!invite || invite.invalidatedAt !== null || invite.expiresAt < now) {
      return ApiResponse.error(res, 410, 'Feedback link is invalid or expired');
    }

    if (invite.usedAt !== null) {
      return ApiResponse.success(res, 200, 'Feedback already submitted', {
        submitted: true,
        receiptId: invite.receiptId,
        rating: invite.rating,
      });
    }

    return ApiResponse.success(res, 200, 'Feedback invitation active', {
      submitted: false,
      ticketTitle: invite.ticket.title,
    });
  } catch (error) {
    return next(error);
  }
};

export const submitFeedbackController = async (req, res, next) => {
  try {
    const { rating, comment } = submitSchema.parse(req.body);
    const tokenHash = hashToken(req.params.token);
    const invite = await prisma.satisfactionInvite.findUnique({ where: { tokenHash } });

    const check = evaluateSatisfactionSubmission({
      invite,
      now: new Date(),
      rating,
    });

    if (!check.ok) {
      return ApiResponse.error(res, check.statusCode, check.message);
    }

    if (check.idempotentReplay) {
      return ApiResponse.success(res, 200, 'Feedback already recorded', {
        receiptId: check.receiptId,
        rating: check.rating,
      });
    }

    const receiptId = `rcpt-${crypto.randomUUID()}`;
    const updated = await prisma.satisfactionInvite.update({
      where: { id: invite.id },
      data: {
        usedAt: new Date(),
        rating,
        comment: comment || null,
        receiptId,
      },
    });

    return ApiResponse.success(res, 201, 'Thank you for your feedback', {
      receiptId: updated.receiptId,
      rating: updated.rating,
    });
  } catch (error) {
    return next(error);
  }
};

export const getAggregatedFeedbackController = async (req, res, next) => {
  try {
    const orgId =
      req.user.role === 'SUPER_ADMIN' && req.query.organizationId
        ? String(req.query.organizationId)
        : req.user.organizationId;

    const agg = await prisma.satisfactionInvite.aggregate({
      where: { organizationId: orgId, usedAt: { not: null } },
      _count: { _all: true },
      _avg: { rating: true },
    });

    return ApiResponse.success(res, 200, 'Aggregated satisfaction metrics', {
      responses: agg._count._all,
      averageRating: agg._avg.rating ? Number(agg._avg.rating.toFixed(2)) : null,
    });
  } catch (error) {
    return next(error);
  }
};
