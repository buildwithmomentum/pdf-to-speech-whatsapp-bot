import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class SendMessageDto {
  @ApiProperty({
    description: 'Phone number to send the message to (international format)',
    example: '5511999999999',
  })
  @IsNotEmpty()
  @IsString()
  phoneNumber: string;

  @ApiProperty({
    description: 'Text message to send',
    example: 'Hello, this is a test message',
  })
  @IsNotEmpty()
  @IsString()
  message: string;
}
