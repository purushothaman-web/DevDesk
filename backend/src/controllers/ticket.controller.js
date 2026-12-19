import { prisma } from '../db/client.js';
import { createTicketSchema, updateTicketSchema } from '../validators/ticket.schema.js';
import { updateStatusSchema } from '../validators/status.schema.js';
import { assignTicketSchema } from '../validators/assign.schema.js';
import { commentSchema } from '../validators/comment.schema.js';
import { updatePrioritySchema } from '../validators/priority.schema.js';
import { ApiResponse } from "../utils/response.js";
import { sendAssignmentMail, sendAgentAssignmentMail, sendStatusChangeEmail } from '../services/mail.service.js';
import { computeSlaDueAt, getSlaHoursForPriority } from '../utils/sla.js';
import { computeBusinessSlaDueAt } from '../domain/businessSla.ts';
import { validateStatusTransition } from '../domain/ticketStateMachine.ts';
import { validateAssignmentPolicy } from '../domain/tenantAssignment.ts';
import { buildAtRiskQueue, selectWorkloadAgent } from '../domain/workloadAssignment.ts';
import fs from 'fs';
import crypto from 'node:crypto';
import cloudinary from '../config/cloudinary.js';

const isProduction = process.env.NODE_ENV === 'production';

// Helper — fire-and-forget activity log write
const logActivity = (ticketId, userId, action, detail) => {
  prisma.activityLog.create({ data: { ticketId, userId, action, detail } }).catch(() => {});
};

export const createTicketController = async (req, res, next) => {
  try {
    const validatedData = createTicketSchema.parse(req.body);
    const { title, description, priority, tags, category } = validatedData;
    const rawArticleId = typeof req.body.sourceArticleId === "string" ? req.body.sourceArticleId : null;
    let sourceArticleId = null;
    if (rawArticleId) {
      const article = await prisma.article.findFirst({
        where: { id: rawArticleId, organizationId: req.user.organizationId, status: "PUBLISHED" },
        select: { id: true },
      });
      if (!article) {
        return ApiResponse.error(res, 404, "Referenced help article not found");
      }
      sourceArticleId = article.id;
    }
    const organization = await prisma.organization.findUnique({
      where: { id: req.user.organizationId },
      select: {
        id: true,
        slaLowHours: true,
        slaMediumHours: true,
        slaHighHours: true,
        slaPolicyVersion: true,
        slaTimezone: true,
        businessWindows: true,
        holidays: true,
      },
    });

    if (!organization) {
      return ApiResponse.error(res, 400, "Invalid organization for ticket creation");
    }

    const createdAt = new Date();
    const slaHours = getSlaHoursForPriority(organization, priority);
    const slaDueAt = organization.businessWindows
      ? computeBusinessSlaDueAt({
          createdAt,
          slaHours,
          timezone: organization.slaTimezone,
          weeklyWindows: organization.businessWindows,
          holidays: organization.holidays,
        })
      : computeSlaDueAt(createdAt, slaHours);

    const ticket = await prisma.ticket.create({
      data: {
        title,
        description,
        priority,
        tags: tags || [],
        category: category || null,
        userId: req.user.id,
        organizationId: req.user.organizationId,
        createdAt,
        slaDueAt,
        slaPolicyVersion: organization.slaPolicyVersion,
        sourceArticleId,
      },
    });

    if (req.files && req.files.length > 0) {
      await Promise.all(
        req.files.map(file =>
          prisma.attachment.create({
            data: {
              fileName: file.originalname,
              filePath: isProduction ? file.path : file.path, // Cloudinary returns secure_url as path
              mimeType: file.mimetype,
              ticketId: ticket.id,
            },
          })
        )
      );
    }

    return ApiResponse.success(res, 201, "Ticket created successfully", ticket);
  } catch (error) {
    return next(error);
  }
};


export const getTicketsController = async (req, res, next) => {
  try {
    const tickets = await prisma.ticket.findMany({
      where: { userId: req.user.id, isDeleted: false },
      orderBy: { createdAt: 'desc' },
    })
    return ApiResponse.success(res, 200, "Tickets fetched successfully", tickets);
  } catch (error) {
    return next(error);
  }
}

