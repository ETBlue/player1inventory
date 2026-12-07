-- Adds "AccessToken": a person's personal access tokens for the MCP endpoint.
-- Design: docs/global/mcp/2026-12-06-mcp-shopping-design.md, section 9.1.
-- Plan: docs/global/mcp/2026-12-06-mcp-shopping-plan.md, PR 2a, task 2a.1.
--
-- A new, empty table. It is additive only: no existing row changes, so the
-- server deployed before this migration keeps working against the new
-- database. It names only "User" and "Household", which earlier migrations
-- created.
--
-- "tokenHash" is the hex SHA-256 of the whole token. The plain token is never
-- stored. The UNIQUE index lets the MCP endpoint find a token's row with one
-- indexed read.
--
-- Both foreign keys are ON DELETE CASCADE:
--   - "userId": `/e2e/cleanup` deletes "User" rows. Production never deletes
--     one (a deleted account sets "deletedAt"), so the Clerk webhook revokes
--     that person's tokens instead.
--   - "householdId": a deleted household takes its tokens. A token could not
--     read anything there any more.
--
-- The SQL below is the output of
--   prisma migrate diff --from-schema-datamodel <schema before this PR>
--     --to-schema-datamodel prisma/schema.prisma --script

-- CreateTable
CREATE TABLE "AccessToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "lastFour" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "AccessToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AccessToken_tokenHash_key" ON "AccessToken"("tokenHash");

-- CreateIndex
CREATE INDEX "AccessToken_userId_idx" ON "AccessToken"("userId");

-- CreateIndex
CREATE INDEX "AccessToken_householdId_idx" ON "AccessToken"("householdId");

-- AddForeignKey
ALTER TABLE "AccessToken" ADD CONSTRAINT "AccessToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessToken" ADD CONSTRAINT "AccessToken_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;
