export type ArticleStatus = 'DRAFT' | 'REVIEWED' | 'PUBLISHED';

export interface ArticleRecord {
  id: string;
  organizationId: string;
  slug: string;
  title: string;
  body: string;
  status: ArticleStatus;
}

export interface SatisfactionInviteRecord {
  id: string;
  ticketId: string;
  organizationId: string;
  expiresAt: Date;
  usedAt: Date | null;
  invalidatedAt: Date | null;
  rating: number | null;
  comment: string | null;
  receiptId: string | null;
}

const ARTICLE_TRANSITIONS: Record<ArticleStatus, ReadonlySet<ArticleStatus>> = {
  DRAFT: new Set(['REVIEWED']),
  REVIEWED: new Set(['DRAFT', 'PUBLISHED']),
  PUBLISHED: new Set(['DRAFT']),
};

export function validateArticleTransition(from: ArticleStatus, to: ArticleStatus): boolean {
  if (from === to) return true;
  return ARTICLE_TRANSITIONS[from]?.has(to) ?? false;
}

/**
 * Filters articles by tenant and publication state.
 * Foreign and unpublished articles stay hidden from requesters/guests.
 */
export function filterVisibleArticles<T extends ArticleRecord>(
  articles: readonly T[],
  organizationId: string,
  includeUnpublished: boolean
): T[] {
  return articles.filter((a) => {
    if (a.organizationId !== organizationId) return false;
    if (!includeUnpublished && a.status !== 'PUBLISHED') return false;
    return true;
  });
}

/**
 * Evaluates single-use, expiring satisfaction rating submission.
 * Repeated submission returns the existing receipt without duplicating data.
 */
export function evaluateSatisfactionSubmission(input: {
  invite: SatisfactionInviteRecord | null;
  now: Date;
  rating: number;
}):
  | { ok: true; idempotentReplay: true; receiptId: string; rating: number }
  | { ok: true; idempotentReplay: false }
  | { ok: false; statusCode: number; message: string } {
  const { invite, now, rating } = input;

  if (!invite || invite.invalidatedAt !== null || invite.expiresAt.getTime() < now.getTime()) {
    return {
      ok: false,
      statusCode: 410,
      message: 'Feedback link is invalid or expired',
    };
  }

  if (invite.usedAt !== null && invite.receiptId) {
    return {
      ok: true,
      idempotentReplay: true,
      receiptId: invite.receiptId,
      rating: invite.rating ?? rating,
    };
  }

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return {
      ok: false,
      statusCode: 400,
      message: 'Rating must be an integer between 1 and 5',
    };
  }

  return { ok: true, idempotentReplay: false };
}
