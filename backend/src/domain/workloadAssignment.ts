export interface EligibleAgentCandidate {
  userId: string;
  name: string;
  email: string;
  organizationId: string;
  isAvailable: boolean;
  maxCapacity: number;
  openWork: number;
  lastAssignedAt: Date | null;
}

export interface AtRiskTicketCandidate {
  id: string;
  title: string;
  status: string;
  priority: string;
  organizationId: string;
  createdAt: Date;
  slaDueAt: Date | null;
  assignedToId: string | null;
  version: number;
}

export interface AtRiskQueueItem<T extends AtRiskTicketCandidate = AtRiskTicketCandidate> {
  ticket: T;
  reason: 'OVERDUE' | 'DUE_SOON' | 'ON_TRACK' | 'NO_DEADLINE';
}

/**
 * Selects the best available same-tenant agent with remaining capacity:
 * lowest (openWork / maxCapacity), breaking ties by oldest lastAssignedAt (nulls first),
 * then lexicographical userId.
 */
export function selectWorkloadAgent(
  candidates: readonly EligibleAgentCandidate[],
  ticketOrganizationId: string
): EligibleAgentCandidate | null {
  const eligible = candidates.filter(
    (c) =>
      c.organizationId === ticketOrganizationId &&
      c.isAvailable &&
      c.maxCapacity > 0 &&
      c.openWork < c.maxCapacity
  );

  if (eligible.length === 0) {
    return null;
  }

  eligible.sort((a, b) => {
    const ratioA = a.openWork / a.maxCapacity;
    const ratioB = b.openWork / b.maxCapacity;
    if (ratioA !== ratioB) return ratioA - ratioB;

    const timeA = a.lastAssignedAt ? a.lastAssignedAt.getTime() : Number.NEGATIVE_INFINITY;
    const timeB = b.lastAssignedAt ? b.lastAssignedAt.getTime() : Number.NEGATIVE_INFINITY;
    if (timeA !== timeB) return timeA - timeB;

    return a.userId.localeCompare(b.userId);
  });

  return eligible[0];
}

/**
 * Sorts and paginates open tickets for the At-Risk queue:
 * overdue first, then nearest deadline, then oldest createdAt, then id.
 * Tickets with no deadline are grouped separately.
 */
export function buildAtRiskQueue<T extends AtRiskTicketCandidate>(
  tickets: readonly T[],
  asOf: Date,
  cursor?: string | null,
  limit = 20
): {
  items: Array<AtRiskQueueItem<T>>;
  noDeadlineItems: Array<AtRiskQueueItem<T>>;
  asOf: string;
  nextCursor: string | null;
} {
  const openTickets = tickets.filter((t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS');
  const withDeadline = openTickets.filter((t) => t.slaDueAt !== null);
  const withoutDeadline = openTickets.filter((t) => t.slaDueAt === null);

  withDeadline.sort((a, b) => {
    const dueA = a.slaDueAt!.getTime();
    const dueB = b.slaDueAt!.getTime();
    if (dueA !== dueB) return dueA - dueB;

    const createdA = a.createdAt.getTime();
    const createdB = b.createdAt.getTime();
    if (createdA !== createdB) return createdA - createdB;

    return a.id.localeCompare(b.id);
  });

  withoutDeadline.sort((a, b) => {
    const createdA = a.createdAt.getTime();
    const createdB = b.createdAt.getTime();
    if (createdA !== createdB) return createdA - createdB;
    return a.id.localeCompare(b.id);
  });

  let startIndex = 0;
  if (cursor) {
    const idx = withDeadline.findIndex((t) => t.id === cursor);
    if (idx >= 0) {
      startIndex = idx + 1;
    }
  }

  const pageSlice = withDeadline.slice(startIndex, startIndex + limit);
  const hasMore = startIndex + limit < withDeadline.length;
  const nextCursor = hasMore && pageSlice.length > 0 ? pageSlice[pageSlice.length - 1].id : null;

  const soonThresholdMs = 2 * 60 * 60 * 1000;
  const items: Array<AtRiskQueueItem<T>> = pageSlice.map((ticket) => {
    const msLeft = ticket.slaDueAt!.getTime() - asOf.getTime();
    const reason = msLeft < 0 ? 'OVERDUE' : msLeft <= soonThresholdMs ? 'DUE_SOON' : 'ON_TRACK';
    return { ticket, reason };
  });

  const noDeadlineItems: Array<AtRiskQueueItem<T>> = withoutDeadline.map((ticket) => ({
    ticket,
    reason: 'NO_DEADLINE',
  }));

  return {
    items,
    noDeadlineItems,
    asOf: asOf.toISOString(),
    nextCursor,
  };
}