export const getAllTicketsController = async (req, res, next) => {
  try {
    let { status, priority, assignedToId, search, tag, category, page, limit, view, cursor, asOf, organizationId } = req.query;

    if (view === 'at-risk') {
      const parsedLimit = Math.min(50, Math.max(1, Number.parseInt(limit, 10) || 20));
      const clock = asOf ? new Date(asOf) : new Date();
      const where = {
        isDeleted: false,
        status: { in: ['OPEN', 'IN_PROGRESS'] },
      };

      if (req.user.role !== 'SUPER_ADMIN') {
        where.organizationId = req.user.organizationId;
      } else if (organizationId) {
        where.organizationId = String(organizationId);
      }

      const openTickets = await prisma.ticket.findMany({
        where,
        include: {
          user: { select: { id: true, name: true, email: true } },
          assignedTo: { select: { id: true, name: true, email: true } },
        },
      });

      const queue = buildAtRiskQueue(openTickets, clock, cursor ? String(cursor) : null, parsedLimit);
      return ApiResponse.success(res, 200, 'At-risk queue fetched successfully', queue);
    }

    page = parseInt(page);
    limit = parseInt(limit);

    if (isNaN(page) || page < 1) page = 1;
    if (isNaN(limit) || limit < 1) limit = 10;
    if (limit > 50) limit = 50;

    const skip = (page - 1) * limit;

    const where = { isDeleted: false };
    
    // Admin/Agents only see their org tickets. Super Admin sees all.
    if (req.user.role !== "SUPER_ADMIN") {
      where.organizationId = req.user.organizationId;
    }

    if (status) where.status = status;
    if (priority) where.priority = priority;
    if (assignedToId) where.assignedToId = assignedToId;
    if (category) where.category = category;
    if (tag) where.tags = { has: tag };
    
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    const tickets = await prisma.ticket.findMany({
      where,
      include: {
        user: {
          select: {
            name: true,
            email: true,
          },
        },
        assignedTo: {
          select: {
            name: true,
            email: true,
          },
        },
        organization: {
          select: {
            name: true,
          }
        },
      },
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
    });

    const total = await prisma.ticket.count({ where });

    return ApiResponse.success(res, 200, "All tickets fetched successfully", {
      tickets,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    return next(error);
  }
};


export const updateStatusController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, expectedVersion, reopen } = updateStatusSchema.parse(req.body);

    const whereClause = { id, isDeleted: false };
    if (req.user.role !== "SUPER_ADMIN") {
      whereClause.organizationId = req.user.organizationId;
    }

    const result = await prisma.$transaction(async (tx) => {
      const ticket = await tx.ticket.findFirst({
        where: whereClause,
        include: {
          user: { select: { email: true, name: true } },
        },
      });
      if (!ticket) {
        return { error: { status: 404, message: "Ticket not found" } };
      }

      if (expectedVersion !== undefined && ticket.version !== expectedVersion) {
        return { error: { status: 409, message: "Ticket version conflict; reload and retry" } };
      }

      const transition = validateStatusTransition({
        currentStatus: ticket.status,
        targetStatus: status,
        actorRole: req.user.role,
        reopen,
      });

      if (!transition.ok) {
        return { error: { status: transition.statusCode, message: transition.message } };
      }

      if (transition.idempotent) {
        return { ticket, idempotent: true };
      }

      const updateResult = await tx.ticket.updateMany({
        where: { id, version: ticket.version, isDeleted: false },
        data: { status, version: { increment: 1 } },
      });

      if (updateResult.count !== 1) {
        return { error: { status: 409, message: "Ticket was modified concurrently" } };
      }

      const updatedTicket = await tx.ticket.findUnique({
        where: { id },
        include: {
          user: { select: { email: true, name: true } },
        },
      });

      await tx.activityLog.create({
        data: {
          ticketId: id,
          userId: req.user.id,
          action: "STATUS_CHANGED",
          detail: `Status changed to ${status.replace("_", " ")}`,
        },
      });

      await tx.ticketEvent.create({
        data: {
          ticketId: id,
          organizationId: updatedTicket.organizationId,
          eventType: "STATUS_CHANGED",
          ticketVersion: updatedTicket.version,
          assignedToId: updatedTicket.assignedToId,
          status: updatedTicket.status,
        },
      });

      if (status === "RESOLVED") {
        const rawToken = crypto.randomBytes(24).toString("hex");
        const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
        await tx.satisfactionInvite.create({
          data: {
            ticketId: id,
            organizationId: updatedTicket.organizationId,
            tokenHash,
            resolutionCycle: updatedTicket.version,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        });
      } else if (status === "OPEN") {
        await tx.satisfactionInvite.updateMany({
          where: { ticketId: id, usedAt: null, invalidatedAt: null },
          data: { invalidatedAt: new Date() },
        });
      }

      return { ticket: updatedTicket, idempotent: false };
    });

    if (result.error) {
      return ApiResponse.error(res, result.error.status, result.error.message);
    }

    if (!result.idempotent) {
      sendStatusChangeEmail(result.ticket.user.email, result.ticket.user.name, result.ticket.title, status);
    }

    return ApiResponse.success(res, 200, "Ticket status updated successfully", result.ticket);
  } catch (error) {
    return next(error);
  }
};


