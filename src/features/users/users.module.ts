import { Module, forwardRef } from '@nestjs/common';
import { UsersService } from './users.service';
import { UserConfigService } from './user-config.service';
import { SupabaseModule } from '../supabase/supabase.module';
import { TtsModule } from '../tts/tts.module';
import { PdfParserModule } from '../pdf-parser/pdf-parser.module';

@Module({
  imports: [
    SupabaseModule,
    forwardRef(() => TtsModule),
    forwardRef(() => PdfParserModule),
  ],
  providers: [UsersService, UserConfigService],
  exports: [UsersService, UserConfigService],
})
export class UsersModule {}
