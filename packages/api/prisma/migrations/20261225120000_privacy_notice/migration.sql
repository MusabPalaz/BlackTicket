-- The organisation's own privacy notice, one file per language.
--
-- Kept in the database rather than on a volume: the backup then holds it, and the
-- API container still writes nothing to disk.

-- CreateTable
CREATE TABLE "privacy_notice" (
    "language" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "content" BYTEA NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "privacy_notice_pkey" PRIMARY KEY ("language")
);
