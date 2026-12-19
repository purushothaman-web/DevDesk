import { z } from 'zod';

export const assignTicketSchema = z.object({
  mode: z.enum(['auto', 'manual']).optional().default('manual'),
  assignedToId: z.string().uuid('AssignedToId must be a valid UUID').nullable().optional(),
  expectedVersion: z.number().int().nonnegative().optional(),
  requestId: z.string().trim().min(1).max(128).optional(),
  reason: z.string().trim().min(3, 'Override reason must be at least 3 characters').max(500).optional(),
});
