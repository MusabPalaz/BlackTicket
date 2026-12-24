import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  AuditAction,
  DEFAULT_PRIVACY_NOTICE_SETTINGS,
  type PrivacyNoticeAdminView,
  type PrivacyNoticeFormat,
  type PrivacyNoticeLanguage,
  type PrivacyNoticeSettings,
  type PublishedPrivacyNotice,
} from '@black-ticket/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { cleanFilename, readNoticeFile } from './notice-file';

const SETTING_KEY = 'privacy-notice.settings';

/** Everything but the file itself, which is only read to be sent. */
const SUMMARY = {
  language: true,
  format: true,
  filename: true,
  size: true,
  sha256: true,
  uploadedAt: true,
} as const;

interface Actor {
  id: string;
  ip: string | null;
  userAgent: string | null;
}

@Injectable()
export class PrivacyNoticeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  /** For the sign-in screen: says nothing about a notice that is not published. */
  async published(): Promise<PublishedPrivacyNotice> {
    if (!(await this.load()).enabled) return { items: [] };
    const files = await this.files();
    return {
      items: files.map((file) => ({
        language: file.language as PrivacyNoticeLanguage,
        format: file.format as PrivacyNoticeFormat,
        uploadedAt: file.uploadedAt.toISOString(),
      })),
    };
  }

  async publishedFile(language: PrivacyNoticeLanguage) {
    if (!(await this.load()).enabled)
      throw new NotFoundException('No privacy notice is published.');
    return this.file(language);
  }

  async file(language: PrivacyNoticeLanguage) {
    const file = await this.prisma.privacyNotice.findUnique({ where: { language } });
    if (!file) throw new NotFoundException('There is no privacy notice in this language.');
    return { format: file.format as PrivacyNoticeFormat, content: Buffer.from(file.content) };
  }

  async view(): Promise<PrivacyNoticeAdminView> {
    const [settings, files] = await Promise.all([this.load(), this.files()]);
    return {
      enabled: settings.enabled,
      files: files.map((file) => ({
        language: file.language as PrivacyNoticeLanguage,
        format: file.format as PrivacyNoticeFormat,
        filename: file.filename,
        size: file.size,
        uploadedAt: file.uploadedAt.toISOString(),
      })),
    };
  }

  /** Replaces the file of that language. If the notice is published, so is the new file. */
  async upload(
    language: PrivacyNoticeLanguage,
    upload: { filename: string; content: Buffer },
    actor: Actor,
  ): Promise<PrivacyNoticeAdminView> {
    const filename = cleanFilename(upload.filename);
    const file = readNoticeFile(filename, upload.content);
    if (!file.ok) throw new BadRequestException(file.reason);

    const before = await this.summary(language);
    const data = {
      format: file.format,
      filename,
      size: file.content.length,
      sha256: createHash('sha256').update(file.content).digest('hex'),
      content: new Uint8Array(file.content),
      uploadedAt: new Date(),
    };
    await this.prisma.privacyNotice.upsert({
      where: { language },
      update: data,
      create: { language, ...data },
    });
    await this.record(actor, language, before, await this.summary(language));
    return this.view();
  }

  async publish(enabled: boolean, actor: Actor): Promise<PrivacyNoticeAdminView> {
    const current = await this.load();
    if (enabled && (await this.prisma.privacyNotice.count()) === 0) {
      throw new BadRequestException('Upload a file before publishing the notice.');
    }
    if (enabled !== current.enabled) await this.setEnabled(enabled, actor);
    return this.view();
  }

  async remove(language: PrivacyNoticeLanguage, actor: Actor): Promise<PrivacyNoticeAdminView> {
    const before = await this.summary(language);
    if (!before) throw new NotFoundException('There is no privacy notice in this language.');
    await this.prisma.privacyNotice.delete({ where: { language } });
    await this.record(actor, language, before, null);

    // Otherwise the next upload, meant as a draft, would be public at once.
    const { enabled } = await this.load();
    if (enabled && (await this.prisma.privacyNotice.count()) === 0) {
      await this.setEnabled(false, actor);
    }
    return this.view();
  }

  private async load(): Promise<PrivacyNoticeSettings> {
    return this.settings.get<PrivacyNoticeSettings>(SETTING_KEY, DEFAULT_PRIVACY_NOTICE_SETTINGS);
  }

  private async setEnabled(enabled: boolean, actor: Actor): Promise<void> {
    const next: PrivacyNoticeSettings = {
      enabled,
      updatedAt: new Date().toISOString(),
      updatedById: actor.id,
    };
    await this.settings.set(SETTING_KEY, next);
    await this.record(actor, null, { enabled: !enabled }, { enabled });
  }

  private files() {
    return this.prisma.privacyNotice.findMany({ select: SUMMARY, orderBy: { language: 'asc' } });
  }

  private summary(language: PrivacyNoticeLanguage) {
    return this.prisma.privacyNotice.findUnique({ where: { language }, select: SUMMARY });
  }

  /** The hash says later which text was published when, without keeping every version. */
  private record(
    actor: Actor,
    language: PrivacyNoticeLanguage | null,
    before: object | null,
    after: object | null,
  ) {
    return this.audit.record({
      action: AuditAction.SETTINGS_CHANGED,
      entityType: 'SystemSetting',
      entityId: language ? `privacy-notice.${language}` : SETTING_KEY,
      actorId: actor.id,
      actorIp: actor.ip,
      actorUserAgent: actor.userAgent,
      before,
      after,
    });
  }
}
