-- Failed sign-ins counted per account and address.
--
-- Counting them on the account alone let anyone who knew a username lock its
-- owner out: five wrong passwords from anywhere, repeated every quarter of an
-- hour. Each address now has its own count and its own lock, and the count on
-- the account is a second, higher ceiling for guesses spread over many of them.

-- CreateTable
CREATE TABLE "sign_in_source" (
    "userId" UUID NOT NULL,
    "source" TEXT NOT NULL,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "lastFailedAt" TIMESTAMP(3),
    "lockedUntil" TIMESTAMP(3),
    "lastSuccessAt" TIMESTAMP(3),

    CONSTRAINT "sign_in_source_pkey" PRIMARY KEY ("userId","source")
);

-- AddForeignKey
ALTER TABLE "sign_in_source" ADD CONSTRAINT "sign_in_source_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A lock is no longer a status.
--
-- Locking used to overwrite the status, DISABLED included, and the next
-- sign-in after the lock ran out turned LOCKED into ACTIVE: a disabled account
-- could switch itself back on. `lockedUntil` alone now says an account is
-- locked. Rows still marked LOCKED get back the status they had: DISABLED where
-- the directory or the last recorded decision says so, ACTIVE otherwise.
UPDATE "user" AS u
   SET "status" = CASE
         WHEN u."disabledByDirectory" THEN 'DISABLED'::"UserStatus"
         WHEN (
           SELECT a."after"->>'status'
             FROM "audit_log" AS a
            WHERE a."entityType" = 'User'
              AND a."entityId" = u."id"::text
              AND a."after"->>'status' IS NOT NULL
            ORDER BY a."createdAt" DESC
            LIMIT 1
         ) = 'DISABLED' THEN 'DISABLED'::"UserStatus"
         ELSE 'ACTIVE'::"UserStatus"
       END
 WHERE u."status" = 'LOCKED';