export const assignController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { mode, assignedToId: rawAgentId, expectedVersion, requestId, reason } = assignTicketSchema.parse(req.body);

    if (requestId && req.user.organizationId) {
      const existing = await prisma.idempotencyRecord.findUnique({
        where: {
          scope_organizationId_requestId: {
            scope: `assign:${id}`,
            organizationId: req.user.organizationId,
            requestId,
          },
        },
      });
      if (existing) {
        return res.status(existing.statusCode).json(existing.responseBody);
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const ticket = await tx.ticket.findFirst({
        where: { id, isDeleted: false },
        select: {
          id: true,
          organizationId: true,
          version: true,
          isDeleted: true,
          assignedToId: true,
        },
      });

      if (!ticket) {
        return { error: { status: 404, message: "Ticket not found" } };
      }

      const isPlatformActor = req.user.role === "SUPER_ADMIN";
      if (!isPlatformActor && req.user.organizationId !== ticket.organizationId) {
        return { error: { status: 404, message: "Ticket not found" } };
      }

      if (expectedVersion !== undefined && ticket.version !== expectedVersion) {
        return { error: { status: 409, message: "Ticket was modified concurrently; reload and retry" } };
      }

      let agentId = rawAgentId ?? null;
      let targetAgent = null;

      if (mode === "auto") {
        // Lock same-tenant agents in stable order to prevent concurrent capacity races
        const lockedAgents = await tx.$queryRaw`
          SELECT u.id, u.name, u.email, u."organizationId",
                 COALESCE(c."isAvailable", true) AS "isAvailable",
                 COALESCE(c."maxCapacity", 5) AS "maxCapacity",
                 c."lastAssignedAt"
          FROM "User" u
          LEFT JOIN "AgentCapacity" c ON c."userId" = u.id
          WHERE u."organizationId" = ${ticket.organizationId}
            AND u.role = 'AGENT'
          ORDER BY u.id ASC
          FOR UPDATE OF u
        `;

        const openCounts = await tx.ticket.groupBy({
          by: ["assignedToId"],
          where: {
            organizationId: ticket.organizationId,
            isDeleted: false,
            status: { in: ["OPEN", "IN_PROGRESS"] },
            assignedToId: { not: null },
          },
          _count: { _all: true },
        });
        const openByAgent = new Map(openCounts.map((c) => [c.assignedToId, c._count._all]));

        const candidates = lockedAgents.map((a) => ({
          userId: a.id,
          name: a.name,
          email: a.email,
          organizationId: a.organizationId,
          isAvailable: Boolean(a.isAvailable),
          maxCapacity: Number(a.maxCapacity),
          openWork: openByAgent.get(a.id) || 0,
          lastAssignedAt: a.lastAssignedAt ? new Date(a.lastAssignedAt) : null,
        }));

        const chosen = selectWorkloadAgent(candidates, ticket.organizationId);
        if (!chosen) {
          return {
            queued: true,
            reason: "NO_ELIGIBLE_AGENT",
            updatedTicket: await tx.ticket.findUnique({
              where: { id },
              include: {
                user: { select: { email: true, name: true } },
                assignedTo: { select: { id: true, name: true, email: true, role: true } },
              },
            }),
          };
        }

        agentId = chosen.userId;
        targetAgent = {
          id: chosen.userId,
          name: chosen.name,
          email: chosen.email,
          role: "AGENT",
          organizationId: chosen.organizationId,
        };
      } else {
        targetAgent = agentId
          ? await tx.user.findUnique({
              where: { id: agentId },
              select: { id: true, name: true, email: true, role: true, organizationId: true },
            })
          : null;

        const policy = validateAssignmentPolicy({
          actor: {
            id: req.user.id,
            role: req.user.role,
            organizationId: req.user.organizationId ?? null,
          },
          ticket,
          targetAgentId: agentId,
          targetAgent,
          expectedVersion,
          overrideReason: reason,
        });

        if (!policy.ok) {
          return { error: { status: policy.statusCode, message: policy.message } };
        }
      }

      const updateResult = await tx.ticket.updateMany({
        where: { id, version: ticket.version, isDeleted: false },
        data: {
          assignedToId: agentId ?? null,
          version: { increment: 1 },
        },
      });

      if (updateResult.count !== 1) {
        return { error: { status: 409, message: "Ticket was modified concurrently" } };
      }

      if (agentId) {
        await tx.agentCapacity.upsert({
          where: { userId: agentId },
          create: {
            userId: agentId,
            organizationId: ticket.organizationId,
            lastAssignedAt: new Date(),
          },
          update: {
            lastAssignedAt: new Date(),
          },
        });
      }

      const updatedTicket = await tx.ticket.findUnique({
        where: { id },
        include: {
          user: { select: { email: true, name: true } },
          assignedTo: { select: { id: true, name: true, email: true, role: true } },
        },
      });

      const actionType = agentId ? "ASSIGN" : "UNASSIGN";
      await tx.activityLog.create({
        data: {
          ticketId: id,
          userId: req.user.id,
          action: actionType === "ASSIGN" ? "ASSIGNED" : "UNASSIGNED",
          detail:
            actionType === "ASSIGN"
              ? `Assigned to ${targetAgent.name}${mode === "auto" ? " (auto workload)" : ""}`
              : "Assignment cleared",
        },
      });

      await tx.ticketEvent.create({
        data: {
          ticketId: id,
          organizationId: updatedTicket.organizationId,
          eventType: actionType === "ASSIGN" ? "ASSIGNED" : "UNASSIGNED",
          ticketVersion: updatedTicket.version,
          assignedToId: updatedTicket.assignedToId,
          status: updatedTicket.status,
        },
      });

      if (isPlatformActor && req.user.organizationId !== ticket.organizationId && reason) {
        await tx.platformAuditLog.create({
          data: {
            actorId: req.user.id,
            organizationId: ticket.organizationId,
            action: actionType === "ASSIGN" ? "PLATFORM_ASSIGN_OVERRIDE" : "PLATFORM_UNASSIGN_OVERRIDE",
            reason: reason.trim(),
            targetId: id,
          },
        });
      }

      const payload = {
        success: true,
        message: actionType === "ASSIGN" ? "Ticket assigned successfully" : "Ticket unassigned",
        data: updatedTicket,
      };

      if (requestId) {
        await tx.idempotencyRecord.create({
          data: {
            scope: `assign:${id}`,
            organizationId: ticket.organizationId,
            requestId,
            statusCode: 200,
            responseBody: payload,
          },
        });
      }

      return { updatedTicket, targetAgent, action: actionType };
    });

    if (result.error) {
      return ApiResponse.error(res, result.error.status, result.error.message);
    }

    if (result.queued) {
      return ApiResponse.success(res, 200, "No eligible agent available; ticket remains queued", {
        queued: true,
        reason: result.reason,
        ticket: result.updatedTicket,
      });
    }

    if (result.action === "ASSIGN" && result.targetAgent) {
      (async () => {
        await sendAssignmentMail(
          result.updatedTicket.user.email,
          result.updatedTicket.user.name,
          result.updatedTicket.title,
          result.targetAgent.name
        );
        await new Promise((r) => setTimeout(r, 1000));
        await sendAgentAssignmentMail(
          result.targetAgent.email,
          result.targetAgent.name,
          result.updatedTicket.title,
          result.updatedTicket.id,
          result.updatedTicket.priority
        );
      })();
    }

    return ApiResponse.success(
      res,
      200,
      result.action === "ASSIGN" ? "Ticket assigned successfully" : "Ticket unassigned",
      result.updatedTicket
    );
  } catch (error) {
    return next(error);
  }
};

