import { Body, Controller, Get, HttpCode, HttpStatus, Post, Put, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { User } from '@prisma/client';
import type { Request } from 'express';
import { Permission } from '@black-ticket/shared';
import { CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { UpdateTeamsSettingsDto } from './dto/teams.dto';
import { TeamsService } from './teams.service';

@ApiTags('admin')
@Controller('admin/settings/teams')
@RequirePermissions(Permission.SETTINGS_MANAGE)
export class TeamsController {
  constructor(private readonly teams: TeamsService) {}

  @Get()
  @ApiOperation({ summary: 'Teams channel settings; the workflow address is never returned' })
  get() {
    return this.teams.view();
  }

  @Put()
  @ApiOperation({ summary: 'Update the settings. Omit webhookUrl to keep the stored one.' })
  update(@Body() dto: UpdateTeamsSettingsDto, @CurrentUser() user: User, @Req() request: Request) {
    return this.teams.update(dto, {
      id: user.id,
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  }

  @Post('test')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Post a test message to the channel' })
  test() {
    return this.teams.test();
  }
}
