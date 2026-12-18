export interface LegacyTicketRow {
  id: string;
  userId: string;
}

export interface LegacyUserRow {
  id: string;
  organizationId: string | null;
}

export interface MigrationPlanResult {
  resolved: Array<{ ticketId: string; organizationId: string }>;
  quarantined: Array<{ ticketId: string; userId: string; reason: string }>;
  totalTickets: number;
  resolvedCount: number;
  unresolvedCount: number;
  canCutover: boolean;
}

/**
 * Plans a safe pre-tenant to multi-tenant backfill: maps tickets via trusted user
 * membership, quarantines unmapped owners, and blocks NOT NULL cutover until zero
 * unresolved rows remain.
 */
export function planLegacyTenantBackfill(
  tickets: readonly LegacyTicketRow[],
  users: readonly LegacyUserRow[]
): MigrationPlanResult {
  const userOrgById = new Map<string, string | null>();
  for (const user of users) {
    userOrgById.set(user.id, user.organizationId);
  }

  const resolved: Array<{ ticketId: string; organizationId: string }> = [];
  const quarantined: Array<{ ticketId: string; userId: string; reason: string }> = [];

  for (const ticket of tickets) {
    if (!userOrgById.has(ticket.userId)) {
      quarantined.push({
        ticketId: ticket.id,
        userId: ticket.userId,
        reason: 'ORPHAN_OWNER',
      });
      continue;
    }
    const orgId = userOrgById.get(ticket.userId);
    if (!orgId) {
      quarantined.push({
        ticketId: ticket.id,
        userId: ticket.userId,
        reason: 'UNMAPPED_ORGANIZATION',
      });
      continue;
    }
    resolved.push({ ticketId: ticket.id, organizationId: orgId });
  }

  return {
    resolved,
    quarantined,
    totalTickets: tickets.length,
    resolvedCount: resolved.length,
    unresolvedCount: quarantined.length,
    canCutover: quarantined.length === 0 && resolved.length === tickets.length,
  };
}
