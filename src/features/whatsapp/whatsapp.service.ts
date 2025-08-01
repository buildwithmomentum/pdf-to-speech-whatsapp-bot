import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosRequestConfig } from 'axios';
import * as fs from 'fs';
import * as path from 'path';
import { WhatsappSendMessagePayload } from './interfaces/whatsapp.interface';
import { WhatsAppConfig } from './interfaces/whatsapp.types';
import { PdfParserService } from '../pdf-parser/pdf-parser.service';
import { PdfDocumentService } from '../pdf-parser/pdf-document.service';
import { PdfHistoryService } from '../pdf-parser/pdf-history.service';
import { LlmService } from '../llm/llm.service';
import { TtsService } from '../tts/tts.service';
import { AudioStorageService } from '../tts/audio-storage.service';
import { UsersService } from '../users/users.service';
import { UserConfigService } from '../users/user-config.service';
import {
  PdfParseResult,
  PdfPageParseResult,
} from '../pdf-parser/interfaces/pdf-parser.interface';
import { SummarizationOptions } from '../llm/interfaces/llm.interface';
import { SupabaseService } from '../supabase/supabase.service';
import { PdfHistoryService as PdfHistoryServiceImport } from '../pdf-parser/pdf-history.service';
import { FileService } from '../utils/file.service';
import { PdfToSpeechService } from '../pdf-to-speech/pdf-to-speech.service';
import { OcrMessagingService } from '../pdf-parser/ocr-messaging.service';
import {
  MAX_MESSAGE_LENGTH,
  WELCOME_MESSAGE,
  UPLOAD_PDF_MESSAGE,
  UNSUPPORTED_FORMAT_MESSAGE,
  OCR_STATUS_MESSAGE,
  OCR_DETECTION_MESSAGE,
  OCR_PROCESSING_MESSAGE,
  OCR_COMPLETION_MESSAGE,
} from '../utils/app-messages.constants';

/**
 * Service for interacting with the WhatsApp Business API
 * Handles message sending and media download
 */
@Injectable()
export class WhatsappService {
  private readonly logger = new Logger(WhatsappService.name);
  private readonly apiUrl: string;
  private readonly phoneNumberId: string;
  private readonly apiToken: string;
  private readonly downloadDir: string;
  private readonly config: WhatsAppConfig;

  /**
   * Get the message for unsupported formats
   * @returns The unsupported format message
   */
  getUnsupportedFormatMessage(): string {
    return UNSUPPORTED_FORMAT_MESSAGE;
  }

  constructor(
    private configService: ConfigService,
    private pdfParserService: PdfParserService,
    private pdfDocumentService: PdfDocumentService,
    private pdfHistoryService: PdfHistoryService,
    private llmService: LlmService,
    private ttsService: TtsService,
    private audioStorageService: AudioStorageService,
    private usersService: UsersService,
    private userConfigService: UserConfigService,
    private supabaseService: SupabaseService,
    private fileService: FileService,
    private pdfToSpeechService: PdfToSpeechService,
    private ocrMessagingService: OcrMessagingService,
  ) {
    this.phoneNumberId = this.configService.get<string>(
      'WHATSAPP_PHONE_NUMBER_ID',
    );
    this.apiToken = this.configService.get<string>('WHATSAPP_API_TOKEN');
    this.apiUrl =
      this.configService.get<string>('WHATSAPP_API_URL') ||
      'https://graph.facebook.com/v22.0';
    this.downloadDir = path.join(process.cwd(), 'downloads');

    this.config = {
      apiUrl: this.apiUrl,
      phoneNumberId: this.phoneNumberId,
      apiToken: this.apiToken,
      verifyToken: this.configService.get<string>('WHATSAPP_VERIFY_TOKEN'),
      downloadDir: this.downloadDir,
    };

    this.ensureDownloadDirectory();
  }

  private ensureDownloadDirectory(): void {
    if (!fs.existsSync(this.downloadDir)) {
      fs.mkdirSync(this.downloadDir, { recursive: true });
      this.logger.log(`Created downloads directory: ${this.downloadDir}`);
    }
  }

