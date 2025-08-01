import { Module, forwardRef } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TtsService } from './tts.service';
import { AudioStorageService } from './audio-storage.service';
import { SupabaseModule } from '../supabase/supabase.module';
import { UsersModule } from '../users/users.module';

/**
 * Module for Text-to-Speech functionality
 * Provides services to convert text to speech using OpenAI's TTS API
 */
@Module({
  imports: [ConfigModule, SupabaseModule, forwardRef(() => UsersModule)],
  providers: [TtsService, AudioStorageService],
  exports: [TtsService, AudioStorageService],
})
export class TtsModule {}
