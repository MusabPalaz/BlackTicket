import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class PublishPrivacyNoticeDto {
  @ApiProperty({ description: 'Whether everybody can read the uploaded files' })
  @IsBoolean()
  enabled!: boolean;
}
