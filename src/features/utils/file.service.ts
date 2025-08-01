import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';

/**
 * Service for file operations
 */
@Injectable()
export class FileService {
  private readonly logger = new Logger(FileService.name);

  /**
   * Delete a file from the filesystem
   * @param filePath Path to the file to delete
   */
  public deleteFile(filePath: string): void {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        this.logger.log(`Deleted file: ${filePath}`);
      }
    } catch (error) {
      this.logger.error(`Error deleting file ${filePath}: ${error.message}`);
      // Non-critical error, so we just log it and continue
    }
  }
}
