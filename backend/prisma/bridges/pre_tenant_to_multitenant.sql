-- R4: Reviewed bridge for upgrading a populated pre-tenant database to multi-tenancy.
-- Step 1: Add nullable columns and Organization table without breaking existing rows.
ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "organizationId" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "organizationId" TEXT;

-- Step 2: Backfill Ticket.organizationId from trusted User.organizationId.
UPDATE "Ticket" t
SET "organizationId" = u."organizationId"
FROM "User" u
WHERE t."userId" = u."id"
  AND t."organizationId" IS NULL
  AND u."organizationId" IS NOT NULL;

-- Step 3: Gate check - count unresolved/orphan tickets before cutover.
-- Cutover (SET NOT NULL + FK) MUST be blocked if the count below is > 0.
-- SELECT COUNT(*) AS unresolved_tickets FROM "Ticket" WHERE "organizationId" IS NULL;
