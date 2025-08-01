import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import * as crypto from 'crypto';
import * as ffmpeg from 'fluent-ffmpeg';
import * as ffmpegInstaller from '@ffmpeg-installer/ffmpeg';

// Set ffmpeg path
ffmpeg.setFfmpegPath(ffmpegInstaller.path);

/**
 * Service for handling audio file storage in Supabase
 */
@Injectable()
export class AudioStorageService {
  private readonly logger = new Logger(AudioStorageService.name);
  private readonly bucketName = 'audio';
  private readonly audioOutputDir: string;

  // Track sample files scheduled for deletion
  private sampleFileDeletionTimers: Map<string, NodeJS.Timeout> = new Map();

  constructor(private readonly supabaseService: SupabaseService) {
    this.audioOutputDir = path.join(process.cwd(), 'audio-output');
    this.ensureAudioOutputDirectory();

    // Clean up old files on startup
    this.cleanupOldTemporaryFiles(24); // Clean files older than 24 hours
  }

  /**
   * Creates the audio output directory if it doesn't exist
   */
  private ensureAudioOutputDirectory(): void {
    if (!fs.existsSync(this.audioOutputDir)) {
      fs.mkdirSync(this.audioOutputDir, { recursive: true });
      this.logger.log(`Created audio output directory: ${this.audioOutputDir}`);
    }
  }

  /**
   * Create a temporary path for an audio file
   *
   * @param prefix Optional file prefix
   * @returns Path to a temporary file
   */
  createTempPath(prefix: string = 'audio'): string {
    const randomStr = crypto.randomBytes(8).toString('hex');

    // Create the directory if it doesn't exist
    this.ensureAudioOutputDirectory();

    return path.join(this.audioOutputDir, `${prefix}_${randomStr}.mp3`);
  }

  /**
   * Clean up all temporary files in the audio output directory
   *
   * @returns Number of files deleted
   */
  cleanupAllTemporaryFiles(): number {
    try {
      if (!fs.existsSync(this.audioOutputDir)) {
        return 0;
      }

      const files = fs.readdirSync(this.audioOutputDir);
      let deletedCount = 0;

      for (const file of files) {
        try {
          const filePath = path.join(this.audioOutputDir, file);

          // Only delete files, not directories
          if (fs.statSync(filePath).isFile()) {
            fs.unlinkSync(filePath);
            deletedCount++;
          }
        } catch (error) {
          this.logger.error(
            `Error deleting temporary file ${file}: ${error.message}`,
          );
        }
      }

      this.logger.log(
        `Cleaned up ${deletedCount} temporary files from ${this.audioOutputDir}`,
      );
      return deletedCount;
    } catch (error) {
      this.logger.error(
        `Error cleaning up temporary files: ${error.message}`,
        error.stack,
      );
      return 0;
    }
  }

  /**
   * Clean up temporary files older than a specific age
   *
   * @param hours Age in hours
   * @returns Number of files deleted
   */
  cleanupOldTemporaryFiles(hours: number): number {
    try {
      if (!fs.existsSync(this.audioOutputDir)) {
        return 0;
      }

      const files = fs.readdirSync(this.audioOutputDir);
      const now = new Date();
      let deletedCount = 0;

      for (const file of files) {
        try {
          const filePath = path.join(this.audioOutputDir, file);

          // Only process files, not directories
          if (fs.statSync(filePath).isFile()) {
            const stats = fs.statSync(filePath);
            const fileAge =
              (now.getTime() - stats.mtime.getTime()) / (1000 * 60 * 60); // Age in hours

            if (fileAge > hours) {
              fs.unlinkSync(filePath);
              deletedCount++;
            }
          }
        } catch (error) {
          this.logger.error(
            `Error processing temporary file ${file}: ${error.message}`,
          );
        }
      }

      if (deletedCount > 0) {
        this.logger.log(
          `Cleaned up ${deletedCount} temporary files older than ${hours} hours from ${this.audioOutputDir}`,
        );
      }

      return deletedCount;
    } catch (error) {
      this.logger.error(
        `Error cleaning up old temporary files: ${error.message}`,
        error.stack,
      );
      return 0;
    }
  }

