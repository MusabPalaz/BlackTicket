import type { Prisma } from '@prisma/client';

/**
 * Deleted accounts that can really be removed: past the window, and named by
 * nothing that is kept.
 *
 * An account that opened a case, wrote a note or appears in the audit trail is
 * part of that record, and the record has to be able to say who it was. Such an
 * account stays, invisible and unable to sign in, for as long as the record
 * does. In practice this removes accounts that were created or imported and
 * never used.
 *
 * Counting and removing both go through here, so the number an administrator
 * is shown is the number that goes.
 */
export function purgeableUsersWhere(cutoff: Date): Prisma.UserWhereInput {
  return {
    deletedAt: { not: null, lt: cutoff },
    auditLogs: { none: {} },
    reportedCases: { none: {} },
    assignedCases: { none: {} },
    caseMitre: { none: {} },
    createdLinks: { none: {} },
    createdTasks: { none: {} },
    assignedTasks: { none: {} },
    taskLogs: { none: {} },
    caseNotes: { none: {} },
    addedObservables: { none: {} },
    createdTemplates: { none: {} },
    apiKeys: { none: {} },
  };
}
