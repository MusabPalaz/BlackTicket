import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  AuditAction,
  CaseStatus,
  MailTemplate,
  type Tlp,
  formatCaseNumber,
  mentionedUsernames,
} from '@black-ticket/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { ActorContext } from './cases.service';

const AUTHOR = { select: { id: true, username: true, fullName: true } } as const;

/**
 * Free notes on a case: what was tried, who was called, what is being waited for.
 *
 * Anyone who works cases may write one, not only the owner — the colleague
 * mentioned in a note has to be able to answer it. Like task answers they are a
 * record, so they are never edited or removed.
 */
@Injectable()
export class CaseNotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(caseId: string) {
    await this.caseOrThrow(caseId);
    const notes = await this.prisma.caseNote.findMany({
      where: { caseId },
      include: { author: AUTHOR },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return {
      items: notes.map((note) => ({
        id: note.id,
        body: note.body,
        author: note.author,
        createdAt: note.createdAt.toISOString(),
      })),
    };
  }

  async add(caseId: string, body: string, actor: ActorContext) {
    const row = await this.caseOrThrow(caseId);
    if (row.status === CaseStatus.CLOSED) {
      throw new BadRequestException('Reopen the case before adding a note.');
    }

    const text = body.trim();
    if (!text) throw new BadRequestException('A note cannot be empty.');

    const note = await this.prisma.caseNote.create({
      data: { caseId, authorId: actor.user.id, body: text },
      include: { author: AUTHOR },
    });
    // Conditional, so a note never moves a first response already recorded.
    await this.prisma.case.updateMany({
      where: { id: caseId, firstResponseAt: null },
      data: { firstResponseAt: new Date() },
    });

    await this.audit.record({
      action: AuditAction.CREATE,
      entityType: 'CaseNote',
      entityId: note.id,
      actorId: actor.user.id,
      actorIp: actor.ip,
      actorUserAgent: actor.userAgent,
      metadata: { caseId },
    });

    const mentioned = await this.notifyMentioned(row, text, actor);

    return {
      id: note.id,
      body: note.body,
      author: note.author,
      createdAt: note.createdAt.toISOString(),
      mentioned,
    };
  }

  /** Tells the people a note addresses, and returns their usernames. */
  private async notifyMentioned(
    row: Awaited<ReturnType<CaseNotesService['caseOrThrow']>>,
    text: string,
    actor: ActorContext,
  ): Promise<string[]> {
    const names = mentionedUsernames(text);
    if (names.length === 0) return [];

    const people = await this.prisma.user.findMany({
      where: {
        username: { in: names },
        id: { not: actor.user.id },
        deletedAt: null,
        status: 'ACTIVE',
      },
      select: { id: true, username: true },
    });
    await this.notifications.createMany(
      people.map((person) => person.id),
      {
        type: 'CASE_MENTION',
        title: `${actor.user.fullName} mentioned you on ${formatCaseNumber(row.number, row.createdAt)}`,
        body: `${row.severity} · ${row.title}`,
        link: `/cases/${row.id}?tab=notes`,
        email: MailTemplate.CASE_MENTION,
        tlp: row.tlp as Tlp,
      },
    );
    return people.map((person) => person.username);
  }

  private async caseOrThrow(id: string) {
    const row = await this.prisma.case.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true,
        number: true,
        title: true,
        severity: true,
        status: true,
        tlp: true,
        createdAt: true,
      },
    });
    if (!row) throw new NotFoundException('Case not found');
    return row;
  }
}
