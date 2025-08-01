import { Module } from '@nestjs/common';
import { PdfToSpeechService } from './pdf-to-speech.service';
import { LlmModule } from '../llm/llm.module';
import { TtsModule } from '../tts/tts.module';
import { UsersModule } from '../users/users.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { PdfParserModule } from '../pdf-parser/pdf-parser.module';
import { UtilsModule } from '../utils/utils.module';

@Module({
  imports: [
    LlmModule,
    TtsModule,
    UsersModule,
    SupabaseModule,
    PdfParserModule,
    UtilsModule,
  ],
  providers: [PdfToSpeechService],
  exports: [PdfToSpeechService],
})
export class PdfToSpeechModule {}
