import { z } from "zod";

const dayWindowSchema = z
  .object({
    start: z.string().regex(/^\d{2}:\d{2}$/),
    end: z.string().regex(/^\d{2}:\d{2}$/),
  })
  .nullable();

export const updateOrganizationSlaSchema = z.object({
  slaLowHours: z.number().int().min(1).max(720),
  slaMediumHours: z.number().int().min(1).max(720),
  slaHighHours: z.number().int().min(1).max(720),
  expectedVersion: z.number().int().positive().optional(),
  slaTimezone: z.string().min(1).max(100).optional(),
  businessWindows: z
    .object({
      sun: dayWindowSchema.optional(),
      mon: dayWindowSchema.optional(),
      tue: dayWindowSchema.optional(),
      wed: dayWindowSchema.optional(),
      thu: dayWindowSchema.optional(),
      fri: dayWindowSchema.optional(),
      sat: dayWindowSchema.optional(),
    })
    .nullable()
    .optional(),
  holidays: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(100).optional(),
});

export const previewSlaSchema = z.object({
  slaLowHours: z.number().int().min(1).max(720),
  slaMediumHours: z.number().int().min(1).max(720),
  slaHighHours: z.number().int().min(1).max(720),
  slaTimezone: z.string().min(1).max(100).optional(),
  businessWindows: updateOrganizationSlaSchema.shape.businessWindows,
  holidays: updateOrganizationSlaSchema.shape.holidays,
});