export const addCommentController = async (req, res, next) => {
  try {
    const { id: ticketId } = req.params;
    const { message } = commentSchema.parse(req.body);

    const whereClause = { id: ticketId, isDeleted: false };
    if (req.user.role !== "SUPER_ADMIN") {
      whereClause.organizationId = req.user.organizationId;
    }

    const ticket = await prisma.ticket.findFirst({ where: whereClause });

    if (!ticket) {
      return ApiResponse.error(res, 404, "Ticket not found");
    }

    if (req.user.role === "USER" && ticket.userId !== req.user.id) {
      return ApiResponse.error(res, 403, "Forbidden");
    }

    const comment = await prisma.comment.create({
      data: { message, ticketId, userId: req.user.id },
      include: { user: { select: { id: true, name: true, role: true } } },
    });

    logActivity(ticketId, req.user.id, 'COMMENTED', `Comment added`);

    return ApiResponse.success(res, 201, "Comment added successfully", comment);

  } catch (error) {
    return next(error);
  }
};

export const getTicketByIdController = async (req, res, next) => {
  try {
    const { id } = req.params;

    const whereClause = { id, isDeleted: false };
    if (req.user.role !== "SUPER_ADMIN") {
      whereClause.organizationId = req.user.organizationId;
    }

    const ticket = await prisma.ticket.findFirst({
      where: whereClause,
      include: {
        user: { select: { id: true, name: true, role: true } },
        assignedTo: { select: { id: true, name: true, role: true } },
        attachments: true,
        comments: {
          include: {
            user: { select: { id: true, name: true, role: true } }
          },
          orderBy: { createdAt: "asc" }
        }
      }
    });

    if (!ticket) {
      return ApiResponse.error(res, 404, "Ticket not found");
    }
    if (req.user.role === "USER" && ticket.userId !== req.user.id) {
      return ApiResponse.error(res, 403, "Forbidden");
    }

    return ApiResponse.success(res, 200, "Ticket fetched successfully", ticket);

  } catch (error) {
    return next(error);
  }
};


