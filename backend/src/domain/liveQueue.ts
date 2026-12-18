export interface TicketChangeEvent {
  seq: number;
  ticketId: string;
  organizationId: string;
  eventType: string;
  ticketVersion: number;
  assignedToId: string | null;
  status: string;
}

export interface QueueRow {
  id: string;
  version: number;
  assignedToId: string | null;
  status: string;
}

/**
 * Checks whether a client cursor is older than the earliest retained event window.
 */
export function isCursorExpired(afterSeq: number | null, minRetainedSeq: number | null): boolean {
  if (afterSeq === null || minRetainedSeq === null) return false;
  return afterSeq > 0 && afterSeq < minRetainedSeq - 1;
}

/**
 * Deduplicates and converges ticket queue rows against replayed or out-of-order
 * change events: only the highest ticketVersion per ticketId is applied, with zero
 * duplicate rows.
 */
export function convergeQueueChanges<T extends QueueRow>(
  rows: readonly T[],
  events: readonly TicketChangeEvent[],
  lastSeenSeq = 0
): { rows: T[]; nextCursor: number } {
  const byId = new Map<string, T>();
  for (const row of rows) {
    byId.set(row.id, { ...row });
  }

  let maxSeq = lastSeenSeq;
  const sorted = [...events].sort((a, b) => a.seq - b.seq);

  for (const ev of sorted) {
    if (ev.seq <= lastSeenSeq) {
      continue; // Deduplicate replayed event
    }
    if (ev.seq > maxSeq) {
      maxSeq = ev.seq;
    }

    const existing = byId.get(ev.ticketId);
    if (!existing) {
      continue;
    }
    if (ev.ticketVersion >= existing.version) {
      existing.version = ev.ticketVersion;
      existing.assignedToId = ev.assignedToId;
      existing.status = ev.status;
    }
  }

  return { rows: Array.from(byId.values()), nextCursor: maxSeq };
}

export function formatSseFrame(frame: { id?: string | number; event?: string; data: unknown }): string {
  const lines: string[] = [];
  if (frame.id !== undefined) lines.push(`id: ${frame.id}`);
  if (frame.event) lines.push(`event: ${frame.event}`);
  lines.push(`data: ${JSON.stringify(frame.data)}`);
  return `${lines.join('\n')}\n\n`;
}
