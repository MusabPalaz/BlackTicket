import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { User } from '@prisma/client';
import {
  AllowPendingPasswordChange,
  CurrentUser,
  Public,
} from '../../common/decorators/auth.decorators';
import {
  LOGIN_CREDENTIAL_FAILURE,
  LoginThrottleGuard,
} from '../../common/guards/login-throttle.guard';
import { ReauthThrottleGuard } from '../../common/guards/reauth-throttle.guard';
import type { RequestWithUser } from '../../common/types/request.types';
import { UsersService } from '../users/users.service';
import { AuthService, type RequestContext } from './auth.service';
import {
  ChangePasswordDto,
  DisableTotpDto,
  EnableTotpDto,
  LoginDto,
  LogoutDto,
  RefreshDto,
  StartTotpDto,
} from './dto/auth.dto';

function contextOf(request: Request): RequestContext {
  return { ip: request.ip ?? null, userAgent: request.get('user-agent') ?? null };
}

/**
 * A refusal that says the credentials were wrong. A correct password that is
 * only waiting for its second factor, or that belongs on the SSO screen, is
 * not one: an office signing in at the start of a shift sends plenty of those.
 */
function isCredentialFailure(error: unknown): boolean {
  if (!(error instanceof UnauthorizedException)) return false;
  const body = error.getResponse();
  const code = typeof body === 'object' && body !== null ? (body as { code?: unknown }).code : null;
  return code !== 'TOTP_REQUIRED' && code !== 'SSO_REQUIRED';
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @UseGuards(LoginThrottleGuard)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in with username, password and optional TOTP code' })
  async login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    try {
      return await this.auth.login(dto.username, dto.password, dto.totpCode, contextOf(request));
    } catch (error) {
      if (isCredentialFailure(error)) response.locals[LOGIN_CREDENTIAL_FAILURE] = true;
      throw error;
    }
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate a refresh token for a new token pair' })
  refresh(@Body() dto: RefreshDto, @Req() request: Request) {
    return this.auth.refresh(dto.refreshToken, contextOf(request));
  }

  @AllowPendingPasswordChange()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke the current session' })
  async logout(@Body() dto: LogoutDto, @CurrentUser() user: User, @Req() request: RequestWithUser) {
    await this.auth.logout(user.id, request.sessionId, dto.refreshToken, contextOf(request));
  }

  @AllowPendingPasswordChange()
  @Get('me')
  @ApiOperation({ summary: 'The signed-in account and its effective permissions' })
  me(@CurrentUser() user: User) {
    return UsersService.toPublicUser(user);
  }

  @AllowPendingPasswordChange()
  @UseGuards(ReauthThrottleGuard)
  @Post('change-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Change own password; revokes all other sessions' })
  async changePassword(
    @Body() dto: ChangePasswordDto,
    @CurrentUser() user: User,
    @Req() request: Request,
  ) {
    await this.auth.changePassword(
      user.id,
      dto.currentPassword,
      dto.newPassword,
      contextOf(request),
    );
  }

  @UseGuards(ReauthThrottleGuard)
  @Post('totp/setup')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Generate a TOTP secret (requires the account password); not active until confirmed',
  })
  startTotp(
    @Body() dto: StartTotpDto,
    @CurrentUser() user: User,
    @Req() request: RequestWithUser,
  ) {
    return this.auth.startTotpSetup(user.id, request.sessionId, dto.password, contextOf(request));
  }

  @Post('totp/enable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm the TOTP secret, receive recovery codes, end other sessions' })
  enableTotp(
    @Body() dto: EnableTotpDto,
    @CurrentUser() user: User,
    @Req() request: RequestWithUser,
  ) {
    return this.auth.enableTotp(user.id, request.sessionId, dto.code, contextOf(request));
  }

  @UseGuards(ReauthThrottleGuard)
  @Post('totp/disable')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Disable TOTP (requires the account password)' })
  async disableTotp(
    @Body() dto: DisableTotpDto,
    @CurrentUser() user: User,
    @Req() request: Request,
  ) {
    await this.auth.disableTotp(user.id, dto.password, contextOf(request));
  }
}