export const deleteTicketController = async (req, res, next) => {
  try {
    const { id } = req.params;

    const whereClause = { id, isDeleted: false };
    if (req.user.role !== "SUPER_ADMIN") {
      whereClause.organizationId = req.user.organizationId;
    }

    const ticket = await prisma.ticket.findFirst({ where: whereClause });

    if (!ticket) {
      return ApiResponse.error(res, 404, "Ticket not found");
    }

    if (req.user.role !== "ADMIN" && ticket.userId !== req.user.id) {
      return ApiResponse.error(res, 403, "Forbidden");
    }

    const deletedTicket = await prisma.ticket.update({
      where: { id },
      data: { isDeleted: true }
    });

    return ApiResponse.success(res, 200, "Ticket deleted successfully", deletedTicket);

  } catch (error) {
    return next(error);
  }
}

export const updatePriorityController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { priority } = updatePrioritySchema.parse(req.body);

    const whereClause = { id, isDeleted: false };
    if (req.user.role !== "SUPER_ADMIN") {
      whereClause.organizationId = req.user.organizationId;
    }

    const ticket = await prisma.ticket.findFirst({ where: whereClause });
    if (!ticket) return ApiResponse.error(res, 404, "Ticket not found");

    const updated = await prisma.ticket.update({
      where: { id },
      data: { priority },
    });

    logActivity(id, req.user.id, 'PRIORITY_CHANGED', `Priority changed to ${priority}`);

    return ApiResponse.success(res, 200, "Priority updated successfully", updated);
  } catch (error) {
    return next(error);
  }
};

