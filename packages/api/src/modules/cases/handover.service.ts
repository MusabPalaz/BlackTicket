import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AlertStatus, CaseStatus, formatCaseNumber } from '@black-ticket/shared';
import { PrismaService } from '../../prisma/prisma.service';

/** More open cases than anyone reads out at a shift change; the total is given too. */
const MAX_CASES = 200;
const NOTE_PREVIEW = 400;
const DUE_SOON_MS = 4 * 3_600_000;

/** Everything the next shift takes over, on one page: open work and what was last said on it. */
@Injectable()
export class HandoverService {
  constructor(private readonly prisma: PrismaService) {}

  async view() {
    const now = new Date();
    const open: Prisma.CaseWhereInput = {
      deletedAt: null,
      status: { in: [CaseStatus.NEW, CaseStatus.IN_PROGRESS, CaseStatus.PENDING] },
    };

    const [rows, total, unassigned, overdue, dueSoon, onHold, waitingAlerts, oldestAlert] =
      await Promise.all([
        this.prisma.case.findMany({
          where: open,
          orderBy: [{ slaDueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
          take: MAX_CASES,
          select: {
            id: true,
            number: true,
            title: true,
            status: true,
            severity: true,
            slaDueAt: true,
            holdReason: true,
            holdUntil: true,
            createdAt: true,
            assignee: { select: { id: true, username: true, fullName: true } },
            notes: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: { body: true, createdAt: true, author: { select: { fullName: true } } },
            },
          },
        }),
        this.prisma.case.count({ where: open }),
        this.prisma.case.count({ where: { ...open, assigneeId: null } }),
        this.prisma.case.count({ where: { ...open, slaDueAt: { lt: now } } }),
        this.prisma.case.count({
          where: { ...open, slaDueAt: { gte: now, lte: new Date(now.getTime() + DUE_SOON_MS) } },
        }),
        this.prisma.case.count({ where: { ...open, status: CaseStatus.PENDING } }),
        this.prisma.alert.count({ where: { status: AlertStatus.NEW } }),
        this.prisma.alert.findFirst({
          where: { status: AlertStatus.NEW },
          orderBy: { receivedAt: 'asc' },
          select: { receivedAt: true },
        }),
      ]);

    return {
      counts: { open: total, unassigned, overdue, dueSoon, onHold, waitingAlerts },
      oldestAlertAt: oldestAlert?.receivedAt.toISOString() ?? null,
      cases: rows.map(({ notes: [note], ...row }) => ({
        id: row.id,
        reference: formatCaseNumber(row.number, row.createdAt),
        title: row.title,
        status: row.status,
        severity: row.severity,
        assignee: row.assignee,
        slaDueAt: row.slaDueAt?.toISOString() ?? null,
        holdReason: row.holdReason,
        holdUntil: row.holdUntil?.toISOString() ?? null,
        lastNote: note
          ? {
              body:
                note.body.length > NOTE_PREVIEW
                  ? `${note.body.slice(0, NOTE_PREVIEW - 1).trimEnd()}…`
                  : note.body,
              author: note.author.fullName,
              createdAt: note.createdAt.toISOString(),
            }
          : null,
      })),
    };
  }
}
