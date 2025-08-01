import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { PdfParseResult } from './interfaces/pdf-parser.interface';
import * as path from 'path';

/**
 * Service for handling PDF document database operations
 */
@Injectable()
export class PdfDocumentService {
  private readonly logger = new Logger(PdfDocumentService.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  /**
   * Store PDF metadata in the pdf_documents table
   * Handles unique constraint violations by retrieving the existing record
   */
  async storePdfMetadata(
    filePath: string,
    pdfData: PdfParseResult,
    userId: string,
  ): Promise<any> {
    try {
      const filename = path.basename(filePath);

      // Create PDF document record
      const pdfDocument = {
        user_id: userId,
        filename: filename,
        file_hash: pdfData.hash,
        page_count: pdfData.numpages,
        created_at: new Date(),
      };

      // Store in database
      const result = await this.supabaseService.insert(
        'pdf_documents',
        pdfDocument,
      );

      if (result && result.length > 0) {
        this.logger.log(
          `PDF metadata stored in database with ID: ${result[0].id}`,
        );
        return result[0];
      } else {
        this.logger.warn('Failed to store PDF metadata in database');
        return null;
      }
    } catch (error) {
      // Check if this is a unique constraint violation
      if (error.message && error.message.includes('unique_file_per_user')) {
        this.logger.log(
          'Unique constraint violation detected. Retrieving existing record.',
        );

        // If the error is due to unique constraint, try to get the existing record
        const existingRecord = await this.checkExistingPdf(
          pdfData.hash,
          userId,
        );

        if (existingRecord) {
          this.logger.log(
            `Using existing PDF record with ID: ${existingRecord.id}`,
          );
          return existingRecord;
        }
      }

      this.logger.error(
        `Error storing PDF metadata: ${error.message}`,
        error.stack,
      );
      return null;
    }
  }

  /**
   * Check if a PDF with the given hash already exists for this user
   */
  async checkExistingPdf(fileHash: string, userId: string): Promise<any> {
    try {
      if (!fileHash) {
        return null;
      }

      const existingDocs = await this.supabaseService.get('pdf_documents', {
        filters: {
          file_hash: fileHash,
          user_id: userId,
        },
      });

      return existingDocs && existingDocs.length > 0 ? existingDocs[0] : null;
    } catch (error) {
      this.logger.error(
        `Error checking existing PDF: ${error.message}`,
        error.stack,
      );
      return null;
    }
  }

  /**
   * Get all PDFs for a specific user
   */
  async getUserPdfs(userId: string): Promise<any[]> {
    try {
      const documents = await this.supabaseService.get('pdf_documents', {
        filters: { user_id: userId },
        order: { column: 'created_at', ascending: false },
      });

      return documents || [];
    } catch (error) {
      this.logger.error(
        `Error getting user PDFs: ${error.message}`,
        error.stack,
      );
      return [];
    }
  }
}
