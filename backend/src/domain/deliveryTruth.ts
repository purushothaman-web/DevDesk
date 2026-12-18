export type DeliveryStatus =
  | 'QUEUED'
  | 'LEASED'
  | 'ACCEPTED'
  | 'FAILED'
  | 'UNCERTAIN'
  | 'CANCELLED';

export type DeliveryOutcome = 'FAILED' | 'UNCERTAIN';

export const MAX_DELIVERY_ATTEMPTS = 3;
export const DEFAULT_LEASE_MS = 30_000;

const AMBIGUOUS_CODES = new Set([
  'ETIMEDOUT',
  'ESOCKETTIMEDOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'ECONNRESET',
  'EPIPE',
  'AMBIGUOUS_TIMEOUT',
]);

/**
 * Distinguishes confirmed provider rejections (retryable) from ambiguous
 * timeouts/disconnects (quarantined until manual reconciliation).
 */
export function classifyDeliveryError(error: unknown): {
  outcome: DeliveryOutcome;
  reason: string;
} {
  if (error && typeof error === 'object') {
    const err = error as { code?: unknown; message?: unknown; ambiguous?: unknown };
    const code = typeof err.code === 'string' ? err.code : '';
    const message = typeof err.message === 'string' ? err.message : 'Transport failure';

    if (err.ambiguous === true || AMBIGUOUS_CODES.has(code) || /timeout|timed out/i.test(message)) {
      return { outcome: 'UNCERTAIN', reason: code ? `${code}: ${message}` : message };
    }
    return { outcome: 'FAILED', reason: code ? `${code}: ${message}` : message };
  }
  return { outcome: 'FAILED', reason: String(error ?? 'Unknown transport failure') };
}

/**
 * Computes exponential backoff in milliseconds for retryable delivery failures.
 */
export function computeBackoffMs(attempts: number, baseMs = 30_000): number {
  const safeAttempts = Math.max(1, attempts);
  return baseMs * 2 ** (safeAttempts - 1);
}