export const updateDueDateController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { dueDate } = req.body;

    const whereClause = { id, isDeleted: false };
    if (req.user.role !== "SUPER_ADMIN") {
      whereClause.organizationId = req.user.organizationId;
    }

    const ticket = await prisma.ticket.findFirst({ where: whereClause });
    if (!ticket) return ApiResponse.error(res, 404, "Ticket not found");

    const parsedDate = dueDate ? new Date(dueDate) : null;
    if (dueDate && isNaN(parsedDate)) {
      return ApiResponse.error(res, 400, "Invalid date format");
    }

    const updated = await prisma.ticket.update({
      where: { id },
      data: { dueDate: parsedDate },
    });

    logActivity(id, req.user.id, 'DUE_DATE_SET', dueDate ? `Due date set to ${parsedDate.toDateString()}` : 'Due date cleared');

    return ApiResponse.success(res, 200, "Due date updated successfully", updated);
  } catch (error) {
    return next(error);
  }
};

export const getActivityLogController = async (req, res, next) => {
  try {
    const { id } = req.params;

    const whereClause = { id, isDeleted: false };
    if (req.user.role !== "SUPER_ADMIN") {
      whereClause.organizationId = req.user.organizationId;
    }

    const ticket = await prisma.ticket.findFirst({ where: whereClause });
    if (!ticket) return ApiResponse.error(res, 404, "Ticket not found");

    const logs = await prisma.activityLog.findMany({
      where: { ticketId: id },
      include: { user: { select: { id: true, name: true, role: true } } },
      orderBy: { createdAt: 'asc' },
    });

    return ApiResponse.success(res, 200, "Activity log fetched successfully", logs);
  } catch (error) {
    return next(error);
  }
};

// ── NEW: Update ticket title/description/tags/category ─────────────────────
export const updateTicketController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const updateData = updateTicketSchema.parse(req.body);

    const whereClause = { id, isDeleted: false };
    if (req.user.role !== "SUPER_ADMIN") {
      whereClause.organizationId = req.user.organizationId;
    }

    const ticket = await prisma.ticket.findFirst({ where: whereClause });
    if (!ticket) return ApiResponse.error(res, 404, "Ticket not found");

    // Only ticket owner, ADMIN, or SUPER_ADMIN can edit
    if (req.user.role === "USER" && ticket.userId !== req.user.id) {
      return ApiResponse.error(res, 403, "Forbidden");
    }

    const updated = await prisma.ticket.update({
      where: { id },
      data: updateData,
    });

    logActivity(id, req.user.id, 'EDITED', 'Ticket details updated');

    return ApiResponse.success(res, 200, "Ticket updated successfully", updated);
  } catch (error) {
    return next(error);
  }
};

// ── NEW: Delete a single attachment ────────────────────────────────────────
export const deleteAttachmentController = async (req, res, next) => {
  try {
    const { id: ticketId, attachmentId } = req.params;

    const whereClause = { id: ticketId, isDeleted: false };
    if (req.user.role !== "SUPER_ADMIN") {
      whereClause.organizationId = req.user.organizationId;
    }

    const ticket = await prisma.ticket.findFirst({ where: whereClause });
    if (!ticket) return ApiResponse.error(res, 404, "Ticket not found");

    // Only ticket owner or ADMIN/SUPER_ADMIN can delete attachments
    if (req.user.role === "USER" && ticket.userId !== req.user.id) {
      return ApiResponse.error(res, 403, "Forbidden");
    }

    const attachment = await prisma.attachment.findFirst({
      where: { id: attachmentId, ticketId },
    });
    if (!attachment) return ApiResponse.error(res, 404, "Attachment not found");

    // Delete physical file (local dev) or Cloudinary (production)
    if (isProduction) {
      // Extract public_id from cloudinary URL
      try {
        const parts = attachment.filePath.split('/');
        const publicIdWithExt = parts.slice(-2).join('/'); // folder/filename
        const publicId = publicIdWithExt.replace(/\.[^/.]+$/, '');
        await cloudinary.uploader.destroy(publicId);
      } catch (_) { /* ignore if already deleted */ }
    } else {
      try {
        if (fs.existsSync(attachment.filePath)) {
          fs.unlinkSync(attachment.filePath);
        }
      } catch (_) { /* ignore if already deleted */ }
    }

    await prisma.attachment.delete({ where: { id: attachmentId } });

    logActivity(ticketId, req.user.id, 'ATTACHMENT_DELETED', `Attachment "${attachment.fileName}" removed`);

    return ApiResponse.success(res, 200, "Attachment deleted successfully", { id: attachmentId });
  } catch (error) {
    return next(error);
  }
};
