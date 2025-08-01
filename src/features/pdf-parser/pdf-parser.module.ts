import { Module, forwardRef } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PdfParserService } from './pdf-parser.service';
import { OcrParserService } from './ocr-parser.service';
import { PdfDocumentService } from './pdf-document.service';
import { PdfHistoryService } from './pdf-history.service';
import { OcrMessagingService } from './ocr-messaging.service';
import { SupabaseModule } from '../supabase/supabase.module';
import { TtsModule } from '../tts/tts.module';
import { UsersModule } from '../users/users.module';

/**
 * Module for PDF parsing functionality
 * Provides services to extract and process PDF content
 */
@Module({
  imports: [
    ConfigModule,
    SupabaseModule,
    TtsModule,
    forwardRef(() => UsersModule),
  ],
  providers: [
    PdfParserService,
    OcrParserService,
    PdfDocumentService,
    PdfHistoryService,
    OcrMessagingService,
  ],
  exports: [
    PdfParserService,
    OcrParserService,
    PdfDocumentService,
    PdfHistoryService,
    OcrMessagingService,
  ],
})
export class PdfParserModule {}
