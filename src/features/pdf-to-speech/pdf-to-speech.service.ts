import { Injectable, Logger } from '@nestjs/common';
import { LlmService } from '../llm/llm.service';
import { TtsService } from '../tts/tts.service';
import { AudioStorageService } from '../tts/audio-storage.service';
import { UsersService } from '../users/users.service';
import { SupabaseService } from '../supabase/supabase.service';
import { SummarizationOptions } from '../llm/interfaces/llm.interface';
import { PdfParserService } from '../pdf-parser/pdf-parser.service';
import { PdfDocumentService } from '../pdf-parser/pdf-document.service';
import { PdfParseResult } from '../pdf-parser/interfaces/pdf-parser.interface';
import { FileService } from '../utils/file.service';
import { OcrMessagingService } from '../pdf-parser/ocr-messaging.service';

@Injectable()
export class PdfToSpeechService {
  private readonly logger = new Logger(PdfToSpeechService.name);

  constructor(
    private readonly pdfParserService: PdfParserService,
    private readonly llmService: LlmService,
    private readonly ttsService: TtsService,
    private readonly audioStorageService: AudioStorageService,
    private readonly usersService: UsersService,
    private readonly supabaseService: SupabaseService,
    private readonly pdfDocumentService: PdfDocumentService,
    private readonly fileService: FileService,
    private readonly ocrMessagingService: OcrMessagingService,
  ) {}

