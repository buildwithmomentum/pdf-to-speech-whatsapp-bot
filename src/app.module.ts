import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { WhatsappModule } from './features/whatsapp/whatsapp.module';
import { SupabaseModule } from './features/supabase/supabase.module';
import { UsersModule } from './features/users/users.module';
import { UtilsModule } from './features/utils/utils.module';
import { PdfToSpeechModule } from './features/pdf-to-speech/pdf-to-speech.module';
import { DbMonitorModule } from './features/db-monitor/db-monitor.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    SupabaseModule,
    UsersModule,
    WhatsappModule,
    UtilsModule,
    PdfToSpeechModule,
    DbMonitorModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
