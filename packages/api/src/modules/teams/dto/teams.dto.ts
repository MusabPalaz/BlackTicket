import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { TeamsEvent } from '@black-ticket/shared';

export class UpdateTeamsSettingsDto {
  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;

  @ApiPropertyOptional({ description: 'Omit to keep the stored address' })
  @IsOptional()
  @IsString()
  @MaxLength(2_000)
  webhookUrl?: string;

  @ApiProperty({ enum: Object.values(TeamsEvent), isArray: true })
  @IsArray()
  @ArrayMaxSize(20)
  @IsIn(Object.values(TeamsEvent), { each: true })
  events!: TeamsEvent[];
}
