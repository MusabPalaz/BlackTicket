import type { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AppEnv } from '../../common/config/env.config';
import type { PrismaService } from '../../prisma/prisma.service';
import { SignInAttemptsService } from './sign-in-attempts.service';

const MINUTE = 60_000;
const HOME = '198.51.100.4';
const ATTACKER = '203.0.113.7';

interface SourceRow {
  userId: string;
  source: string;
  failedCount: number;
  lastFailedAt: Date | null;
  lockedUntil: Date | null;
  lastSuccessAt: Date | null;
}
type Key = { userId: string; source: string };
type Count = number | { increment: number };

const applied = (current: number, change: Count | undefined) =>
  change === undefined ? current : typeof change === 'number' ? change : current + change.increment;

/** The two tables, with increments and conditional updates as the database does them. */
function harness(isRecoveryAccount = false) {
  const user = {
    id: 'user-1',
    status: 'ACTIVE',
    isRecoveryAccount,
    failedLoginCount: 0,
    lockedUntil: null as Date | null,
  };
  const rows = new Map<string, SourceRow>();

  const prisma = {
    signInSource: {
      findUnique: async ({ where }: { where: { userId_source: Key } }) =>
        rows.get(where.userId_source.source) ?? null,
      upsert: async (args: {
        where: { userId_source: Key };
        create: Partial<SourceRow> & Key;
        update: Omit<Partial<SourceRow>, 'failedCount'> & { failedCount?: Count };
      }) => {
        const { source } = args.where.userId_source;
        const row = rows.get(source);
        if (!row) {
          const empty = { failedCount: 0, lastFailedAt: null, lockedUntil: null, lastSuccessAt: null };
          rows.set(source, { ...empty, ...args.create });
        } else {
          const failedCount = applied(row.failedCount, args.update.failedCount);
          Object.assign(row, args.update, { failedCount });
        }
        return { ...rows.get(source)! };
      },
      updateMany: async (args: {
        where: Key & { lastFailedAt?: { lt: Date }; failedCount?: { gte: number } };
        data: Partial<SourceRow>;
      }) => {
        const row = rows.get(args.where.source);
        const { lastFailedAt, failedCount } = args.where;
        const matches =
          row &&
          (!lastFailedAt || (row.lastFailedAt !== null && row.lastFailedAt < lastFailedAt.lt)) &&
          (!failedCount || row.failedCount >= failedCount.gte);
        if (matches) Object.assign(row, args.data);
        return { count: matches ? 1 : 0 };
      },
    },
    user: {
      update: async ({ data }: { data: { failedLoginCount: Count } }) => {
        user.failedLoginCount = applied(user.failedLoginCount, data.failedLoginCount);
        return { failedLoginCount: user.failedLoginCount };
      },
      updateMany: async (args: {
        where: { failedLoginCount: { gte: number } };
        data: { failedLoginCount: number; lockedUntil: Date };
      }) => {
        if (user.failedLoginCount < args.where.failedLoginCount.gte) return { count: 0 };
        Object.assign(user, args.data);
        return { count: 1 };
      },
    },
  };
  const limits: Record<string, number> = {
    LOGIN_MAX_ATTEMPTS: 5,
    LOGIN_ACCOUNT_MAX_ATTEMPTS: 50,
    LOGIN_LOCK_MINUTES: 15,
  };
  const service = new SignInAttemptsService(
    prisma as unknown as PrismaService,
    { get: (key: string) => limits[key] } as unknown as ConfigService<AppEnv, true>,
  );
  const fail = (ip: string, times = 1, reason: 'BAD_PASSWORD' | 'BAD_TOTP' = 'BAD_PASSWORD') =>
    Promise.all(Array.from({ length: times }, () => service.recordFailure(user, ip, reason)));
  /** Ten addresses, five guesses each: enough to reach the account's own limit. */
  const failFromEverywhere = async (reason: 'BAD_PASSWORD' | 'BAD_TOTP' = 'BAD_PASSWORD') => {
    const outcomes = [];
    for (let n = 1; n <= 10; n += 1) outcomes.push(...(await fail(`192.0.2.${n}`, 5, reason)));
    return outcomes;
  };
  return { service, user, rows, fail, failFromEverywhere };
}

describe('SignInAttemptsService', () => {
  let h: ReturnType<typeof harness>;
  beforeEach(() => {
    h = harness();
  });

  it('locks out the address that guesses, and nobody else', async () => {
    const outcomes = await h.fail(ATTACKER, 5);

    expect(outcomes.filter((outcome) => outcome.locked === 'ADDRESS')).toHaveLength(1);
    await expect(h.service.isLockedOut(h.user, ATTACKER)).resolves.toBe(true);
    await expect(h.service.isLockedOut(h.user, HOME)).resolves.toBe(false);
    expect(h.user.lockedUntil).toBeNull();
  });

  it('never touches the status, so a lock running out cannot re-enable an account', async () => {
    h.user.status = 'DISABLED';
    await h.fail(ATTACKER, 5);
    await h.failFromEverywhere();

    expect(h.user.lockedUntil).not.toBeNull();
    expect(h.user.status).toBe('DISABLED');
  });

  it('locks the account once guesses from many addresses add up', async () => {
    const outcomes = await h.failFromEverywhere();

    expect(outcomes.filter((outcome) => outcome.locked === 'ACCOUNT')).toHaveLength(1);
    await expect(h.service.isLockedOut(h.user, '192.0.2.200')).resolves.toBe(true);
  });

  it('leaves an address the owner has used open during an account lock', async () => {
    await h.service.recordSuccess(h.user.id, HOME);
    await h.failFromEverywhere();

    await expect(h.service.isLockedOut(h.user, HOME)).resolves.toBe(false);
    await h.fail(HOME, 5);
    await expect(h.service.isLockedOut(h.user, HOME)).resolves.toBe(true);
  });

  it('forgets a known address that has not been used for 90 days', async () => {
    await h.service.recordSuccess(h.user.id, HOME);
    h.rows.get(HOME)!.lastSuccessAt = new Date(Date.now() - 91 * 24 * 60 * MINUTE);
    await h.failFromEverywhere();

    await expect(h.service.isLockedOut(h.user, HOME)).resolves.toBe(true);
  });

  it('starts over once a lock period has passed without a failure', async () => {
    await h.fail(ATTACKER, 4);
    h.rows.get(ATTACKER)!.lastFailedAt = new Date(Date.now() - 16 * MINUTE);

    const [outcome] = await h.fail(ATTACKER);
    expect(outcome).toMatchObject({ attempts: 1, locked: null });
  });

  it('keeps the recovery account reachable however many passwords are guessed', async () => {
    const recovery = harness(true);
    await recovery.failFromEverywhere();
    await expect(recovery.service.isLockedOut(recovery.user, HOME)).resolves.toBe(false);
  });

  it('still locks the recovery account when its second factor is guessed', async () => {
    const recovery = harness(true);
    await recovery.failFromEverywhere('BAD_TOTP');
    await expect(recovery.service.isLockedOut(recovery.user, HOME)).resolves.toBe(true);
  });
});
