import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  type OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { User } from '@prisma/client';
import { AuditAction, mayUseLocalPassword, type Role } from '@black-ticket/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { PasswordService } from '../../common/security/password.service';
import { AuditService } from '../audit/audit.service';
import { UsersService, type PublicUser } from '../users/users.service';
import { SignInAttemptsService, type SignInFailure } from './sign-in-attempts.service';
import { TokenService, type TokenPair } from './token.service';
import { TotpService } from './totp.service';

export interface RequestContext {
  ip: string | null;
  userAgent: string | null;
}

export interface LoginResult extends TokenPair {
  user: PublicUser;
}

/** How fresh a federated sign-in has to be to stand in for a password check. */
const RECENT_SIGN_IN_MS = 10 * 60_000;

@Injectable()
export class AuthService implements OnModuleInit {
  /**
   * Verified against when the username does not exist, so a wrong username and
   * a wrong password cost the same amount of time and cannot be told apart.
   */
  private decoyHash = '';

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly totp: TotpService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly attempts: SignInAttemptsService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.decoyHash = await this.passwords.hash(randomBytes(32).toString('hex'));
  }

  async login(
    username: string,
    password: string,
    totpCode: string | undefined,
    context: RequestContext,
  ): Promise<LoginResult> {
    const user = await this.users.findByUsername(username);

    if (!user) {
      await this.passwords.verify(this.decoyHash, password);
      await this.audit.record({
        action: AuditAction.LOGIN_FAILURE,
        entityType: 'User',
        actorIp: context.ip,
        actorUserAgent: context.userAgent,
        metadata: { username, reason: 'UNKNOWN_USER' },
      });
      throw new UnauthorizedException('Invalid username or password');
    }

    /*
     * A locked-out caller is refused before its password is looked at, and in
     * the same words and time as a wrong one. Checking the password first made
     * the lock an oracle: a guess during the lockout still came back "locked"
     * when right and "invalid" when wrong, so the lock slowed nobody down.
     */
    if (await this.attempts.isLockedOut(user, context.ip)) {
      await this.passwords.verify(this.decoyHash, password);
      await this.audit.record({
        action: AuditAction.LOGIN_FAILURE,
        entityType: 'User',
        entityId: user.id,
        actorId: user.id,
        actorIp: context.ip,
        actorUserAgent: context.userAgent,
        metadata: { username, reason: 'LOCKED' },
      });
      throw new UnauthorizedException('Invalid username or password');
    }

    const passwordOk = await this.passwords.verifyLocal(user.passwordHash, password);

    if (!passwordOk) {
      await this.registerFailedAttempt(user, context);
      throw new UnauthorizedException('Invalid username or password');
    }

    /*
     * Checked after the password, not before: refusing an SSO-only account up
     * front would answer "does this username exist?" for anyone who asked. By
     * here the caller already knew the password, so the redirect tells them
     * nothing they did not have.
     */
    const authPolicy = await this.settings.getAuthPolicy();
    if (!mayUseLocalPassword(authPolicy, user)) {
      await this.audit.record({
        action: AuditAction.LOGIN_FAILURE,
        entityType: 'User',
        entityId: user.id,
        actorId: user.id,
        actorIp: context.ip,
        actorUserAgent: context.userAgent,
        metadata: { username, reason: 'SSO_REQUIRED' },
      });
      throw new UnauthorizedException({
        message: 'Sign in with your organisation account.',
        code: 'SSO_REQUIRED',
      });
    }

    // Password is correct from here on, so specific messages no longer leak
    // anything an attacker does not already know.
    if (user.status === 'DISABLED') {
      throw new ForbiddenException('Account is disabled. Contact an administrator.');
    }

    if (user.totpEnabled) {
      if (!totpCode) {
        throw new UnauthorizedException({
          message: 'Two-factor code required',
          code: 'TOTP_REQUIRED',
        });
      }
      const accepted = await this.verifySecondFactor(user, totpCode);
      if (!accepted) {
        await this.registerFailedAttempt(user, context, 'BAD_TOTP');
        throw new UnauthorizedException({
          message: 'Invalid two-factor code',
          code: 'TOTP_INVALID',
        });
      }
    }

    const refreshed = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: 0,
        lockedUntil: null,
        status: user.status === 'PENDING_ACTIVATION' ? 'ACTIVE' : user.status,
        lastLoginAt: new Date(),
        lastLoginIp: context.ip,
      },
    });

    await this.attempts.recordSuccess(user.id, context.ip);

    const pair = await this.tokens.issuePair(
      {
        id: refreshed.id,
        username: refreshed.username,
        role: refreshed.role as Role,
        mustChangePassword: refreshed.mustChangePassword,
      },
      { ip: context.ip, userAgent: context.userAgent },
    );

    await this.audit.record({
      action: AuditAction.LOGIN_SUCCESS,
      entityType: 'User',
      entityId: refreshed.id,
      actorId: refreshed.id,
      actorIp: context.ip,
      actorUserAgent: context.userAgent,
      metadata: { totp: refreshed.totpEnabled },
    });

    return { ...pair, user: UsersService.toPublicUser(refreshed) };
  }

  /** Accepts either a live TOTP code or one single-use recovery code. */
  private async verifySecondFactor(user: User, code: string): Promise<boolean> {
    return (
      (await this.totp.consumeCode(user, code)) ||
      (await this.totp.consumeRecoveryCode(user, code))
    );
  }

  /**
   * Counts a wrong attempt. Live sessions are left alone, whatever it locks:
   * the person guessing is not the person signed in, and ending their work
   * would be a gift to anyone who knows a username.
   */
  private async registerFailedAttempt(
    user: User,
    context: RequestContext,
    reason: SignInFailure = 'BAD_PASSWORD',
  ): Promise<void> {
    const { attempts, locked, lockedForMinutes } = await this.attempts.recordFailure(
      user,
      context.ip,
      reason,
    );

    await this.audit.record({
      action: locked ? AuditAction.ACCOUNT_LOCKED : AuditAction.LOGIN_FAILURE,
      entityType: 'User',
      entityId: user.id,
      actorId: user.id,
      actorIp: context.ip,
      actorUserAgent: context.userAgent,
      metadata: locked ? { reason, attempts, scope: locked, lockedForMinutes } : { reason, attempts },
    });
  }

  refresh(refreshToken: string, context: RequestContext): Promise<TokenPair> {
    return this.tokens.rotate(refreshToken, { ip: context.ip, userAgent: context.userAgent });
  }

  async logout(
    userId: string,
    sessionId: string,
    refreshToken: string | undefined,
    context: RequestContext,
  ): Promise<void> {
    // The session the caller is signed in with ends whether or not the client
    // sent its refresh token along; the access token dies with it.
    await this.tokens.revokeFamily(sessionId);
    if (refreshToken) {
      await this.tokens.revokeByToken(refreshToken);
    }

    await this.audit.record({
      action: AuditAction.LOGOUT,
      entityType: 'User',
      entityId: userId,
      actorId: userId,
      actorIp: context.ip,
      actorUserAgent: context.userAgent,
    });
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    context: RequestContext,
  ): Promise<void> {
    const user = await this.users.getByIdOrThrow(userId);

    if (!(await this.passwords.verifyLocal(user.passwordHash, currentPassword))) {
      await this.audit.record({
        action: AuditAction.LOGIN_FAILURE,
        entityType: 'User',
        entityId: user.id,
        actorId: user.id,
        actorIp: context.ip,
        actorUserAgent: context.userAgent,
        metadata: { reason: 'BAD_CURRENT_PASSWORD_ON_CHANGE' },
      });
      throw new UnauthorizedException('Current password is incorrect');
    }

    if (currentPassword === newPassword) {
      throw new BadRequestException('New password must differ from the current one.');
    }

    const strength = this.passwords.checkStrength(newPassword, {
      username: user.username,
      email: user.email,
      fullName: user.fullName,
    });
    if (!strength.ok) {
      throw new BadRequestException(strength.message);
    }

    if (await this.passwords.isReused(user.id, newPassword)) {
      throw new BadRequestException('This password was used recently. Choose a different one.');
    }

    const passwordHash = await this.passwords.hash(newPassword);

    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, mustChangePassword: false },
    });
    await this.passwords.rememberPassword(user.id, passwordHash);

    // Changing a password invalidates every other session: if the change was
    // triggered by a suspected compromise, the attacker's session dies with it.
    const revoked = await this.tokens.revokeAllForUser(user.id);

    await this.audit.record({
      action: AuditAction.PASSWORD_CHANGED,
      entityType: 'User',
      entityId: user.id,
      actorId: user.id,
      actorIp: context.ip,
      actorUserAgent: context.userAgent,
      metadata: { revokedSessions: revoked },
    });
  }

  async startTotpSetup(
    userId: string,
    sessionId: string,
    password: string | undefined,
    context: RequestContext,
  ): Promise<{ secret: string; uri: string }> {
    const user = await this.users.getByIdOrThrow(userId);
    if (user.totpEnabled) {
      throw new BadRequestException('Two-factor authentication is already enabled.');
    }
    await this.reauthenticateForTotp(user, sessionId, password, context);

    const setup = this.totp.createSetup(user.username);
    await this.prisma.user.update({
      where: { id: user.id },
      // A new seed starts a new count of time steps.
      data: { totpSecret: setup.encryptedSecret, totpEnabled: false, totpLastStep: null },
    });

    return { secret: setup.secret, uri: setup.uri };
  }

  /**
   * Proof that the owner is at the keyboard, before a second factor is tied to
   * the account. Taken on session trust alone, whoever held a stolen session
   * could enrol their own authenticator and lock the owner out for good.
   *
   * Someone who signs in through the identity provider has no password here to
   * ask for; for them it is a sign-in from the last few minutes.
   */
  private async reauthenticateForTotp(
    user: User,
    sessionId: string,
    password: string | undefined,
    context: RequestContext,
  ): Promise<void> {
    if (!mayUseLocalPassword(await this.settings.getAuthPolicy(), user)) {
      const startedAt = await this.tokens.sessionStartedAt(sessionId);
      if (!startedAt || Date.now() - startedAt.getTime() > RECENT_SIGN_IN_MS) {
        throw new ForbiddenException({
          message: 'Sign out and sign in again, then set up two-factor authentication.',
          code: 'RECENT_SIGN_IN_REQUIRED',
        });
      }
      return;
    }

    if (!password) {
      throw new BadRequestException({
        message: 'Enter your password to set up two-factor authentication.',
        code: 'PASSWORD_REQUIRED',
      });
    }
    if (!(await this.passwords.verifyLocal(user.passwordHash, password))) {
      await this.audit.record({
        action: AuditAction.LOGIN_FAILURE,
        entityType: 'User',
        entityId: user.id,
        actorId: user.id,
        actorIp: context.ip,
        actorUserAgent: context.userAgent,
        metadata: { reason: 'BAD_PASSWORD_ON_TOTP_SETUP' },
      });
      throw new UnauthorizedException('Password is incorrect');
    }
  }

  async enableTotp(
    userId: string,
    sessionId: string,
    code: string,
    context: RequestContext,
  ): Promise<{ recoveryCodes: string[] }> {
    const user = await this.users.getByIdOrThrow(userId);
    if (!user.totpSecret) {
      throw new BadRequestException('Start the two-factor setup first.');
    }
    if (!(await this.totp.consumeCode(user, code))) {
      throw new BadRequestException('That code did not match. Check your authenticator clock.');
    }

    const { codes, hashes } = await this.totp.createRecoveryCodes();
    await this.prisma.user.update({
      where: { id: user.id },
      data: { totpEnabled: true, totpRecoveryHash: hashes },
    });

    // Every other session was opened with the password alone, which the owner
    // has just decided is not enough.
    const revoked = await this.tokens.revokeAllForUser(user.id, sessionId);

    await this.audit.record({
      action: AuditAction.TOTP_ENABLED,
      entityType: 'User',
      entityId: user.id,
      actorId: user.id,
      actorIp: context.ip,
      actorUserAgent: context.userAgent,
      metadata: { revokedSessions: revoked },
    });

    return { recoveryCodes: codes };
  }

  async disableTotp(userId: string, password: string, context: RequestContext): Promise<void> {
    const user = await this.users.getByIdOrThrow(userId);

    // Removing a second factor is a downgrade of the account's security, so it
    // is re-authenticated rather than taken on session trust alone.
    if (!(await this.passwords.verifyLocal(user.passwordHash, password))) {
      throw new UnauthorizedException('Password is incorrect');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { totpEnabled: false, totpSecret: null, totpRecoveryHash: [], totpLastStep: null },
    });

    await this.audit.record({
      action: AuditAction.TOTP_DISABLED,
      entityType: 'User',
      entityId: user.id,
      actorId: user.id,
      actorIp: context.ip,
      actorUserAgent: context.userAgent,
    });
  }
}
