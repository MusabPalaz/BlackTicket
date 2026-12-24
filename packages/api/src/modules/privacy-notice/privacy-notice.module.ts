import { Module } from '@nestjs/common';
import { PrivacyNoticeAdminController, PrivacyNoticeController } from './privacy-notice.controller';
import { PrivacyNoticeService } from './privacy-notice.service';

@Module({
  controllers: [PrivacyNoticeController, PrivacyNoticeAdminController],
  providers: [PrivacyNoticeService],
})
export class PrivacyNoticeModule {}