  /**
   * Upload an audio file to Supabase storage
   *
   * @param filePath Local file path
   * @param isSample Whether this is a sample file that should be auto-deleted
   * @param autoDeleteAfterMs Time in ms after which to delete the file (default: 1 minute)
   * @returns Storage path and public URL
   */
  async uploadAudioFile(
    filePath: string,
    isSample: boolean = false,
    autoDeleteAfterMs: number = 60000,
  ): Promise<{ storagePath: string; publicUrl: string } | null> {
    try {
      // Validate file exists
      if (!fs.existsSync(filePath)) {
        this.logger.error(`File not found: ${filePath}`);
        return null;
      }

      // Read file
      const fileContent = fs.readFileSync(filePath);

      // Generate storage path with appropriate prefix for samples
      const filename = path.basename(filePath);
      const prefix = isSample ? 'sample_' : '';
      const storagePath = `${prefix}${Date.now()}_${filename}`;

      // Upload to Supabase
      const supabase = this.supabaseService.getClient();
      const { data, error } = await supabase.storage
        .from(this.bucketName)
        .upload(storagePath, fileContent, {
          contentType: this.getContentType(filePath),
          upsert: true,
        });

      if (error) {
        this.logger.error(`Error uploading file: ${error.message}`);
        return null;
      }

      const { data: urlData } = supabase.storage
        .from(this.bucketName)
        .getPublicUrl(storagePath);

      this.logger.log(`File uploaded to storage: ${storagePath}`);

      // Schedule auto-deletion if this is a sample file
      if (isSample) {
        this.scheduleSampleFileDeletion(storagePath, autoDeleteAfterMs);
      }

      return {
        storagePath,
        publicUrl: urlData.publicUrl,
      };
    } catch (error) {
      this.logger.error(
        `Error in uploadAudioFile: ${error.message}`,
        error.stack,
      );
      return null;
    }
  }

  /**
   * Schedule a sample file for auto-deletion after the specified time
   *
   * @param storagePath Path to the file in storage
   * @param delayMs Time in milliseconds to wait before deletion
   */
  private scheduleSampleFileDeletion(
    storagePath: string,
    delayMs: number,
  ): void {
    // Clear any existing timer for this path
    if (this.sampleFileDeletionTimers.has(storagePath)) {
      clearTimeout(this.sampleFileDeletionTimers.get(storagePath));
    }

    // Set a new timer for deletion
    const timer = setTimeout(async () => {
      await this.deleteSampleFile(storagePath);
      this.sampleFileDeletionTimers.delete(storagePath);
    }, delayMs);

    // Store the timer reference for potential cancellation
    this.sampleFileDeletionTimers.set(storagePath, timer);

    this.logger.log(
      `Scheduled deletion of sample file ${storagePath} after ${delayMs}ms`,
    );
  }

  /**
   * Delete a sample file from storage
   *
   * @param storagePath Path to the file in storage
   * @returns True if successful, false otherwise
   */
  async deleteSampleFile(storagePath: string): Promise<boolean> {
    try {
      const supabase = this.supabaseService.getClient();
      const { error } = await supabase.storage
        .from(this.bucketName)
        .remove([storagePath]);

      if (error) {
        this.logger.error(
          `Error deleting sample file ${storagePath}: ${error.message}`,
        );
        return false;
      }

      this.logger.log(`Successfully deleted sample file: ${storagePath}`);
      return true;
    } catch (error) {
      this.logger.error(
        `Error deleting sample file ${storagePath}: ${error.message}`,
        error.stack,
      );
      return false;
    }
  }

  /**
   * Cancel scheduled deletion of a sample file
   *
   * @param storagePath Path to the file in storage
   */
  cancelScheduledDeletion(storagePath: string): void {
    if (this.sampleFileDeletionTimers.has(storagePath)) {
      clearTimeout(this.sampleFileDeletionTimers.get(storagePath));
      this.sampleFileDeletionTimers.delete(storagePath);
      this.logger.log(`Cancelled scheduled deletion of file: ${storagePath}`);
    }
  }

