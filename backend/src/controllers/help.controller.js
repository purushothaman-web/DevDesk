import { z } from 'zod';
import { prisma } from '../db/client.js';
import { ApiResponse } from '../utils/response.js';
import { filterVisibleArticles, validateArticleTransition } from '../domain/selfService.ts';

const STAFF_ROLES = new Set(['AGENT', 'ADMIN', 'SUPER_ADMIN']);

const createArticleSchema = z.object({
  slug: z.string().trim().min(2).max(120).regex(/^[a-z0-9-]+$/),
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().min(10).max(20000),
});

const statusSchema = z.object({
  status: z.enum(['DRAFT', 'REVIEWED', 'PUBLISHED']),
});

export const listArticlesController = async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    const orgId = req.user.organizationId;
    if (!orgId) {
      return ApiResponse.error(res, 400, 'Organization scope is required');
    }

    const isStaff = STAFF_ROLES.has(req.user.role);
    const all = await prisma.article.findMany({
      where: { organizationId: orgId },
      orderBy: { updatedAt: 'desc' },
    });

    let visible = filterVisibleArticles(all, orgId, isStaff);
    if (q) {
      visible = visible.filter(
        (a) => a.title.toLowerCase().includes(q) || a.body.toLowerCase().includes(q)
      );
    }

    return ApiResponse.success(res, 200, 'Articles fetched', visible);
  } catch (error) {
    return next(error);
  }
};

export const createArticleController = async (req, res, next) => {
  try {
    const { slug, title, body } = createArticleSchema.parse(req.body);
    const orgId = req.user.organizationId;
    if (!orgId) {
      return ApiResponse.error(res, 400, 'Organization scope is required');
    }

    const article = await prisma.article.create({
      data: {
        organizationId: orgId,
        slug,
        title,
        body,
        status: 'DRAFT',
        authorId: req.user.id,
      },
    });
    return ApiResponse.success(res, 201, 'Article draft created', article);
  } catch (error) {
    return next(error);
  }
};

export const updateArticleStatusController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status } = statusSchema.parse(req.body);

    const article = await prisma.article.findUnique({ where: { id } });
    if (!article || (req.user.role !== 'SUPER_ADMIN' && article.organizationId !== req.user.organizationId)) {
      return ApiResponse.error(res, 404, 'Article not found');
    }

    if (!validateArticleTransition(article.status, status)) {
      return ApiResponse.error(res, 400, `Invalid article transition from ${article.status} to ${status}`);
    }

    const updated = await prisma.article.update({
      where: { id },
      data: {
        status,
        reviewerId: status === 'REVIEWED' || status === 'PUBLISHED' ? req.user.id : article.reviewerId,
        publishedAt: status === 'PUBLISHED' ? new Date() : article.publishedAt,
      },
    });

    return ApiResponse.success(res, 200, 'Article status updated', updated);
  } catch (error) {
    return next(error);
  }
};
