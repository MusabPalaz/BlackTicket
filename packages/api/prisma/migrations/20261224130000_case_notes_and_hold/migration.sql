-- AlterTable
ALTER TABLE "case" ADD COLUMN     "holdReason" TEXT,
ADD COLUMN     "holdReminderSentAt" TIMESTAMP(3),
ADD COLUMN     "holdUntil" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "case_note" (
    "id" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "case_note_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "case_note_caseId_createdAt_idx" ON "case_note"("caseId", "createdAt");

-- CreateIndex
CREATE INDEX "case_status_holdUntil_idx" ON "case"("status", "holdUntil");

-- AddForeignKey
ALTER TABLE "case_note" ADD CONSTRAINT "case_note_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "case"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_note" ADD CONSTRAINT "case_note_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
