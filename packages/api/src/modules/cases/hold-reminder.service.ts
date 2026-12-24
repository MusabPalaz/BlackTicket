import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CaseStatus, MailTemplate, type Tlp, formatCaseNumber } from '@black-ticket/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

/**
 * Brings a case on hold back to somebody's attention on the date they chose.
 *
 * Separate from the SLA sweep: that one can be switched off for being noisy,
 * while this only ever says what a person asked to be told.
 */
@Injectable()
export class HoldReminderService {
  private readonly logger = new Logger(HoldReminderService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE, { name: 'hold-reminders' })
  async sweep(): Promise<number> {
    try {
      return await this.remind();
    } catch (error) {
      // Runs again in a minute; a failing pass must not take the process down.
      this.logger.error('Hold reminders failed', error instanceof Error ? error.stack : String(error));
      return 0;
    }
  }

  private async remind(): Promise<number> {
    const due = await this.prisma.case.findMany({
      where: {
        deletedAt: null,
        status: CaseStatus.PENDING,
        holdUntil: { lte: new Date() },
        holdReminderSentAt: null,
      },
      select: {
        id: true,
        number: true,
        title: true,
        severity: true,
        tlp: true,
        createdAt: true,
        holdUntil: true,
        assigneeId: true,
        reporterId: true,
      },
      take: 200,
    });

    let sent = 0;
    for (const row of due) {
      // Claimed first, on the date that was read: a second instance, or a new
      // date set in the meantime, must not produce a second or a stale reminder.
      const claimed = await this.prisma.case.updateMany({
        where: {
          id: row.id,
          status: CaseStatus.PENDING,
          holdUntil: row.holdUntil,
          holdReminderSentAt: null,
        },
        data: { holdReminderSentAt: new Date() },
      });
      if (claimed.count === 0) continue;

      await this.notifications.createMany(await this.recipientsFor(row), {
        type: 'CASE_HOLD_DUE',
        title: `${formatCaseNumber(row.number, row.createdAt)} is still on hold`,
        body: `${row.severity} · ${row.title}`,
        link: `/cases/${row.id}`,
        email: MailTemplate.CASE_HOLD_DUE,
        tlp: row.tlp as Tlp,
      });
      sent += 1;
    }
    return sent;
  }

  /** The owner; without one, whoever opened the case and the people who can assign it. */
  private async recipientsFor(row: {
    assigneeId: string | null;
    reporterId: string;
  }): Promise<string[]> {
    if (row.assigneeId) return [row.assigneeId];
    const leads = await this.prisma.user.findMany({
      where: { deletedAt: null, status: 'ACTIVE', role: { in: ['SOC_LEAD', 'ADMIN'] } },
      select: { id: true },
    });
    return [row.reporterId, ...leads.map((lead) => lead.id)];
  }
}
