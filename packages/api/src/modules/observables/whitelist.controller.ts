import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { User } from '@prisma/client';
import {
  AuditAction,
  ObservableType,
  Permission,
  normalizeWhitelistPattern,
} from '@black-ticket/shared';
import { CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CorrelationService } from './correlation.service';
import { CreateWhitelistRuleDto } from './dto/observable.dto';

/**
 * Indicators that must never generate automatic correlations: internal ranges,
 * the organisation's own domains, and high-noise infrastructure such as public
 * resolvers. Managed from Admin, not from code.
 */
@ApiTags('admin')
@Controller('admin/whitelist')
@RequirePermissions(Permission.TAXONOMY_MANAGE)
export class WhitelistController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly correlation: CorrelationService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Correlation whitelist rules' })
  async list() {
    const items = await this.prisma.correlationWhitelist.findMany({
      orderBy: [{ type: 'asc' }, { pattern: 'asc' }],
    });
    return {
      items: items.map((rule) => ({
        id: rule.id,
        type: rule.type,
        pattern: rule.pattern,
        isCidr: rule.isCidr,
        reason: rule.reason,
        createdAt: rule.createdAt.toISOString(),
      })),
      fanoutLimit: this.correlation.fanoutLimit,
    };
  }

  @Post()
  @ApiOperation({ summary: 'Add a whitelist rule' })
  async create(@Body() dto: CreateWhitelistRuleDto, @CurrentUser() user: User, @Req() request: Request) {
    // Only an address can be a block: a URL or a user agent has slashes too.
    const isCidr = dto.isCidr ?? (dto.type === ObservableType.IP && dto.pattern.includes('/'));

    // A rule that does not parse would silently never match, leaving an
    // administrator convinced an indicator is excluded when it is not.
    const check = normalizeWhitelistPattern(dto.type, dto.pattern, isCidr);
    if (!check.ok) throw new BadRequestException(check.reason);
    const { pattern } = check;

    const rule = await this.prisma.correlationWhitelist.upsert({
      where: { type_pattern: { type: dto.type, pattern } },
      update: { isCidr, reason: dto.reason ?? null },
      create: { type: dto.type, pattern, isCidr, reason: dto.reason ?? null },
    });

    this.correlation.invalidateWhitelist();

    await this.audit.record({
      action: AuditAction.SETTINGS_CHANGED,
      entityType: 'CorrelationWhitelist',
      entityId: rule.id,
      actorId: user.id,
      actorIp: request.ip ?? null,
      actorUserAgent: request.get('user-agent') ?? null,
      after: { type: rule.type, pattern: rule.pattern, isCidr: rule.isCidr },
    });

    return { id: rule.id, type: rule.type, pattern: rule.pattern, isCidr: rule.isCidr, reason: rule.reason };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a whitelist rule' })
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User, @Req() request: Request) {
    const rule = await this.prisma.correlationWhitelist.findUnique({ where: { id } });
    if (!rule) throw new NotFoundException('Whitelist rule not found');

    await this.prisma.correlationWhitelist.deleteMany({ where: { id } });
    this.correlation.invalidateWhitelist();

    await this.audit.record({
      action: AuditAction.SETTINGS_CHANGED,
      entityType: 'CorrelationWhitelist',
      entityId: id,
      actorId: user.id,
      actorIp: request.ip ?? null,
      actorUserAgent: request.get('user-agent') ?? null,
      before: { type: rule.type, pattern: rule.pattern },
    });
  }
}
