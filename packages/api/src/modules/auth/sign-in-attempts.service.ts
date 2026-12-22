import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { User } from '@prisma/client';
import type { AppEnv } from '../../common/config/env.config';
import { isLocked, signInSource } from '../../common/security/sign-in-lock';
import { PrismaService } from '../../prisma/prisma.service';

export type SignInFailure = 'BAD_PASSWORD' | 'BAD_TOTP';

export interface FailureOutcome {
  /** Failures from this address since its last success or lock. */
  attempts: number;
  /** What this failure locked, if it was the one that crossed a limit. */
  locked: 'ADDRESS' | 'ACCOUNT' | null;
  lockedForMinutes: number;
}

/** How long an address stays known after its last successful sign-in. */
const KNOWN_ADDRESS_MS = 90 * 86_400_000;

/**
 * Who is locked out of which account.
 *
 * Two limits. One address gets a handful of wrong attempts at an account and is
 * then locked out of that account, alone: the owner, elsewhere, notices
 * nothing. Guesses spread over many addresses are caught by a higher count on
 * the account, whose lock leaves open the addresses the owner has signed in
 * from before; those still answer to the first limit.
 *
 * Every count is an increment made by the database, never a value read
 * earlier and written back, so parallel guesses each count.
 */
@Injectable()
export class SignInAttemptsService {
  private readonly logger = new Logger(SignInAttemptsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  async isLockedOut(user: Pick<User, 'id' | 'lockedUntil'>, ip: string | null): Promise<boolean> {
    const row = await this.prisma.signInSource.findUnique({
      where: { userId_source: { userId: user.id, source: signInSource(ip) } },
    });
    if (isLocked(row?.lockedUntil)) return true;
    if (!isLocked(user.lockedUntil)) return false;

    const lastSuccess = row?.lastSuccessAt?.getTime() ?? 0;
    return Date.now() - lastSuccess >= KNOWN_ADDRESS_MS;
  }

  async recordFailure(
    user: Pick<User, 'id' | 'isRecoveryAccount'>,
    ip: string | null,
    reason: SignInFailure,
  ): Promise<FailureOutcome> {
    const lockedForMinutes = this.config.get('LOGIN_LOCK_MINUTES', { infer: true });
    const windowMs = lockedForMinutes * 60_000;
    const now = new Date();
    const until = new Date(now.getTime() + windowMs);
    const key = { userId: user.id, source: signInSource(ip) };

    // A count nobody has added to for a whole lock period has gone stale.
    await this.prisma.signInSource.updateMany({
      where: { ...key, lastFailedAt: { lt: new Date(now.getTime() - windowMs) } },
      data: { failedCount: 0, lastFailedAt: now },
    });
    const { failedCount: attempts } = await this.prisma.signInSource.upsert({
      where: { userId_source: key },
      create: { ...key, failedCount: 1, lastFailedAt: now },
      update: { failedCount: { increment: 1 }, lastFailedAt: now },
    });

    // Matching on the count makes one of several racing failures set the lock,
    // and record it, once.
    const maxPerAddress = this.config.get('LOGIN_MAX_ATTEMPTS', { infer: true });
    const addressLocked =
      attempts >= maxPerAddress &&
      (
        await this.prisma.signInSource.updateMany({
          where: { ...key, failedCount: { gte: maxPerAddress } },
          data: { failedCount: 0, lockedUntil: until },
        })
      ).count === 1;

    const accountLocked = await this.countAgainstAccount(user, reason, until);
    return {
      attempts,
      locked: accountLocked ? 'ACCOUNT' : addressLocked ? 'ADDRESS' : null,
      lockedForMinutes,
    };
  }

  private async countAgainstAccount(
    user: Pick<User, 'id' | 'isRecoveryAccount'>,
    reason: SignInFailure,
    until: Date,
  ): Promise<boolean> {
    /*
     * The break-glass account has to stay reachable from an address it was
     * never used from, on the day everything else is down, so wrong passwords
     * cannot lock it as a whole. A wrong code can: whoever sends one already
     * has the password, and a six-digit code does not survive guessing.
     */
    if (user.isRecoveryAccount && reason === 'BAD_PASSWORD') return false;

    const max = this.config.get('LOGIN_ACCOUNT_MAX_ATTEMPTS', { infer: true });
    const { failedLoginCount } = await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: { increment: 1 } },
      select: { failedLoginCount: true },
    });
    if (failedLoginCount < max) return false;

    const { count } = await this.prisma.user.updateMany({
      where: { id: user.id, failedLoginCount: { gte: max } },
      data: { failedLoginCount: 0, lockedUntil: until },
    });
    return count === 1;
  }

  /** Clears the address's count and remembers it as one the owner uses. */
  async recordSuccess(userId: string, ip: string | null): Promise<void> {
    const key = { userId, source: signInSource(ip) };
    const fresh = { failedCount: 0, lockedUntil: null, lastSuccessAt: new Date() };
    await this.prisma.signInSource.upsert({
      where: { userId_source: key },
      create: { ...key, ...fresh },
      update: fresh,
    });
  }

  /** Drops addresses that no longer decide anything. */
  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: 'sign-in-source-prune' })
  async prune(): Promise<number> {
    const dayAgo = new Date(Date.now() - 86_400_000);
    const knownSince = new Date(Date.now() - KNOWN_ADDRESS_MS);
    const { count } = await this.prisma.signInSource.deleteMany({
      where: {
        AND: [
          { OR: [{ lastSuccessAt: null }, { lastSuccessAt: { lt: knownSince } }] },
          { OR: [{ lastFailedAt: null }, { lastFailedAt: { lt: dayAgo } }] },
          { OR: [{ lockedUntil: null }, { lockedUntil: { lt: new Date() } }] },
        ],
      },
    });
    if (count > 0) this.logger.log(`Pruned ${count} stale sign-in address(es).`);
    return count;
  }
}
