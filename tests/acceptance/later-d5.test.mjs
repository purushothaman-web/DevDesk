import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterVisibleArticles,
  validateArticleTransition,
  evaluateSatisfactionSubmission,
} from '../../backend/src/domain/selfService.ts';

test('[LATER1] hides unpublished and foreign articles, returns single receipt on repeat rating, invalidates on reopen', () => {
  const articles = [
    { id: 'a1', organizationId: 'org-a', slug: 'pub', title: 'Published', body: 'Body', status: 'PUBLISHED' },
    { id: 'a2', organizationId: 'org-a', slug: 'draft', title: 'Draft', body: 'Body', status: 'DRAFT' },
    { id: 'a3', organizationId: 'org-b', slug: 'foreign', title: 'Foreign', body: 'Body', status: 'PUBLISHED' },
  ];

  const requesterVisible = filterVisibleArticles(articles, 'org-a', false);
  assert.deepEqual(
    requesterVisible.map((a) => a.id),
    ['a1']
  );

  assert.equal(validateArticleTransition('DRAFT', 'PUBLISHED'), false, 'Must go through REVIEWED');
  assert.equal(validateArticleTransition('DRAFT', 'REVIEWED'), true);
  assert.equal(validateArticleTransition('REVIEWED', 'PUBLISHED'), true);

  const now = new Date('2026-12-26T12:00:00Z');
  const activeInvite = {
    id: 'inv-1',
    ticketId: 't-1',
    organizationId: 'org-a',
    expiresAt: new Date('2026-12-27T12:00:00Z'),
    usedAt: null,
    invalidatedAt: null,
    rating: null,
    comment: null,
    receiptId: null,
  };

  const first = evaluateSatisfactionSubmission({ invite: activeInvite, now, rating: 5 });
  assert.equal(first.ok, true);
  assert.equal(first.idempotentReplay, false);

  // Repeat submission returns one receipt
  const usedInvite = {
    ...activeInvite,
    usedAt: now,
    rating: 5,
    receiptId: 'rcpt-123',
  };
  const repeat = evaluateSatisfactionSubmission({ invite: usedInvite, now, rating: 4 });
  assert.equal(repeat.ok, true);
  assert.equal(repeat.idempotentReplay, true);
  assert.equal(repeat.receiptId, 'rcpt-123');

  // Reopening invalidates outstanding invitation
  const reopenedInvite = { ...activeInvite, invalidatedAt: now };
  const afterReopen = evaluateSatisfactionSubmission({ invite: reopenedInvite, now, rating: 5 });
  assert.equal(afterReopen.ok, false);
  assert.equal(afterReopen.statusCode, 410);
});