  public async handlePdfFile(
    filePath: string,
    recipient?: string,
    sendMessage?: (to: string, message: string) => Promise<any>,
    sendPdfContentToUser?: (
      filePath: string,
      to: string,
      info: any,
      documentHash?: string,
      pdfDocumentDbId?: string,
    ) => Promise<void>,
    sendVoiceMessage?: (to: string, audioUrl: string) => Promise<any>,
  ): Promise<void> {
    try {
      let ocrStatusCallback = undefined;

      if (recipient && sendMessage) {
        this.ocrMessagingService.resetUserTracking(recipient);
        ocrStatusCallback = this.ocrMessagingService.createStatusCallback(
          recipient,
          sendMessage,
        );
      }
      const pdfData = await this.pdfParserService.parsePdf(
        filePath,
        true,
        ocrStatusCallback,
      );
      this.logPdfBasicInfo(filePath, pdfData);
      if (recipient && sendMessage && sendPdfContentToUser) {
        const user = await this.usersService.findOrCreateUser(recipient);
        const existingDocument = await this.pdfDocumentService.checkExistingPdf(
          pdfData.hash,
          user.id,
        );

        if (existingDocument) {
          this.logger.log(
            `Found duplicate PDF with hash: ${pdfData.hash}. Retrieving audio links.`,
          );
          const audioFiles =
            await this.audioStorageService.getAudioFilesForDocument(
              existingDocument.id,
            );
          if (!audioFiles || audioFiles.length === 0) {
            const documentRecord =
              await this.pdfDocumentService.storePdfMetadata(
                filePath,
                pdfData,
                user.id,
              );
            const pdfDocumentDbId = documentRecord
              ? documentRecord.id
              : undefined;
            await sendPdfContentToUser(
              filePath,
              recipient,
              pdfData.info,
              pdfData.hash,
              pdfDocumentDbId,
            );
            return;
          }

          const combinedAudioFile = audioFiles.find(
            (file) => file.page_number === 0,
          );
          const pageAudioFiles = audioFiles
            .filter((file) => file.page_number > 0)
            .sort((a, b) => a.page_number - b.page_number);

          await sendMessage(
            recipient,
            `✅ *Audio Files Found*\n\nWe found ${pageAudioFiles.length} audio files for this document as this was previously processed. Each audio file starts with a page indicator so you know which page you're listening to. Sending the links now...`,
          );

          if (combinedAudioFile) {
            await this.delay(500);
            const combinedFileUrl = this.audioStorageService.getPublicUrl(
              combinedAudioFile.storage_path,
            );

            if (sendVoiceMessage) {
              try {
                await sendVoiceMessage(recipient, combinedFileUrl);
                await sendMessage(
                  recipient,
                  `Complete audio: ${Math.round(combinedAudioFile.duration_seconds / 60)} min. Individual pages follow.`,
                );
              } catch (error) {
                this.logger.error(
                  `Failed to send voice message: ${error.message}`,
                );
                await sendMessage(
                  recipient,
                  `Complete audio (${Math.round(combinedAudioFile.duration_seconds / 60)} min): ${combinedFileUrl}`,
                );
              }
            } else {
              await sendMessage(
                recipient,
                `Complete audio (${Math.round(combinedAudioFile.duration_seconds / 60)} min): ${combinedFileUrl}`,
              );
            }
          }
          await this.delay(500);

          for (let i = 0; i < pageAudioFiles.length; i++) {
            const audioFile = pageAudioFiles[i];
            const publicUrl = this.audioStorageService.getPublicUrl(
              audioFile.storage_path,
            );

            if (sendVoiceMessage) {
              try {
                await sendVoiceMessage(recipient, publicUrl);
                await sendMessage(
                  recipient,
                  `Page ${audioFile.page_number}/${pageAudioFiles.length}: ${audioFile.duration_seconds} sec`,
                );
              } catch (error) {
                this.logger.error(
                  `Failed to send voice message: ${error.message}`,
                );
                await sendMessage(
                  recipient,
                  `Page ${audioFile.page_number}/${pageAudioFiles.length} (${audioFile.duration_seconds} sec): ${publicUrl}`,
                );
              }
            } else {
              await sendMessage(
                recipient,
                `Page ${audioFile.page_number}/${pageAudioFiles.length} (${audioFile.duration_seconds} sec): ${publicUrl}`,
              );
            }

            if (i < pageAudioFiles.length - 1) {
              await this.delay(500);
            }
          }

          await this.delay(500);
          await sendMessage(
            recipient,
            `All audio files sent. Use */history* to access your PDF library.`,
          );

          this.fileService.deleteFile(filePath);
          return;
        }
        const documentRecord = await this.pdfDocumentService.storePdfMetadata(
          filePath,
          pdfData,
          user.id,
        );
        const pdfDocumentDbId = documentRecord ? documentRecord.id : undefined;
        await sendPdfContentToUser(
          filePath,
          recipient,
          pdfData.info,
          pdfData.hash,
          pdfDocumentDbId,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error handling PDF file: ${error.message}`,
        error.stack,
      );
      if (recipient && sendMessage) {
        await sendMessage(
          recipient,
          `❌ *Error Processing PDF*\n\nSorry, we encountered an error while processing your PDF. Please try again or use a different file.`,
        );
      }
    } finally {
      await this.cleanupTemporaryFiles();
    }
  }

  private logPdfBasicInfo(filePath: string, pdfData: PdfParseResult): void {
    this.logger.log(`PDF processed: ${filePath} (${pdfData.numpages} pages)`);
    this.logger.log(`PDF hash: ${pdfData.hash || 'Not calculated'}`);
  }
  public async cleanupTemporaryFiles(): Promise<void> {
    try {
      // Clean up PDF files
      this.pdfParserService.cleanupAllPdfFiles();

      // Clean up audio files
      this.audioStorageService.cleanupAllTemporaryFiles();

      this.logger.log('Temporary files cleanup completed');
    } catch (error) {
      this.logger.error(
        `Error during temporary files cleanup: ${error.message}`,
        error.stack,
      );
    }
  }

  /**
   * Create a delay using a promise
   */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Process a page's content, convert to speech, and notify user
   *
   * @param to User's phone number
   * @param content Page content to process
   * @param pageNumber Current page number
   * @param totalPages Total pages in the document
   * @param documentId Document identifier
   * @param pdfDocumentDbId Database ID of the document
   * @param sendMessage Function to send messages to the user
   * @param sendProgressMessages Whether to send progress messages
   * @returns Object containing paths and metadata for the processed audio
   */
  public async processPageToSpeech(
    to: string,
    content: string,
    pageNumber: number,
    totalPages: number,
    documentId: string,
    pdfDocumentDbId?: string,
    sendMessage?: (to: string, message: string) => Promise<any>,
    sendProgressMessages: boolean = true,
  ): Promise<
    | { localPath?: string; storagePath?: string; durationInSeconds?: number }
    | undefined
  > {
    try {
      // Only send page-specific notifications if sendProgressMessages is true and sendMessage is provided
      if (sendProgressMessages && sendMessage) {
        await sendMessage(
          to,
          `🔊 *Processing Page ${pageNumber}/${totalPages}*\n\nConverting text to speech... This will only take a moment.`,
        );
      }
      this.logger.log(`Processing page ${pageNumber}/${totalPages} with LLM`);
      const userPreferences =
        await this.usersService.getUserPreferencesByPhone(to);
      let language = 'auto';
      if (userPreferences && userPreferences.language) {
        language = userPreferences.language;
      }
      const llmOptions: SummarizationOptions = {};

      if (language !== 'auto') {
        llmOptions.targetLanguage = language;
      }

      const llmResponse = await this.llmService.processPdfPageContent(
        content,
        pageNumber,
        llmOptions,
      );

      if (llmResponse.error) {
        this.logger.error(
          `LLM processing error for page ${pageNumber}: ${llmResponse.error.message}`,
        );
        if (sendProgressMessages && sendMessage) {
          await sendMessage(
            to,
            `⚠️ *Text Processing Issue*\n\nWe encountered a problem with page ${pageNumber}. Our system couldn't properly process the text content.\n\nWe'll continue with the remaining pages.`,
          );
        }
        return;
      }
      const pageIndicator = `Page ${pageNumber} of ${totalPages}. `;
      const contentWithPageIndicator = pageIndicator + llmResponse.summary;
      this.logger.log(`Converting page ${pageNumber}/${totalPages} to speech`);
      let userId = null;
      const users = await this.supabaseService.get('users', {
        filters: { phone_number: to },
      });

      if (users && users.length > 0) {
        userId = users[0].id;
      }

      const ttsResponse = await this.ttsService.convertPdfPageToSpeech(
        contentWithPageIndicator,
        pageNumber,
        documentId,
        userId,
      );

      if (!ttsResponse.success) {
        this.logger.error(
          `TTS processing error for page ${pageNumber}: ${ttsResponse.error.message}`,
        );
        if (sendProgressMessages && sendMessage) {
          await sendMessage(
            to,
            `⚠️ *Speech Synthesis Issue*\n\nWe encountered a problem with page ${pageNumber}. Our system couldn't convert the text to speech.\n\nWe'll continue with the remaining pages.`,
          );
        }
        return;
      }

      const audioUploadResult = await this.audioStorageService.uploadAudioFile(
        ttsResponse.audioFilePath,
      );
      if (!audioUploadResult) {
        this.logger.error(`Error uploading audio file for page ${pageNumber}`);
        if (sendProgressMessages && sendMessage) {
          await sendMessage(
            to,
            `⚠️ *Storage Issue*\n\nWe generated the audio for page ${pageNumber}, but had trouble uploading it to our cloud storage.\n\nWe're still processing your document.`,
          );
        }
        return;
      }

      if (pdfDocumentDbId) {
        await this.audioStorageService.storeAudioMetadata(
          pdfDocumentDbId,
          pageNumber,
          audioUploadResult.storagePath,
          ttsResponse.durationInSeconds,
        );
      }
      if (sendProgressMessages && sendMessage) {
        await sendMessage(
          to,
          `🔊 *Page ${pageNumber}/${totalPages}*\n\n⏱️ *Duration:* ${ttsResponse.durationInSeconds} seconds\n\n🔗 *Listen now:* ${audioUploadResult.publicUrl}`,
        );
      }
      return {
        localPath: ttsResponse.audioFilePath,
        storagePath: audioUploadResult.storagePath,
        durationInSeconds: ttsResponse.durationInSeconds,
      };
    } catch (error) {
      this.logger.error(
        `Error processing page ${pageNumber}: ${error.message}`,
      );
      if (sendProgressMessages && sendMessage) {
        await sendMessage(
          to,
          `❌ *Error Processing Page ${pageNumber}*\n\nWe encountered an unexpected error while processing this page. Please try again later.`,
        );
      }
      return undefined;
    }
  }
}