  async sendMessage(to: string, messageText: string): Promise<any> {
    try {
      const payload: WhatsappSendMessagePayload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'text',
        text: { body: messageText },
      };

      const response = await axios.post(
        `${this.apiUrl}/${this.phoneNumberId}/messages`,
        payload,
        this.getAuthHeaders(),
      );

      this.logger.log(`Message sent to ${to}`);
      return response.data;
    } catch (error) {
      this.logger.error(`Failed to send message: ${error.message}`);
      throw error;
    }
  }

  async sendVoiceMessage(to: string, audioUrl: string): Promise<any> {
    try {
      const payload: WhatsappSendMessagePayload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'audio',
        audio: { link: audioUrl },
      };

      const response = await axios.post(
        `${this.apiUrl}/${this.phoneNumberId}/messages`,
        payload,
        this.getAuthHeaders(),
      );

      this.logger.log(`Voice message sent to ${to}`);
      return response.data;
    } catch (error) {
      this.logger.error(`Failed to send voice message: ${error.message}`);
      throw error;
    }
  }

  /**
   * Process an incoming message from a user
   */
  async processIncomingMessage(from: string, message: string): Promise<any> {
    this.logger.log(`Processing message from ${from}: ${message}`);

    try {
      // Get current user mode
      const userMode = await this.usersService.getUserMode(from);
      this.logger.log(`User ${from} is in ${userMode} mode`);

      // Check if it's a command - prioritize commands over other flows
      const trimmedLowerMessage = message.trim().toLowerCase();

      if (trimmedLowerMessage === '/history') {
        // Exit any current mode first
        if (userMode !== 'normal') {
          await this.usersService.setUserMode(from, 'normal');
          this.logger.log(
            `Reset user ${from} to normal mode before entering history mode`,
          );
        }

        // Handle history command using the dedicated service
        return this.pdfHistoryService.getUserPdfHistory(
          from,
          this.sendMessage.bind(this),
          this.delay.bind(this),
        );
      } else if (trimmedLowerMessage === '/config') {
        // Exit any current mode first
        if (userMode !== 'normal') {
          await this.usersService.setUserMode(from, 'normal');
          this.logger.log(
            `Reset user ${from} to normal mode before entering config mode`,
          );
        }

        // Handle configuration command
        return this.userConfigService.handleConfigCommand(
          from,
          this.sendMessage.bind(this),
        );
      } else if (
        trimmedLowerMessage === 'exit' ||
        trimmedLowerMessage === '0'
      ) {
        // Handle exit command for any mode
        if (userMode !== 'normal') {
          // Send appropriate exit message
          if (userMode === 'config') {
            await this.sendMessage(
              from,
              `⚙️ *Configuration Mode Exited*\n\nYou've exited the configuration mode. Your settings have been saved.`,
            );
          } else if (userMode === 'history') {
            await this.sendMessage(
              from,
              `📚 *History Mode Exited* ✅\n\nYou've successfully exited history mode and returned to normal mode. You can now send messages or upload PDFs.\n\nType */history* again if you want to return to your PDF library.`,
            );
          }

          // Set user mode back to normal
          await this.usersService.setUserMode(from, 'normal');
          this.logger.log(
            `User ${from} has exited ${userMode} mode using '${trimmedLowerMessage}' command`,
          );
          return true;
        }
      } else if (trimmedLowerMessage.startsWith('delete ')) {
        // Handle document deletion commands
        const deleteParam = trimmedLowerMessage.substring(7).trim();

        // Use the new handler method
        return this.pdfHistoryService.handleDocumentDeletion(
          deleteParam,
          from,
          this.sendMessage.bind(this),
        );
      } else if (trimmedLowerMessage.startsWith('get ')) {
        // Handle request to get all audio files for a document
        const documentParam = trimmedLowerMessage.substring(4).trim();

        // Use the new handler method
        return this.pdfHistoryService.handleDocumentSelection(
          documentParam,
          from,
          this.sendMessage.bind(this),
          this.delay.bind(this),
          this.sendVoiceMessage.bind(this),
        );
      } else if (/^\d+$/.test(trimmedLowerMessage)) {
        // If user is in config mode, handle as config option selection
        if (userMode === 'config') {
          return this.userConfigService.handleConfigMessage(
            from,
            message,
            this.sendMessage.bind(this),
          );
        }

        // If user is in history mode, handle as document selection
        if (userMode === 'history') {
          // Check if this is a valid document number for this user
          const document = this.pdfHistoryService.getDocumentByNumber(
            from,
            parseInt(trimmedLowerMessage),
          );

          if (document) {
            // Valid document number, proceed with selection
            return this.pdfHistoryService.handleDocumentSelection(
              trimmedLowerMessage,
              from,
              this.sendMessage.bind(this),
              this.delay.bind(this),
              this.sendVoiceMessage.bind(this),
            );
          } else {
            // Invalid document number, send error message but stay in history mode
            await this.sendMessage(
              from,
              `❌ *Invalid Document Number*\n\nThe number you entered doesn't match any document in your recent history.\n\nUse a valid number or type *0* to exit history mode.`,
            );

            return true;
          }
        }

        // In normal mode, check if this is a valid document number
        const document = this.pdfHistoryService.getDocumentByNumber(
          from,
          parseInt(trimmedLowerMessage),
        );

        if (document) {
          // Valid document number, proceed with selection
          return this.pdfHistoryService.handleDocumentSelection(
            trimmedLowerMessage,
            from,
            this.sendMessage.bind(this),
            this.delay.bind(this),
            this.sendVoiceMessage.bind(this),
          );
        } else {
          // Invalid document number in normal mode, send error message
          await this.sendMessage(
            from,
            `❌ *Invalid Command or Document Number*\n\nThe number you entered doesn't match any document in your recent history.\n\nUse */history* to view your documents or upload a PDF to process.`,
          );

          return true;
        }
      }

      // Handle messages based on current mode
      if (userMode === 'config') {
        // Handle configuration flow
        const handled = await this.userConfigService.handleConfigMessage(
          from,
          message,
          this.sendMessage.bind(this),
        );

        if (handled) {
          return true;
        }

        // If we get here, the message wasn't handled by the config flow
        // Exit config mode since user is doing something else
        await this.userConfigService.endActiveConfigSession(from);
        this.logger.log(
          `Automatically ended config session for ${from} due to unhandled message: ${message}`,
        );

        // Send a message to inform the user they've exited config mode
        await this.sendMessage(
          from,
          `⚙️ *Configuration Mode Exited*\n\nYou've exited the configuration mode. Your settings have been saved.`,
        );

        // Small delay before processing the command normally
        await this.delay(300);
      } else if (userMode === 'history') {
        // We'll end the history session since they're typing something else
        await this.pdfHistoryService.endHistorySession(from);
        this.logger.log(
          `Automatically ended history session for ${from} due to unrecognized message: ${message}`,
        );

        // Send a message to inform the user they've exited history mode
        await this.sendMessage(
          from,
          `📚 *History Mode Exited*\n\nYou've exited the history view.`,
        );

        // Small delay before processing the command normally
        await this.delay(300);
      }

      // Check if user is new or existing
      const existingUsers = await this.supabaseService.get('users', {
        filters: { phone_number: from },
      });

      const isNewUser = !existingUsers || existingUsers.length === 0;

      // First, find or create user in Supabase
      const user = await this.usersService.findOrCreateUser(from);
      this.logger.log(`User record processed: ${user.id}`);

      // For new users, send a welcome message
      if (isNewUser) {
        this.logger.log(`Sending welcome message to new user: ${from}`);
        await this.sendMessage(from, WELCOME_MESSAGE);

        // Add a small delay between messages
        await this.delay(500);
      }

      // For both new and existing users, prompt to upload a PDF
      this.logger.log(`Sending upload PDF prompt to user: ${from}`);
      return this.sendMessage(from, UPLOAD_PDF_MESSAGE);
    } catch (error) {
      this.logger.error(`Error processing user message: ${error.message}`);
      // Fallback response in case of errors
      return this.sendMessage(from, UPLOAD_PDF_MESSAGE);
    }
  }

  /**
   * Download media from WhatsApp API
   * For PDFs, delegates to PDF parser service
   *
   * @param mediaId - WhatsApp media ID
   * @param filename - Desired filename for saving
   * @param from - Optional recipient to send parsed content to
   * @returns Path to the downloaded file
   * @throws Error if download fails
   */
  async downloadMedia(
    mediaId: string,
    filename: string,
    from?: string,
  ): Promise<string> {
    try {
      this.logger.log(`Downloading media: ${mediaId}`);

      if (from) {
        const userMode = await this.usersService.getUserMode(from);

        if (userMode !== 'normal') {
          await this.usersService.setUserMode(from, 'normal');
          this.logger.log(
            `Reset user ${from} to normal mode because they uploaded a file`,
          );

          if (userMode === 'config') {
            await this.sendMessage(
              from,
              `⚙️ *Configuration Mode Exited*\n\nYou've exited the configuration mode because you uploaded a file. Your settings have been saved.`,
            );

            await this.delay(300);
          } else if (userMode === 'history') {
            await this.sendMessage(
              from,
              `📚 *History Mode Exited*\n\nYou've exited the history view because you uploaded a file.`,
            );
            await this.delay(300);
          }
        }
      }

      const mediaUrl = await this.getMediaUrl(mediaId);
      const fileContent = await this.downloadFileContent(mediaUrl);
      const filePath = this.saveFileToDisk(filename, fileContent);
      if (filePath.toLowerCase().endsWith('.pdf')) {
        await this.pdfToSpeechService.handlePdfFile(
          filePath,
          from,
          this.sendMessage.bind(this),
          this.sendPdfContentToUser.bind(this),
          this.sendVoiceMessage.bind(this),
        );
      }

      return filePath;
    } catch (error) {
      this.logger.error(`Failed to download media: ${error.message}`);
      throw error;
    }
  }

  /**
   * Gets the download URL for a media ID from WhatsApp API
   */
  private async getMediaUrl(mediaId: string): Promise<string> {
    const mediaInfoResponse = await axios({
      method: 'GET',
      url: `${this.apiUrl}/${mediaId}`,
      headers: {
        Authorization: `Bearer ${this.apiToken}`,
      },
    });

    const mediaUrl = mediaInfoResponse.data?.url;
    if (!mediaUrl) {
      throw new Error('Media URL not found in response');
    }

    return mediaUrl;
  }

  /**
   * Downloads file content from the given URL
   */
  private async downloadFileContent(url: string): Promise<Buffer> {
    const response = await axios({
      method: 'GET',
      url,
      headers: {
        Authorization: `Bearer ${this.apiToken}`,
        'User-Agent': 'WhatsApp/2.19.81 A',
        Accept: '*/*',
      },
      responseType: 'arraybuffer',
    });

    return response.data;
  }

  /**
   * Saves file content to disk with the given filename
   */
  private saveFileToDisk(filename: string, content: Buffer): string {
    const safeFilename = filename.replace(/[^a-zA-Z0-9.-]/g, '_');
    const filePath = path.join(this.downloadDir, safeFilename);

    fs.writeFileSync(filePath, content);

    const fileSize = fs.statSync(filePath).size;
    this.logger.log(`Media saved to: ${filePath} (${fileSize} bytes)`);

    return filePath;
  }

  private async sendPdfContentToUser(
    filePath: string,
    to: string,
    info: any,
    documentHash?: string,
    pdfDocumentDbId?: string,
  ): Promise<void> {
    const tempAudioFiles: string[] = [];

    try {
      if (await this.userConfigService.hasActiveConfigSession(to)) {
        await this.userConfigService.endActiveConfigSession(to);
        this.logger.log(
          `Ended active config session for user ${to} before processing PDF`,
        );
      }
      this.ocrMessagingService.resetUserTracking(to);
      const ocrStatusCallback = this.ocrMessagingService.createStatusCallback(
        to,
        this.sendMessage.bind(this),
      );
      const pageData = await this.pdfParserService.parsePdfByPage(
        filePath,
        true,
        ocrStatusCallback,
      );

      const documentId =
        documentHash ||
        path.basename(filePath, '.pdf').replace(/[^a-zA-Z0-9]/g, '_');
      const isSinglePage = pageData.totalPages === 1;
      const processingStatus = {
        totalPages: pageData.totalPages,
        completed: 0,
      };
      await this.sendMessage(
        to,
        `Processing document: "${info?.Title || 'Untitled PDF'}" (${pageData.totalPages} ${isSinglePage ? 'page' : 'pages'})\n\nConverting to audio. This may take a few minutes.`,
      );
      const processPagesBatched = async (
        pages: string[],
        batchSize: number = 10,
      ) => {
        const pageAudioFilePaths: string[] = [];
        const pageAudioMetadata: {
          storagePath: string;
          durationInSeconds: number;
        }[] = [];
        for (let i = 0; i < pages.length; i += batchSize) {
          const batch = pages.slice(i, i + batchSize);
          const batchPromises = batch.map(async (pageContent, batchIndex) => {
            const pageNumber = i + batchIndex + 1;
            try {
              const result = await this.pdfToSpeechService.processPageToSpeech(
                to,
                pageContent,
                pageNumber,
                pageData.totalPages,
                documentId,
                pdfDocumentDbId,
                this.sendMessage.bind(this),
                false,
              );

              processingStatus.completed++;
              if (
                processingStatus.completed %
                  Math.max(1, Math.floor(pageData.totalPages / 4)) ===
                  0 ||
                processingStatus.completed === i + batch.length
              ) {
                const progressPercent = Math.round(
                  (processingStatus.completed / pageData.totalPages) * 100,
                );
                await this.sendMessage(
                  to,
                  `🔄 *Processing Progress: ${progressPercent}%*\n\n${processingStatus.completed} of ${pageData.totalPages} pages processed.`,
                );
              }

              if (result?.localPath) {
                tempAudioFiles.push(result.localPath);
              }

              return result;
            } catch (error) {
              this.logger.error(
                `Error processing page ${pageNumber}: ${error.message}`,
              );
              // Return undefined for failed pages
              return undefined;
            }
          });

          // Wait for all promises in this batch to resolve
          const batchResults = await Promise.all(batchPromises);

          // Collect results from this batch
          batchResults.forEach((result) => {
            if (result && result.localPath) {
              pageAudioFilePaths.push(result.localPath);

              if (result.storagePath && result.durationInSeconds) {
                pageAudioMetadata.push({
                  storagePath: result.storagePath,
                  durationInSeconds: result.durationInSeconds,
                });
              }
            }
          });
        }

        return { pageAudioFilePaths, pageAudioMetadata };
      };

      // Process all pages in parallel with batching for controlled concurrency
      const { pageAudioFilePaths, pageAudioMetadata } =
        await processPagesBatched(pageData.pages);

      if (pageAudioFilePaths.length > 0 && pdfDocumentDbId && !isSinglePage) {
        try {
          await this.sendMessage(
            to,
            `Creating complete audio file. Please wait...`,
          );

          const mergedFilePath = await this.audioStorageService.mergeAudioFiles(
            pageAudioFilePaths,
            `complete_${documentId.substring(0, 8)}`,
          );
          tempAudioFiles.push(mergedFilePath);
          const totalDurationInSeconds = pageAudioMetadata.reduce(
            (total, file) => total + file.durationInSeconds,
            0,
          );
          const uploadResult =
            await this.audioStorageService.uploadAudioFile(mergedFilePath);

          if (uploadResult) {
            await this.audioStorageService.storeAudioMetadata(
              pdfDocumentDbId,
              0,
              uploadResult.storagePath,
              totalDurationInSeconds,
              true,
            );
            try {
              await this.sendVoiceMessage(to, uploadResult.publicUrl);
              await this.sendMessage(
                to,
                `Complete audio: ${Math.round(totalDurationInSeconds / 60)} min. Individual pages follow.`,
              );
            } catch (error) {
              this.logger.error(
                `Failed to send voice message: ${error.message}`,
              );
              await this.sendMessage(
                to,
                `Complete audio (${Math.round(totalDurationInSeconds / 60)} min): ${uploadResult.publicUrl}`,
              );
            }
            this.audioStorageService.deleteLocalFile(mergedFilePath);
            const index = tempAudioFiles.indexOf(mergedFilePath);
            if (index > -1) {
              tempAudioFiles.splice(index, 1);
            }
          } else {
            this.logger.error(
              `Failed to upload merged audio file for document ${documentId}`,
            );
          }
          await this.delay(1000);
        } catch (error) {
          this.logger.error(
            `Error creating merged audio file: ${error.message}`,
            error.stack,
          );
          await this.sendMessage(
            to,
            `Note: Could not create complete audio file. Individual page files available instead.`,
          );
        }
      }
      if (pageAudioMetadata.length > 0) {
        if (isSinglePage) {
          const metadata = pageAudioMetadata[0];
          const publicUrl = this.audioStorageService.getPublicUrl(
            metadata.storagePath,
          );

          try {
            await this.sendVoiceMessage(to, publicUrl);
            await this.sendMessage(
              to,
              `Audio ready: ${metadata.durationInSeconds} sec`,
            );
          } catch (error) {
            this.logger.error(`Failed to send voice message: ${error.message}`);
            await this.sendMessage(
              to,
              `Audio (${metadata.durationInSeconds} sec): ${publicUrl}`,
            );
          }
        } else {
          // For multi-page PDFs, send the usual list of pages
          await this.sendMessage(to, `Individual page audio files:`);

          const batchSize = 10;
          for (let i = 0; i < pageAudioMetadata.length; i += batchSize) {
            const batch = pageAudioMetadata.slice(i, i + batchSize);

            for (const metadata of batch) {
              const publicUrl = this.audioStorageService.getPublicUrl(
                metadata.storagePath,
              );
              try {
                await this.sendVoiceMessage(to, publicUrl);
                await this.sendMessage(
                  to,
                  `Page ${i + batch.indexOf(metadata) + 1}/${pageData.totalPages}: ${metadata.durationInSeconds} sec`,
                );
              } catch (error) {
                this.logger.error(
                  `Failed to send voice message: ${error.message}`,
                );
                // Fall back to sending the link if voice message fails
                await this.sendMessage(
                  to,
                  `Page ${i + batch.indexOf(metadata) + 1}/${pageData.totalPages} (${metadata.durationInSeconds} sec): ${publicUrl}`,
                );
              }
            }

            // Small delay between batches
            if (i + batchSize < pageAudioMetadata.length) {
              await this.delay(1000);
            }
          }
        }
      }

      // Send completion message
      await this.delay(1000);
      await this.sendMessage(
        to,
        `Conversion complete. ${isSinglePage ? 'Document has' : `All ${pageData.totalPages} pages have`} been converted to audio. Use */history* to access your PDF library.`,
      );

      // Delete the PDF file now that it's been fully processed
      this.fileService.deleteFile(filePath);

      // Clean up any temporary files using the PdfToSpeechService
      await this.pdfToSpeechService.cleanupTemporaryFiles();
    } catch (error) {
      this.logger.error(
        `Error in PDF processing: ${error.message}`,
        error.stack,
      );

      // Notify user of error
      await this.sendMessage(
        to,
        `❌ *PDF Processing Error*\n\nWe encountered an unexpected error while processing your document. Please try again later.`,
      );

      // Clean up any temporary audio files created before the error
      for (const audioFile of tempAudioFiles) {
        if (audioFile && fs.existsSync(audioFile)) {
          this.audioStorageService.deleteLocalFile(audioFile);
        }
      }

      // Clean up any other temporary files using the PdfToSpeechService
      await this.pdfToSpeechService.cleanupTemporaryFiles();
    }
  }

  /**
   * Create a delay using a promise
   */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Get authorization headers for WhatsApp API requests
   */
  private getAuthHeaders(): AxiosRequestConfig {
    return {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiToken}`,
      },
    };
  }
}