  /**
   * Store audio file metadata in the audio_files table
   *
   * @param pdfDocumentId PDF document ID
   * @param pageNumber Page number
   * @param storagePath Storage path in Supabase
   * @param durationSeconds Duration in seconds
   * @param isCombinedSummary Whether this is a combined summary of multiple pages
   * @returns Created record or null if failed
   */
  async storeAudioMetadata(
    pdfDocumentId: string,
    pageNumber: number,
    storagePath: string,
    durationSeconds: number,
    isCombinedSummary: boolean = false,
  ): Promise<any> {
    try {
      // Create audio file record
      const audioFile = {
        pdf_document_id: pdfDocumentId,
        page_number: pageNumber,
        storage_path: storagePath,
        duration_seconds: durationSeconds,
        is_combined_summary: isCombinedSummary,
        created_at: new Date(),
      };

      // Store in database
      const result = await this.supabaseService.insert(
        'audio_files',
        audioFile,
      );

      if (result && result.length > 0) {
        this.logger.log(
          `Audio metadata stored in database with ID: ${result[0].id}`,
        );
        return result[0];
      } else {
        this.logger.warn('Failed to store audio metadata in database');
        return null;
      }
    } catch (error) {
      this.logger.error(
        `Error storing audio metadata: ${error.message}`,
        error.stack,
      );
      return null;
    }
  }

