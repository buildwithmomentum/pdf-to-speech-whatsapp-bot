import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class DownloadMediaDto {
  @ApiProperty({
    description: 'The WhatsApp media ID to download',
    example: '123456789',
    required: true,
  })
  @IsNotEmpty()
  @IsString()
  mediaId: string;

  @ApiProperty({
    description: 'Custom filename for the downloaded media',
    example: 'document.pdf',
    required: false,
  })
  @IsOptional()
  @IsString()
  filename?: string;

  @ApiProperty({
    description: 'WhatsApp number to send the parsed content to',
    example: '1234567890',
    required: false,
  })
  @IsOptional()
  @IsString()
  sendTo?: string;
}
