import { ForbiddenException, type HttpException, UnauthorizedException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthMode, DEFAULT_AUTH_POLICY, type OidcConfig } from '@black-ticket/shared';
import type { PrismaService } from '../../prisma/prisma.service';
import type { PasswordService } from '../../common/security/password.service';
import type { AuditService } from '../audit/audit.service';
import type { SettingsService } from '../settings/settings.service';
import type { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import type { SignInAttemptsService } from './sign-in-attempts.service';
import type { TokenService } from './token.service';
import type { TotpService } from './totp.service';

const context = { ip: '203.0.113.7', userAgent: 'vitest' };
const RIGHT = 'harbor-quartz-lantern-97';

function harness(options: { lockedOut?: boolean; status?: string; sso?: boolean } = {}) {
  const user = {
    id: 'user-1',
    username: 'analyst',
    email: 'analyst@corp.example',
    fullName: 'An Analyst',
    passwordHash: 'stored-hash',
    role: 'ANALYST',
    status: options.status ?? 'ACTIVE',
    mustChangePassword: false,
    totpEnabled: false,
    totpRecoveryHash: [],
    failedLoginCount: 0,
    lockedUntil: null,
    lastLoginAt: null,
    tags: [],
    isRecoveryAccount: false,
    identityProvider: 'LOCAL',
  };

  const prisma = { user: { update: vi.fn(async ({ data }) => ({ ...user, ...data })) } };
  const users = {
    findByUsername: vi.fn(async () => user),
    getByIdOrThrow: vi.fn(async () => user),
  };
  const passwords = {
    hash: vi.fn(async () => 'decoy-hash'),
    verify: vi.fn(async () => false),
    verifyLocal: vi.fn(async (_hash: string | null, plain: string) => plain === RIGHT),
  };
  const tokens = {
    issuePair: vi.fn(async () => ({ accessToken: 'a', refreshToken: 'r', expiresIn: 900 })),
    revokeAllForUser: vi.fn(async () => 0),
    sessionStartedAt: vi.fn(async (): Promise<Date | null> => new Date()),
  };
  const audit = { record: vi.fn(async () => undefined) };
  const policy = options.sso
    ? { ...DEFAULT_AUTH_POLICY, mode: AuthMode.SSO, oidc: {} as OidcConfig }
    : DEFAULT_AUTH_POLICY;
  const settings = { getAuthPolicy: vi.fn(async () => policy) };
  const attempts = {
    isLockedOut: vi.fn(async () => options.lockedOut ?? false),
    recordFailure: vi.fn(async () => ({ attempts: 5, locked: 'ADDRESS', lockedForMinutes: 15 })),
    recordSuccess: vi.fn(async () => undefined),
  };
  const totp = {
    createSetup: vi.fn(() => ({ secret: 's', uri: 'u', encryptedSecret: 'e' })),
    consumeCode: vi.fn(async () => true),
    createRecoveryCodes: vi.fn(async () => ({ codes: ['c'], hashes: ['h'] })),
  };

  const service = new AuthService(
    prisma as unknown as PrismaService,
    users as unknown as UsersService,
    passwords as unknown as PasswordService,
    tokens as unknown as TokenService,
    totp as unknown as TotpService,
    audit as unknown as AuditService,
    settings as unknown as SettingsService,
    attempts as unknown as SignInAttemptsService,
  );
  return { service, user, prisma, passwords, tokens, audit, attempts };
}

async function failureOf(attempt: Promise<unknown>): Promise<unknown> {
  try {
    await attempt;
  } catch (error) {
    return error;
  }
  throw new Error('expected the sign-in to be refused');
}

describe('local sign-in while locked out', () => {
  let locked: ReturnType<typeof harness>;

  beforeEach(async () => {
    locked = harness({ lockedOut: true });
    await locked.service.onModuleInit();
  });

  it('answers the right password exactly as it answers a wrong one', async () => {
    const right = await failureOf(locked.service.login('analyst', RIGHT, undefined, context));
    const wrong = await failureOf(
      locked.service.login('analyst', 'wrong-guess', undefined, context),
    );

    expect(right).toBeInstanceOf(UnauthorizedException);
    expect(wrong).toBeInstanceOf(UnauthorizedException);
    expect((right as UnauthorizedException).getResponse()).toEqual(
      (wrong as UnauthorizedException).getResponse(),
    );
    expect(locked.tokens.issuePair).not.toHaveBeenCalled();
  });

  it('never checks a guess against the real password', async () => {
    await failureOf(locked.service.login('analyst', RIGHT, undefined, context));

    expect(locked.passwords.verifyLocal).not.toHaveBeenCalled();
    expect(locked.passwords.verify).toHaveBeenCalledWith('decoy-hash', RIGHT);
    expect(locked.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: expect.objectContaining({ reason: 'LOCKED' }) }),
    );
  });

  it('remembers the address of a successful sign-in', async () => {
    const open = harness();
    await open.service.onModuleInit();

    const result = await open.service.login('analyst', RIGHT, undefined, context);

    expect(result.accessToken).toBe('a');
    expect(open.attempts.recordSuccess).toHaveBeenCalledWith('user-1', context.ip);
  });
});

describe('wrong attempts', () => {
  it('leave the sessions and the status of the account alone, even when they lock', async () => {
    const { service, tokens, prisma, audit } = harness();

    await failureOf(service.login('analyst', 'wrong-guess', undefined, context));

    expect(tokens.revokeAllForUser).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ACCOUNT_LOCKED',
        metadata: expect.objectContaining({ scope: 'ADDRESS' }),
      }),
    );
  });

  it('a disabled account stays disabled, right password or not', async () => {
    const { service, prisma, tokens } = harness({ status: 'DISABLED' });

    const refused = await failureOf(service.login('analyst', RIGHT, undefined, context));

    expect(refused).toBeInstanceOf(ForbiddenException);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(tokens.issuePair).not.toHaveBeenCalled();
  });
});

describe('setting up two-factor authentication', () => {
  const codeOf = (error: unknown) =>
    ((error as HttpException).getResponse() as { code?: string }).code;

  it('asks for the password, and issues nothing without it', async () => {
    const { service, prisma } = harness();

    const missing = await failureOf(service.startTotpSetup('user-1', 's', undefined, context));
    const wrong = await failureOf(service.startTotpSetup('user-1', 's', 'wrong', context));

    expect(codeOf(missing)).toBe('PASSWORD_REQUIRED');
    expect(wrong).toBeInstanceOf(UnauthorizedException);
    expect(prisma.user.update).not.toHaveBeenCalled();
    await expect(service.startTotpSetup('user-1', 's', RIGHT, context)).resolves.toEqual({
      secret: 's',
      uri: 'u',
    });
  });

  it('asks an SSO account for a recent sign-in instead', async () => {
    const { service, tokens } = harness({ sso: true });
    await expect(service.startTotpSetup('user-1', 's', undefined, context)).resolves.toBeTruthy();

    tokens.sessionStartedAt.mockResolvedValue(new Date(Date.now() - 11 * 60_000));
    const stale = await failureOf(service.startTotpSetup('user-1', 's', undefined, context));
    expect(codeOf(stale)).toBe('RECENT_SIGN_IN_REQUIRED');
  });

  it('ends every other session once it is on', async () => {
    const { service, user, tokens } = harness();
    Object.assign(user, { totpSecret: 'e' });

    await service.enableTotp('user-1', 'this-session', '123456', context);

    expect(tokens.revokeAllForUser).toHaveBeenCalledWith('user-1', 'this-session');
  });
});
