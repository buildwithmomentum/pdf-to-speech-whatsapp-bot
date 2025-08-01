import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { PdfDocumentService } from './pdf-document.service';
import { AudioStorageService } from '../tts/audio-storage.service';
import { UsersService } from '../users/users.service';

/**
 * Service for handling PDF history operations
 */
@Injectable()
export class PdfHistoryService {
  private readonly logger = new Logger(PdfHistoryService.name);

  // Track active history sessions by phone number for state handling
  private activeHistorySessions: Map<string, boolean> = new Map();

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly pdfDocumentService: PdfDocumentService,
    private readonly audioStorageService: AudioStorageService,
    @Inject(forwardRef(() => UsersService))
    private readonly usersService: UsersService,
  ) {}

  /**
   * Check if user has an active history session
   * @param phoneNumber User's phone number
   * @returns True if user has an active history session
   */
  async hasActiveHistorySession(phoneNumber: string): Promise<boolean> {
    // Check the user mode in the database
    return await this.usersService.isUserInMode(phoneNumber, 'history');
  }

  /**
   * Start a history session for a user
   * @param phoneNumber User's phone number
   */
  async startHistorySession(phoneNumber: string): Promise<void> {
    // Set user mode to 'history'
    await this.usersService.setUserMode(phoneNumber, 'history');

    this.logger.log(`Started history session for ${phoneNumber}`);
  }

  /**
   * End a history session for a user
   * @param phoneNumber User's phone number
   */
  async endHistorySession(phoneNumber: string): Promise<void> {
    // Set user mode back to normal
    await this.usersService.setUserMode(phoneNumber, 'normal');

    this.logger.log(`Ended history session for ${phoneNumber}`);
  }

  /**
   * Retrieves and sends user PDF history with associated audio files
   *
   * @param phoneNumber - User's phone number
   * @param messageSender - Function to send messages back to the user
   * @param delayFunction - Function to create delays between messages
   * @returns Success status
   */
  async getUserPdfHistory(
    phoneNumber: string,
    messageSender: (to: string, message: string) => Promise<any>,
    delayFunction: (ms: number) => Promise<void>,
  ): Promise<boolean> {
    try {
      // Start a history session for this user
      await this.startHistorySession(phoneNumber);

      // Find the user by phone number
      const users = await this.supabaseService.get('users', {
        filters: { phone_number: phoneNumber },
      });

      if (!users || users.length === 0) {
        await messageSender(
          phoneNumber,
          `❓ *No User Found*\n\nWe couldn't find your user record in our system. Please try sending a message first.`,
        );
        await this.endHistorySession(phoneNumber);
        return false;
      }

      const userId = users[0].id;

      // Get all PDFs for this user
      const documents = await this.pdfDocumentService.getUserPdfs(userId);

      if (!documents || documents.length === 0) {
        await messageSender(
          phoneNumber,
          `📕 *No PDF History*\n\nYou haven't processed any PDF documents yet. Upload a PDF file to get started!`,
        );
        await this.endHistorySession(phoneNumber);
        return false;
      }

      // Send initial response with an explanation that user is in history mode
      await messageSender(
        phoneNumber,
        `📚 *History Mode Activated*\n\nYou are now in history mode where you can access your previous PDF documents. Type *exit* or *0* at any time to return to normal mode.\n\nYou have processed ${documents.length} PDF documents. Here's your document library:`,
      );

      // Store the document list in memory for reference by document number
      // We'll use this to map document numbers to document IDs
      this.storeDocumentListForUser(phoneNumber, documents);

      // Process each document (limit to most recent 10 to avoid flooding)
      const recentDocs = documents.slice(0, 10);

      for (let i = 0; i < recentDocs.length; i++) {
        const doc = recentDocs[i];
        const docNumber = i + 1; // User-friendly document number (1-based)

        // Get audio file count for this document
        const audioFiles =
          await this.audioStorageService.getAudioFilesForDocument(doc.id);

        // Format date
        const dateProcessed = new Date(doc.created_at);
        const formattedDate = dateProcessed.toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        });

        // Send document info without audio links, but with document number prominently displayed
        await messageSender(
          phoneNumber,
          `📄 *Document #${docNumber}*\n\n*Filename:* ${doc.filename}\n*Pages:* ${doc.page_count}\n*Processed On:* ${formattedDate}\n*Audio Files:* ${audioFiles.length}`,
        );

        // Add a delay between documents
        if (i < recentDocs.length - 1) {
          await delayFunction(300);
        }
      }

      // If there are more documents than we showed
      if (documents.length > 10) {
        await delayFunction(500);
        await messageSender(
          phoneNumber,
          `📚 *${documents.length - 10} more documents in your history*\n\nWe've shown your ${recentDocs.length} most recent documents.`,
        );
      }

      // Add commands information with simplified instructions for non-technical users
      await delayFunction(800);
      await messageSender(
        phoneNumber,
        `🎧 *Get Audio Files*\n\n• Simply reply with the document number\n  Example: *1* for Document #1\n\n• Or use: *get 1* for Document #1`,
      );

      // Add deletion options
      await delayFunction(500);
      await messageSender(
        phoneNumber,
        `🗑️ *Delete Options*\n\n• To delete a document: *delete 1* for Document #1\n• To delete all documents: *delete all*`,
      );

      // Add a separate and prominent exit message
      await delayFunction(500);
      await messageSender(
        phoneNumber,
        `🚪 *Exit History Mode*\n\nTo exit history mode and return to normal mode, simply type:\n\n*exit* or *0*`,
      );

      return true;
    } catch (error) {
      this.logger.error(
        `Error retrieving user PDF history: ${error.message}`,
        error.stack,
      );
      await messageSender(
        phoneNumber,
        `❌ *Error Retrieving History*\n\nWe encountered a problem while retrieving your PDF history: ${error.message}\n\nPlease try again later.`,
      );
      await this.endHistorySession(phoneNumber);
      return false;
    }
  }

  // A map to store document lists by phone number
  private userDocumentLists: Map<string, any[]> = new Map();

  /**
   * Store document list for a user to reference by document number
   */
  private storeDocumentListForUser(
    phoneNumber: string,
    documents: any[],
  ): void {
    this.userDocumentLists.set(phoneNumber, documents);

    // Set an expiration timeout (30 minutes)
    setTimeout(
      () => {
        if (this.userDocumentLists.has(phoneNumber)) {
          this.userDocumentLists.delete(phoneNumber);
          this.logger.log(
            `Expired document list for phone number: ${phoneNumber}`,
          );
        }
      },
      30 * 60 * 1000,
    );
  }

  /**
   * Get document by number for a user
   * @param phoneNumber User's phone number
   * @param documentNumber Document number (1-based)
   * @returns Document object or null if not found
   */
  getDocumentByNumber(phoneNumber: string, documentNumber: number): any {
    const documents = this.userDocumentLists.get(phoneNumber);
    if (!documents) return null;

    // Convert to 0-based index
    const index = documentNumber - 1;

    // Check if index is valid
    if (index < 0 || index >= documents.length) return null;

    return documents[index];
  }

  /**
   * Handle document number or ID selection to get audio files
   * @param selection String selection (could be a number or UUID)
   * @param phoneNumber User's phone number
   * @param messageSender Function to send messages
   * @param delayFunction Function for delays
   * @returns Success status
   */
  async handleDocumentSelection(
    selection: string,
    phoneNumber: string,
    messageSender: (to: string, message: string) => Promise<any>,
    delayFunction: (ms: number) => Promise<void>,
    voiceMessageSender?: (to: string, audioUrl: string) => Promise<any>,
  ): Promise<boolean> {
    try {
      // Check if user wants to exit history mode
      if (selection === '0') {
        // Handle exit command
        await messageSender(
          phoneNumber,
          `📚 *History Mode Exited* ✅\n\nYou've successfully exited history mode and returned to normal mode. You can now send messages or upload PDFs.\n\nType */history* again if you want to return to your PDF library.`,
        );

        // End history session
        if (this.hasActiveHistorySession(phoneNumber)) {
          this.endHistorySession(phoneNumber);
          this.logger.log(
            `Ended history session for ${phoneNumber} using '0' exit command`,
          );
        }

        return true;
      }

      let documentId: string;

      // Check if selection is a number
      if (/^\d+$/.test(selection)) {
        const documentNumber = parseInt(selection);
        const document = this.getDocumentByNumber(phoneNumber, documentNumber);

        if (!document) {
          await messageSender(
            phoneNumber,
            `❌ *Invalid Document Number*\n\nDocument #${documentNumber} was not found in your recent history.\n\nTry viewing your history again with /history and select a valid document number, or type *0* to exit.`,
          );

          // End history session as user entered an invalid number
          if (this.hasActiveHistorySession(phoneNumber)) {
            this.endHistorySession(phoneNumber);
            this.logger.log(
              `Ended history session for ${phoneNumber} due to invalid document number`,
            );
          }

          return false;
        }

        documentId = document.id;
      } else {
        // Assume it's a UUID
        documentId = selection;
      }

      // Get audio files for this document
      const result = await this.getDocumentAudioFiles(
        documentId,
        phoneNumber,
        messageSender,
        delayFunction,
        voiceMessageSender,
      );

      // End history session after successfully sending document audio
      if (this.hasActiveHistorySession(phoneNumber)) {
        this.endHistorySession(phoneNumber);
        this.logger.log(
          `Ended history session for ${phoneNumber} after successful document selection`,
        );
      }

      return result;
    } catch (error) {
      this.logger.error(
        `Error handling document selection: ${error.message}`,
        error.stack,
      );
      await messageSender(
        phoneNumber,
        `❌ *Error Processing Selection*\n\nWe encountered a problem: ${error.message}\n\nPlease try again later.`,
      );

      // End history session on error
      if (this.hasActiveHistorySession(phoneNumber)) {
        this.endHistorySession(phoneNumber);
        this.logger.log(
          `Ended history session for ${phoneNumber} due to error: ${error.message}`,
        );
      }

      return false;
    }
  }

  /**
   * Delete a document by number or ID
   * @param selection String selection (could be a number or UUID)
   * @param phoneNumber User's phone number
   * @param messageSender Function to send messages
   * @returns Success status
   */
  async handleDocumentDeletion(
    selection: string,
    phoneNumber: string,
    messageSender: (to: string, message: string) => Promise<any>,
  ): Promise<boolean> {
    try {
      // Check if user wants to exit history mode
      if (selection === '0') {
        // Handle exit command
        await messageSender(
          phoneNumber,
          `📚 *History Mode Exited* ✅\n\nYou've successfully exited history mode and returned to normal mode. You can now send messages or upload PDFs.\n\nType */history* again if you want to return to your PDF library.`,
        );

        // End history session
        if (this.hasActiveHistorySession(phoneNumber)) {
          this.endHistorySession(phoneNumber);
          this.logger.log(
            `Ended history session for ${phoneNumber} using '0' exit command`,
          );
        }

        return true;
      }

      // If selection is "all", delete all documents
      if (selection.toLowerCase() === 'all') {
        const result = await this.deleteAllDocuments(
          phoneNumber,
          messageSender,
        );

        // End history session after deletion
        if (this.hasActiveHistorySession(phoneNumber)) {
          this.endHistorySession(phoneNumber);
          this.logger.log(
            `Ended history session for ${phoneNumber} after deleting all documents`,
          );
        }

        return result;
      }

      let documentId: string;

      // Check if selection is a number
      if (/^\d+$/.test(selection)) {
        const documentNumber = parseInt(selection);
        const document = this.getDocumentByNumber(phoneNumber, documentNumber);

        if (!document) {
          await messageSender(
            phoneNumber,
            `❌ *Invalid Document Number*\n\nDocument #${documentNumber} was not found in your recent history.\n\nTry viewing your history again with /history and select a valid document number, or type *0* to exit.`,
          );

          // End history session for invalid input
          if (this.hasActiveHistorySession(phoneNumber)) {
            this.endHistorySession(phoneNumber);
            this.logger.log(
              `Ended history session for ${phoneNumber} due to invalid document number for deletion`,
            );
          }

          return false;
        }

        documentId = document.id;
      } else {
        // Assume it's a UUID
        documentId = selection;
      }

      // Delete the document
      const result = await this.deleteDocument(
        documentId,
        phoneNumber,
        messageSender,
      );

      // End history session after deletion
      if (this.hasActiveHistorySession(phoneNumber)) {
        this.endHistorySession(phoneNumber);
        this.logger.log(
          `Ended history session for ${phoneNumber} after deleting document`,
        );
      }

      return result;
    } catch (error) {
      this.logger.error(
        `Error handling document deletion: ${error.message}`,
        error.stack,
      );
      await messageSender(
        phoneNumber,
        `❌ *Error Processing Deletion*\n\nWe encountered a problem: ${error.message}\n\nPlease try again later.`,
      );

      // End history session on error
      if (this.hasActiveHistorySession(phoneNumber)) {
        this.endHistorySession(phoneNumber);
        this.logger.log(
          `Ended history session for ${phoneNumber} due to error during deletion: ${error.message}`,
        );
      }

      return false;
    }
  }

  /**
   * Deletes a single document and its associated audio files
   *
   * @param documentId - ID of the document to delete
   * @param phoneNumber - User's phone number for verification
   * @param messageSender - Function to send messages back to the user
   * @returns Success status
   */
  async deleteDocument(
    documentId: string,
    phoneNumber: string,
    messageSender: (to: string, message: string) => Promise<any>,
  ): Promise<boolean> {
    try {
      // Find the user by phone number
      const users = await this.supabaseService.get('users', {
        filters: { phone_number: phoneNumber },
      });

      if (!users || users.length === 0) {
        await messageSender(
          phoneNumber,
          `❓ *Authorization Error*\n\nCould not verify your user account. Please try again later.`,
        );
        return false;
      }

      const userId = users[0].id;

      // Verify the document belongs to this user
      const documents = await this.supabaseService.get('pdf_documents', {
        filters: { id: documentId, user_id: userId },
      });

      if (!documents || documents.length === 0) {
        await messageSender(
          phoneNumber,
          `❌ *Document Not Found*\n\nEither the document doesn't exist or you don't have permission to delete it.`,
        );
        return false;
      }

      // Get audio files for this document to delete from storage
      const audioFiles =
        await this.audioStorageService.getAudioFilesForDocument(documentId);

      // Delete audio files from storage
      for (const audio of audioFiles) {
        await this.audioStorageService.deleteAudioFile(audio.storage_path);
      }

      // Delete audio files from database (will cascade delete due to foreign key)
      // and delete the document
      await this.supabaseService.delete('pdf_documents', { id: documentId });

      await messageSender(
        phoneNumber,
        `✅ *Document Deleted*\n\nSuccessfully deleted document and ${audioFiles.length} related audio files.`,
      );

      return true;
    } catch (error) {
      this.logger.error(
        `Error deleting document: ${error.message}`,
        error.stack,
      );
      await messageSender(
        phoneNumber,
        `❌ *Error Deleting Document*\n\nWe encountered a problem: ${error.message}\n\nPlease try again later.`,
      );
      return false;
    }
  }

  /**
   * Deletes all documents and associated audio files for a user
   *
   * @param phoneNumber - User's phone number
   * @param messageSender - Function to send messages back to the user
   * @returns Success status
   */
  async deleteAllDocuments(
    phoneNumber: string,
    messageSender: (to: string, message: string) => Promise<any>,
  ): Promise<boolean> {
    try {
      // Find the user by phone number
      const users = await this.supabaseService.get('users', {
        filters: { phone_number: phoneNumber },
      });

      if (!users || users.length === 0) {
        await messageSender(
          phoneNumber,
          `❓ *Authorization Error*\n\nCould not verify your user account. Please try again later.`,
        );
        return false;
      }

      const userId = users[0].id;

      // Get all documents for this user
      const documents = await this.pdfDocumentService.getUserPdfs(userId);

      if (!documents || documents.length === 0) {
        await messageSender(
          phoneNumber,
          `📕 *No Documents Found*\n\nYou don't have any documents to delete.`,
        );
        return false;
      }

      // Count of audio files deleted
      let totalAudioFiles = 0;

      // For each document, delete its audio files from storage
      for (const doc of documents) {
        const audioFiles =
          await this.audioStorageService.getAudioFilesForDocument(doc.id);
        totalAudioFiles += audioFiles.length;

        for (const audio of audioFiles) {
          await this.audioStorageService.deleteAudioFile(audio.storage_path);
        }
      }

      // Delete all documents for this user (will cascade delete audio files from database)
      await this.supabaseService.delete('pdf_documents', { user_id: userId });

      await messageSender(
        phoneNumber,
        `✅ *All Documents Deleted*\n\nSuccessfully deleted ${documents.length} documents and ${totalAudioFiles} audio files from your history.`,
      );

      return true;
    } catch (error) {
      this.logger.error(
        `Error deleting all documents: ${error.message}`,
        error.stack,
      );
      await messageSender(
        phoneNumber,
        `❌ *Error Deleting Documents*\n\nWe encountered a problem: ${error.message}\n\nPlease try again later.`,
      );
      return false;
    }
  }

  /**
   * Gets all audio files for a specific document
   *
   * @param documentId - ID of the document to get audio files for
   * @param phoneNumber - User's phone number for verification
   * @param messageSender - Function to send messages back to the user
   * @param delayFunction - Function to create delays between messages
   * @returns Success status
   */
  async getDocumentAudioFiles(
    documentId: string,
    phoneNumber: string,
    messageSender: (to: string, message: string) => Promise<any>,
    delayFunction: (ms: number) => Promise<void>,
    voiceMessageSender?: (to: string, audioUrl: string) => Promise<any>,
  ): Promise<boolean> {
    try {
      // Find the user by phone number
      const users = await this.supabaseService.get('users', {
        filters: { phone_number: phoneNumber },
      });

      if (!users || users.length === 0) {
        await messageSender(
          phoneNumber,
          `❓ *Authorization Error*\n\nCould not verify your user account. Please try again later.`,
        );
        return false;
      }

      const userId = users[0].id;

      // Verify the document belongs to this user
      const documents = await this.supabaseService.get('pdf_documents', {
        filters: { id: documentId, user_id: userId },
      });

      if (!documents || documents.length === 0) {
        await messageSender(
          phoneNumber,
          `❌ *Document Not Found*\n\nEither the document doesn't exist or you don't have permission to access it.`,
        );
        return false;
      }

      const document = documents[0];

      // Get all audio files for this document
      const audioFiles =
        await this.audioStorageService.getAudioFilesForDocument(documentId);

      if (!audioFiles || audioFiles.length === 0) {
        await messageSender(
          phoneNumber,
          `⚠️ *No Audio Files Found*\n\nWe couldn't find any audio files for this document. They may have been removed or not properly processed.`,
        );
        return false;
      }

      // Check for the combined audio file (page_number = 0)
      const combinedAudioFile = audioFiles.find(
        (file) => file.page_number === 0,
      );

      // Get only page audio files (exclude combined file)
      const pageAudioFiles = audioFiles
        .filter((file) => file.page_number > 0)
        .sort((a, b) => a.page_number - b.page_number);

      // Send message about retrieving all files
      await messageSender(
        phoneNumber,
        `📂 *Retrieving All Audio Files*\n\nDocument: ${document.filename}\nPages: ${document.page_count}\nAudio Files: ${pageAudioFiles.length}\n\nSending all audio links now...`,
      );

      // First send the combined file link if it exists
      if (combinedAudioFile) {
        const publicUrl = this.audioStorageService.getPublicUrl(
          combinedAudioFile.storage_path,
        );

        if (voiceMessageSender) {
          try {
            await voiceMessageSender(phoneNumber, publicUrl);
            await messageSender(
              phoneNumber,
              `Complete audio: ${Math.round(combinedAudioFile.duration_seconds / 60)} min. Individual pages follow.`,
            );
          } catch (error) {
            // Fall back to link if voice message fails
            await messageSender(
              phoneNumber,
              `Complete audio (${Math.round(combinedAudioFile.duration_seconds / 60)} min): ${publicUrl}`,
            );
          }
        } else {
          await messageSender(
            phoneNumber,
            `Complete audio (${Math.round(combinedAudioFile.duration_seconds / 60)} min): ${publicUrl}`,
          );
        }
      }

      // Send links to all individual page audio files
      await delayFunction(500);

      for (let i = 0; i < pageAudioFiles.length; i++) {
        const audioFile = pageAudioFiles[i];
        const publicUrl = this.audioStorageService.getPublicUrl(
          audioFile.storage_path,
        );

        if (voiceMessageSender) {
          try {
            await voiceMessageSender(phoneNumber, publicUrl);
            await messageSender(
              phoneNumber,
              `Page ${audioFile.page_number}/${document.page_count}: ${audioFile.duration_seconds} sec`,
            );
          } catch (error) {
            // Fall back to link if voice message fails
            await messageSender(
              phoneNumber,
              `Page ${audioFile.page_number}/${document.page_count} (${audioFile.duration_seconds} sec): ${publicUrl}`,
            );
          }
        } else {
          await messageSender(
            phoneNumber,
            `Page ${audioFile.page_number}/${document.page_count} (${audioFile.duration_seconds} sec): ${publicUrl}`,
          );
        }
        if (i < pageAudioFiles.length - 1) {
          await delayFunction(300);
        }
      }

      await delayFunction(500);
      await messageSender(
        phoneNumber,
        `All audio files sent. Type *0* or *exit* to return to normal mode.`,
      );

      return true;
    } catch (error) {
      this.logger.error(
        `Error retrieving document audio files: ${error.message}`,
        error.stack,
      );
      await messageSender(
        phoneNumber,
        `❌ *Error Retrieving Audio Files*\n\nWe encountered a problem: ${error.message}\n\nPlease try again later.`,
      );
      return false;
    }
  }
}
