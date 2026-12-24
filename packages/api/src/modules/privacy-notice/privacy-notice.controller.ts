import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseEnumPipe,
  Put,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { User } from '@prisma/client';
import type { Request, Response } from 'express';
import {
  Permission,
  PRIVACY_NOTICE_LANGUAGES,
  PRIVACY_NOTICE_MAX_PDF_BYTES,
  PrivacyNoticeFormat,
  type PrivacyNoticeLanguage,
} from '@black-ticket/shared';
import { CurrentUser, Public, RequirePermissions } from '../../common/decorators/auth.decorators';
import { PublishPrivacyNoticeDto } from './dto/privacy-notice.dto';
import { PrivacyNoticeService } from './privacy-notice.service';

const LANGUAGES = Object.fromEntries(
  Object.keys(PRIVACY_NOTICE_LANGUAGES).map((language) => [language, language]),
);
const Language = () => Param('language', new ParseEnumPipe(LANGUAGES));

function actorOf(user: User, request: Request) {
  return { id: user.id, ip: request.ip ?? null, userAgent: request.get('user-agent') ?? null };
}

function send(
  response: Response,
  language: PrivacyNoticeLanguage,
  file: { format: PrivacyNoticeFormat; content: Buffer },
): void {
  const pdf = file.format === PrivacyNoticeFormat.PDF;
  response.setHeader('Content-Type', pdf ? 'application/pdf' : 'text/markdown; charset=utf-8');
  response.setHeader(
    'Content-Disposition',
    `inline; filename="privacy-notice-${language}.${pdf ? 'pdf' : 'md'}"`,
  );
  // Asked for again every time, so a withdrawn or replaced notice is gone at once.
  response.setHeader('Cache-Control', 'no-cache');
  response.send(file.content);
}

/**
 * Open to anybody, like the sign-in screen that links to it: the notice covers the
 * sign-in itself, so it has to be readable before one.
 */
@ApiTags('privacy-notice')
@Public()
@Controller('privacy-notice')
export class PrivacyNoticeController {
  constructor(private readonly notice: PrivacyNoticeService) {}

  @Get()
  @ApiOperation({ summary: 'The languages the privacy notice is published in, if it is' })
  published() {
    return this.notice.published();
  }

  @Get(':language')
  @Throttle({ global: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'The published privacy notice, as PDF or Markdown' })
  async file(@Language() language: PrivacyNoticeLanguage, @Res() response: Response) {
    send(response, language, await this.notice.publishedFile(language));
  }
}

@ApiTags('admin')
@Controller('admin/settings/privacy-notice')
@RequirePermissions(Permission.SETTINGS_MANAGE)
export class PrivacyNoticeAdminController {
  constructor(private readonly notice: PrivacyNoticeService) {}

  @Get()
  @ApiOperation({ summary: 'The uploaded files and whether they are published' })
  view() {
    return this.notice.view();
  }

  @Put()
  @ApiOperation({ summary: 'Publish the uploaded files, or withdraw them' })
  publish(
    @Body() dto: PublishPrivacyNoticeDto,
    @CurrentUser() user: User,
    @Req() request: Request,
  ) {
    return this.notice.publish(dto.enabled, actorOf(user, request));
  }

  @Get(':language')
  @ApiOperation({ summary: 'An uploaded file, published or not' })
  async file(@Language() language: PrivacyNoticeLanguage, @Res() response: Response) {
    send(response, language, await this.notice.file(language));
  }

  /** Read into memory only after the guards have let the caller through. */
  @Put(':language')
  @UseInterceptors(
    FileInterceptor('file', {
      // Browsers send the file name as UTF-8; the default would read it as Latin-1.
      defParamCharset: 'utf8',
      limits: { fileSize: PRIVACY_NOTICE_MAX_PDF_BYTES, files: 1, fields: 0 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload the file of one language, replacing the one there' })
  upload(
    @Language() language: PrivacyNoticeLanguage,
    @UploadedFile() file: { originalname: string; buffer: Buffer } | undefined,
    @CurrentUser() user: User,
    @Req() request: Request,
  ) {
    if (!file) throw new BadRequestException('Choose a file to upload.');
    return this.notice.upload(
      language,
      { filename: file.originalname, content: file.buffer },
      actorOf(user, request),
    );
  }

  @Delete(':language')
  @ApiOperation({ summary: 'Delete one file; deleting the last one withdraws the notice' })
  remove(
    @Language() language: PrivacyNoticeLanguage,
    @CurrentUser() user: User,
    @Req() request: Request,
  ) {
    return this.notice.remove(language, actorOf(user, request));
  }
}
