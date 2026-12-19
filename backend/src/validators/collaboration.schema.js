import { z } from 'zod';

export const createNoteSchema = z.object({
  body: z.string().trim().min(1, 'Note body is required').max(5000),
  mentionedUserIds: z.array(z.string().uuid()).max(20).optional().default([]),
});

export const proposeHandoffSchema = z.object({
  targetAgentId: z.string().uuid('Target agent ID must be a valid UUID'),
  note: z.string().trim().min(1, 'Handoff note is required').max(2000),
  expectedVersion: z.number().int().nonnegative().optional(),
  requestId: z.string().trim().min(1).max(128).optional(),
});

export const decideHandoffSchema = z.object({
  decision: z.enum(['ACCEPT', 'DECLINE']),
  requestId: z.string().trim().min(1).max(128).optional(),
});
