import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import {
  AuditAction,
  DEFAULT_TEAMS_SETTINGS,
  type TeamsEvent,
  type TeamsSettings,
  type Tlp,
  isTeamsWebhookUrl,
} from '@black-ticket/shared';
import type { AppEnv } from '../../common/config/env.config';
import { decryptSecret, encryptSecret } from '../../common/security/secret-box';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { describe } from '../mail/mail.service';
import { outboundBody } from '../notifications/outbound-body';
import { SettingsService } from '../settings/settings.service';
import { type TeamsMessage, teamsCard } from './teams.card';

const SETTING_KEY = 'teams.settings';
/** Keeps this address's key material apart from TOTP, OIDC and mail. */
const SECRET_PURPOSE = 'teams';
const JOB_TYPE = 'teams-message';

const BATCH = 10;
/** 1m, 5m, 25m, 2h… as for mail. */
const BACKOFF_BASE_MS = 60_000;
const TIMEOUT_MS = 15_000;
/** A message nobody could deliver for this long is no longer news. */
const FAILED_RETENTION_DAYS = 30;

interface ClaimedJob {
  id: string;
  payload: Prisma.JsonValue;
  attempts: number;
  maxAttempts: number;
}

interface Actor {
  id: string;
  ip: string | null;
  userAgent: string | null;
}

export interface TeamsPost {
  title: string;
  body?: string;
  /** In-app path, e.g. "/cases/<id>". */
  link: string;
  /** The case's TLP, for a message about one. */
  tlp?: Tlp;
}

/**
 * Queueing and delivery of Teams messages, built like outbound mail: what causes
 * a message only writes a row, so Teams being slow or down holds nothing up.
 */
@Injectable()
export class TeamsService {
  private readonly logger = new Logger(TeamsService.name);
  private readonly workerId = randomUUID();
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  // -------------------------------------------------------------- settings

  private async load(): Promise<TeamsSettings> {
    const stored = await this.settings.get<TeamsSettings>(SETTING_KEY, DEFAULT_TEAMS_SETTINGS);
    return { ...DEFAULT_TEAMS_SETTINGS, ...stored };
  }

  /** The settings as a screen may see them: the address never leaves the server. */
  private static toView(settings: TeamsSettings) {
    return {
      enabled: settings.enabled,
      webhookConfigured: settings.webhookUrl !== null,
      events: settings.events,
      updatedAt: settings.updatedAt,
    };
  }

  async view() {
    const [settings, pending, failed, lastFailure] = await Promise.all([
      this.load(),
      this.prisma.job.count({ where: { type: JOB_TYPE, status: 'PENDING' } }),
      this.prisma.job.count({ where: { type: JOB_TYPE, status: 'FAILED' } }),
      this.prisma.job.findFirst({
        where: { type: JOB_TYPE, lastError: { not: null } },
        orderBy: { updatedAt: 'desc' },
        select: { lastError: true },
      }),
    ]);
    return {
      ...TeamsService.toView(settings),
      pending,
      failed,
      lastError: lastFailure?.lastError ?? null,
    };
  }

  async update(
    input: { enabled: boolean; webhookUrl?: string; events: TeamsEvent[] },
    actor: Actor,
  ) {
    const current = await this.load();
    const submitted = input.webhookUrl?.trim();
    if (submitted && !isTeamsWebhookUrl(submitted)) {
      throw new BadRequestException(
        'That is not the address of a Teams workflow. Copy it from the workflow in Teams; it starts with https:// and is served by Microsoft.',
      );
    }

    // Left out means "keep the one you have": the screen is never given it back.
    const webhookUrl = submitted
      ? encryptSecret(submitted, this.masterKey(), SECRET_PURPOSE)
      : current.webhookUrl;
    if (input.enabled && !webhookUrl) {
      throw new BadRequestException('Enter the workflow address before switching posting on.');
    }

    const next: TeamsSettings = {
      enabled: input.enabled,
      webhookUrl,
      events: [...new Set(input.events)],
      updatedAt: new Date().toISOString(),
      updatedById: actor.id,
    };
    await this.settings.set(SETTING_KEY, next);

    await this.audit.record({
      action: AuditAction.SETTINGS_CHANGED,
      entityType: 'SystemSetting',
      entityId: SETTING_KEY,
      actorId: actor.id,
      actorIp: actor.ip,
      actorUserAgent: actor.userAgent,
      before: TeamsService.toView(current),
      after: TeamsService.toView(next),
      metadata: { webhookChanged: Boolean(submitted) },
    });
    return this.view();
  }

  /** Posts straight away, so the screen can show what Teams answered. */
  async test(): Promise<{ ok: boolean; detail: string }> {
    const settings = await this.load();
    if (!settings.webhookUrl) return { ok: false, detail: 'No workflow address is saved yet.' };
    try {
      await this.deliver(this.readUrl(settings.webhookUrl), {
        title: 'Test message from Black Ticket',
        body: 'If you can read this in the channel, the workflow address works.',
        url: this.absolute('/'),
      });
      return {
        ok: true,
        detail: 'Teams accepted the message. Check that it appeared in the channel.',
      };
    } catch (error) {
      return { ok: false, detail: describe(error) };
    }
  }