  /**
   * Delete a local audio file after it's been uploaded to Supabase
   */
  deleteLocalFile(filePath: string): void {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        this.logger.log(`Deleted local audio file: ${filePath}`);
      }
    } catch (error) {
      this.logger.error(
        `Error deleting local audio file ${filePath}: ${error.message}`,
      );
    }
  }

  /**
   * Get content type based on file extension
   */
  private getContentType(filePath: string): string {
    const ext = path.extname(filePath).toLowerCase();

    switch (ext) {
      case '.mp3':
        return 'audio/mpeg';
      case '.wav':
        return 'audio/wav';
      case '.ogg':
        return 'audio/ogg';
      default:
        return 'application/octet-stream';
    }
  }

  async getAudioFilesForDocument(pdfDocumentId: string): Promise<any[]> {
    try {
      const audioFiles = await this.supabaseService.get('audio_files', {
        filters: { pdf_document_id: pdfDocumentId },
        order: { column: 'page_number', ascending: true },
      });

      this.logger.log(
        `Retrieved ${audioFiles?.length || 0} audio files for document: ${pdfDocumentId}`,
      );
      return audioFiles || [];
    } catch (error) {
      this.logger.error(
        `Error retrieving audio files: ${error.message}`,
        error.stack,
      );
      return [];
    }
  }

  /**
   * Get public URL for an audio file
   *
   * @param storagePath Storage path in Supabase
   * @returns Public URL to access the file
   */
  getPublicUrl(storagePath: string): string {
    try {
      const supabase = this.supabaseService.getClient();
      const { data } = supabase.storage
        .from(this.bucketName)
        .getPublicUrl(storagePath);

      return data.publicUrl;
    } catch (error) {
      this.logger.error(
        `Error generating public URL: ${error.message}`,
        error.stack,
      );
      return '';
    }
  }

  /**
   * Delete an audio file from storage
   *
   * @param storagePath Path to the file in storage
   * @returns True if deletion was successful, false otherwise
   */
  async deleteAudioFile(storagePath: string): Promise<boolean> {
    try {
      const supabase = this.supabaseService.getClient();
      const { error } = await supabase.storage
        .from(this.bucketName)
        .remove([storagePath]);

      if (error) {
        this.logger.error(
          `Error deleting audio file ${storagePath}: ${error.message}`,
        );
        return false;
      }

      this.logger.log(`Successfully deleted audio file: ${storagePath}`);
      return true;
    } catch (error) {
      this.logger.error(
        `Error deleting audio file ${storagePath}: ${error.message}`,
        error.stack,
      );
      return false;
    }
  }

  /**
   * Merge multiple audio files into a single file
   *
   * @param audioFilePaths Array of local file paths to merge
   * @param outputFilename Optional output filename (without extension)
   * @returns Path to the merged audio file
   */
  async mergeAudioFiles(
    audioFilePaths: string[],
    outputFilename: string = `merged_${Date.now()}`,
  ): Promise<string> {
    try {
      // Validate input
      if (!audioFilePaths || audioFilePaths.length === 0) {
        throw new Error('No audio files provided for merging');
      }

      // Filter out non-existent files
      const existingFiles = audioFilePaths.filter((filePath) =>
        fs.existsSync(filePath),
      );

      if (existingFiles.length === 0) {
        throw new Error('None of the provided audio files exist');
      }

      // If only one file, return it directly (no need to merge)
      if (existingFiles.length === 1) {
        this.logger.log(
          `Only one file to merge, returning it directly: ${existingFiles[0]}`,
        );
        return existingFiles[0];
      }

      // Create temporary file path for the merged output
      const outputPath = this.createTempPath(outputFilename);

      // Create a temporary list file for ffmpeg to use
      const listFilePath = path.join(
        path.dirname(outputPath),
        `${path.basename(outputPath, '.mp3')}_list.txt`,
      );

      // Write the list of files to the temporary list file
      const listContent = existingFiles
        .map((file) => `file '${file.replace(/\\/g, '/')}'`)
        .join('\n');
      fs.writeFileSync(listFilePath, listContent);

      this.logger.log(`Created temporary list file at ${listFilePath}`);

      // Return a promise that resolves when ffmpeg finishes
      return new Promise((resolve, reject) => {
        ffmpeg()
          .input(listFilePath)
          .inputOptions(['-f', 'concat', '-safe', '0'])
          .output(outputPath)
          .outputOptions(['-c', 'copy']) // Use copy to avoid re-encoding, preserving quality
          .on('start', (commandLine) => {
            this.logger.log(`Started ffmpeg with command: ${commandLine}`);
          })
          .on('error', (err, stdout, stderr) => {
            this.logger.error(`Error merging audio files: ${err.message}`);
            this.logger.error(`ffmpeg stderr: ${stderr}`);
            // Clean up list file
            if (fs.existsSync(listFilePath)) {
              fs.unlinkSync(listFilePath);
            }
            reject(err);
          })
          .on('end', () => {
            this.logger.log(
              `Successfully merged ${existingFiles.length} audio files to ${outputPath}`,
            );
            // Clean up list file
            if (fs.existsSync(listFilePath)) {
              fs.unlinkSync(listFilePath);
            }
            resolve(outputPath);
          })
          .run();
      });
    } catch (error) {
      this.logger.error(
        `Failed to merge audio files: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Merge all audio files for a PDF document into a single file
   *
   * @param pdfDocumentId The PDF document ID
   * @returns Path to the merged audio file, or null if failed
   */
  async mergeAudioFilesForDocument(
    pdfDocumentId: string,
  ): Promise<string | null> {
    try {
      // Get all audio files for the document
      const audioFiles = await this.getAudioFilesForDocument(pdfDocumentId);

      if (!audioFiles || audioFiles.length === 0) {
        this.logger.warn(`No audio files found for document ${pdfDocumentId}`);
        return null;
      }

      // Download all audio files to local temporary storage
      const localFilePaths: string[] = [];

      for (const audioFile of audioFiles) {
        try {
          const supabase = this.supabaseService.getClient();
          const { data, error } = await supabase.storage
            .from(this.bucketName)
            .download(audioFile.storage_path);

          if (error) {
            this.logger.error(
              `Error downloading audio file ${audioFile.storage_path}: ${error.message}`,
            );
            continue;
          }

          // Create a local temporary file
          const localPath = this.createTempPath(
            `download_${audioFile.page_number}`,
          );
          fs.writeFileSync(localPath, Buffer.from(await data.arrayBuffer()));

          localFilePaths.push(localPath);
          this.logger.log(
            `Downloaded audio file for page ${audioFile.page_number} to ${localPath}`,
          );
        } catch (downloadError) {
          this.logger.error(
            `Error downloading audio file: ${downloadError.message}`,
          );
          // Continue with other files
        }
      }

      if (localFilePaths.length === 0) {
        this.logger.error(
          `Failed to download any audio files for document ${pdfDocumentId}`,
        );
        return null;
      }

      // Merge the audio files
      const mergedFilePath = await this.mergeAudioFiles(
        localFilePaths,
        `complete_${pdfDocumentId.substring(0, 8)}`,
      );

      // Clean up downloaded files
      for (const filePath of localFilePaths) {
        this.deleteLocalFile(filePath);
      }

      return mergedFilePath;
    } catch (error) {
      this.logger.error(
        `Error merging audio files for document ${pdfDocumentId}: ${error.message}`,
        error.stack,
      );
      return null;
    }
  }
}
