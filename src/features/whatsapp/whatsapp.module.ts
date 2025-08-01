import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { WhatsappController } from './whatsapp.controller';
import { WhatsappService } from './whatsapp.service';
import { PdfParserModule } from '../pdf-parser/pdf-parser.module';
import { LlmModule } from '../llm/llm.module';
import { TtsModule } from '../tts/tts.module';
import { UsersModule } from '../users/users.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { UtilsModule } from '../utils/utils.module';
import { PdfToSpeechModule } from '../pdf-to-speech/pdf-to-speech.module';

/**
 * Module for WhatsApp integration functionality
 * Handles webhook events, messaging, and media processing
 */
@Module({
  imports: [
    ConfigModule,
    PdfParserModule,
    LlmModule,
    TtsModule,
    UsersModule,
    SupabaseModule,
    UtilsModule,
    PdfToSpeechModule,
  ],
  controllers: [WhatsappController],
  providers: [WhatsappService],
  exports: [WhatsappService],
})
export class WhatsappModule {}