  // --------------------------------------------------------------- posting

  /**
   * Queues a message for the channel, or does nothing when posting is off or the
   * event is not wanted. Never throws: this is called from opening a case and from
   * the SLA sweep, and neither may fail over a chat message.
   */
  async post(event: TeamsEvent, message: TeamsPost): Promise<void> {
    try {
      const settings = await this.load();
      if (!settings.enabled || !settings.webhookUrl || !settings.events.includes(event)) return;

      const payload: TeamsMessage = {
        title: message.title,
        body: outboundBody(message.body ?? '', message.tlp),
        url: this.absolute(message.link),
      };
      await this.prisma.job.create({
        data: { type: JOB_TYPE, payload: payload as unknown as Prisma.InputJsonValue },
      });
    } catch (error) {
      this.logger.warn(`Could not queue a Teams message (${event}): ${describe(error)}`);
    }
  }

  @Cron(CronExpression.EVERY_10_SECONDS, { name: 'teams-drain' })
  async drain(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const settings = await this.load();
      if (!settings.enabled || !settings.webhookUrl) return 0;

      const jobs = await this.claim();
      if (jobs.length === 0) return 0;

      let sent = 0;
      for (const job of jobs) {
        try {
          const url = this.readUrl(settings.webhookUrl);
          await this.deliver(url, job.payload as unknown as TeamsMessage);
          // Nothing reads a delivered message, and it carries case content.
          await this.prisma.job.delete({ where: { id: job.id } });
          sent += 1;
        } catch (error) {
          await this.fail(job, error);
        }
      }
      return sent;
    } catch (error) {
      this.logger.error(`Teams drain failed: ${describe(error)}`);
      return 0;
    } finally {
      this.running = false;
    }
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: 'teams-prune' })
  async prune(): Promise<number> {
    const cutoff = new Date(Date.now() - FAILED_RETENTION_DAYS * 86_400_000);
    const { count } = await this.prisma.job.deleteMany({
      where: { type: JOB_TYPE, createdAt: { lt: cutoff } },
    });
    return count;
  }

  /**
   * Takes a batch in one statement, so two instances never post the same message.
   * Pushing `runAt` past the longest a batch can take is the lease: a process that
   * dies half-way leaves the row to be picked up again. The time is a parameter
   * for the reason given in the mail worker.
   */
  private claim(): Promise<ClaimedJob[]> {
    const now = new Date();
    const lease = new Date(now.getTime() + BATCH * TIMEOUT_MS + BACKOFF_BASE_MS);
    return this.prisma.$queryRaw<ClaimedJob[]>`
      UPDATE "job" AS j
         SET "lockedAt" = ${now}, "lockedBy" = ${this.workerId}, "runAt" = ${lease},
             "attempts" = j."attempts" + 1, "updatedAt" = ${now}
       WHERE j."id" IN (
         SELECT c."id" FROM "job" AS c
          WHERE c."type" = ${JOB_TYPE} AND c."status" = 'PENDING' AND c."runAt" <= ${now}
          ORDER BY c."runAt" ASC
          LIMIT ${BATCH}
          FOR UPDATE SKIP LOCKED
       )
      RETURNING j."id", j."payload", j."attempts", j."maxAttempts";
    `;
  }

  private async fail(job: ClaimedJob, error: unknown): Promise<void> {
    const exhausted = job.attempts >= job.maxAttempts;
    await this.prisma.job.update({
      where: { id: job.id },
      data: {
        status: exhausted ? 'FAILED' : 'PENDING',
        lastError: describe(error).slice(0, 500),
        lockedAt: null,
        lockedBy: null,
        runAt: new Date(Date.now() + BACKOFF_BASE_MS * 5 ** (job.attempts - 1)),
      },
    });
    if (exhausted) this.logger.warn(`Giving up on Teams message ${job.id}: ${describe(error)}`);
  }

  private async deliver(url: string, message: TeamsMessage): Promise<void> {
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(teamsCard(message)),
        // The host was checked; a redirect would lead to one that was not.
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      // Never the address, which is what authorises posting to the channel — so the
      // original error, which may name it, is not attached either.
      const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
      // eslint-disable-next-line preserve-caught-error
      throw new Error(`Could not reach Teams: ${describe(cause).replaceAll(url, 'the address')}`);
    }
    if (!response.ok) {
      throw new Error(
        `Teams answered HTTP ${response.status}. ${
          [401, 403, 404, 410].includes(response.status)
            ? 'The workflow was removed or its address changed; copy the address again.'
            : 'Check the run history of the workflow in Teams.'
        }`,
      );
    }
  }

  private readUrl(cipher: string): string {
    try {
      return decryptSecret(cipher, this.masterKey(), SECRET_PURPOSE);
    } catch {
      throw new Error('The stored workflow address cannot be read. Enter it again.');
    }
  }

  private absolute(path: string): string {
    return `${this.config.get('WEB_BASE_URL', { infer: true })}${path}`;
  }

  private masterKey(): string {
    return this.config.get('TOTP_ENCRYPTION_KEY', { infer: true });
  }
}
