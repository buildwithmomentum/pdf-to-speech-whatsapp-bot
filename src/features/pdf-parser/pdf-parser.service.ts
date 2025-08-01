import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import * as pdfParse from 'pdf-parse';
import { PDFDocument } from 'pdf-lib';
import axios from 'axios';
import {
  PdfPageParseResult,
  PdfParseResult,
  PdfDownloadOptions,
  PdfDownloadResult,
} from './interfaces/pdf-parser.interface';
import { OcrParserService } from './ocr-parser.service';

/**
 * Service responsible for parsing PDF documents
 */
@Injectable()
export class PdfParserService {
  private readonly logger = new Logger(PdfParserService.name);
  private readonly downloadDir: string;

  constructor(
    private configService: ConfigService,
    private ocrParserService: OcrParserService,
  ) {
    this.downloadDir = path.join(process.cwd(), 'downloads');
    this.ensureDownloadDirectory();

    // Clean up old files on startup
    this.cleanupOldPdfFiles(24); // Clean files older than 24 hours
  }

  /**
   * Creates the downloads directory if it doesn't exist
   */
  private ensureDownloadDirectory(): void {
    if (!fs.existsSync(this.downloadDir)) {
      fs.mkdirSync(this.downloadDir, { recursive: true });
      this.logger.log(`Created downloads directory: ${this.downloadDir}`);
    }
  }

  /**
   * Clean up all temporary PDF files in the downloads directory
   *
   * @returns Number of files deleted
   */
  cleanupAllPdfFiles(): number {
    try {
      if (!fs.existsSync(this.downloadDir)) {
        return 0;
      }

      const files = fs.readdirSync(this.downloadDir);
      let deletedCount = 0;

      for (const file of files) {
        try {
          const filePath = path.join(this.downloadDir, file);

          // Only delete PDF files, not other types or directories
          if (
            fs.statSync(filePath).isFile() &&
            file.toLowerCase().endsWith('.pdf')
          ) {
            fs.unlinkSync(filePath);
            deletedCount++;
          }
        } catch (error) {
          this.logger.error(
            `Error deleting PDF file ${file}: ${error.message}`,
          );
        }
      }

      this.logger.log(
        `Cleaned up ${deletedCount} PDF files from ${this.downloadDir}`,
      );
      return deletedCount;
    } catch (error) {
      this.logger.error(
        `Error cleaning up PDF files: ${error.message}`,
        error.stack,
      );
      return 0;
    }
  }

  /**
   * Clean up temporary PDF files older than a specific age
   *
   * @param hours Age in hours
   * @returns Number of files deleted
   */
  cleanupOldPdfFiles(hours: number): number {
    try {
      if (!fs.existsSync(this.downloadDir)) {
        return 0;
      }

      const files = fs.readdirSync(this.downloadDir);
      const now = new Date();
      let deletedCount = 0;

      for (const file of files) {
        try {
          const filePath = path.join(this.downloadDir, file);

          // Only process PDF files, not other types or directories
          if (
            fs.statSync(filePath).isFile() &&
            file.toLowerCase().endsWith('.pdf')
          ) {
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
            `Error processing PDF file ${file}: ${error.message}`,
          );
        }
      }

      if (deletedCount > 0) {
        this.logger.log(
          `Cleaned up ${deletedCount} PDF files older than ${hours} hours from ${this.downloadDir}`,
        );
      }

      return deletedCount;
    } catch (error) {
      this.logger.error(
        `Error cleaning up old PDF files: ${error.message}`,
        error.stack,
      );
      return 0;
    }
  }

  /**
   * Parse a PDF file and extract all text content
   * For image-based PDFs, uses OCR processing for better results
   *
   * @param filePath - Path to the PDF file
   * @param calculateHash - Whether to calculate a hash of the file
   * @param statusCallback - Optional callback for status updates
   * @returns PDF data including text content and metadata
   * @throws Error if file not found or parsing fails
   */
  async parsePdf(
    filePath: string,
    calculateHash = false,
    statusCallback?: (status: string) => Promise<void>,
  ): Promise<PdfParseResult> {
    this.validateFilePath(filePath);

    try {
      // Read the PDF file
      const dataBuffer = this.readPdfFile(filePath);

      // Calculate hash if requested
      const hash = calculateHash
        ? this.calculateFileHash(dataBuffer)
        : undefined;

      // Check if this is an image-based PDF
      const isImageBased =
        await this.ocrParserService.isImageBasedPdf(filePath);

      if (isImageBased) {
        this.logger.log(
          `Detected image-based PDF, using OCR for text extraction: ${filePath}`,
        );

        // Notify about OCR detection if callback provided
        if (statusCallback) {
          await statusCallback('ocr_detected');
        }

        try {
          // Notify about OCR processing if callback provided
          if (statusCallback) {
            await statusCallback('ocr_processing');
          }

          // Use OCR processing for image-based PDFs
          const ocrResult =
            await this.ocrParserService.processPdfWithOcr(filePath);

          // Notify about OCR completion if callback provided
          if (statusCallback) {
            await statusCallback('ocr_completed');
          }

          // Parse the PDF just to get metadata
          const data = await pdfParse(dataBuffer);

          // Extract plain text from OCR results
          const plainText =
            this.ocrParserService.getPlainTextFromResults(ocrResult);

          return {
            text: plainText,
            info: data.info,
            metadata: data.metadata,
            numpages: ocrResult.totalPages,
            hash,
            isOcrProcessed: true,
          };
        } catch (ocrError) {
          this.logger.warn(
            `OCR processing failed, falling back to standard parsing: ${ocrError.message}`,
          );
          // Fall back to standard parsing if OCR fails

          // Notify about OCR failure if callback provided
          if (statusCallback) {
            await statusCallback('ocr_failed');
          }
        }
      }

      const data = await pdfParse(dataBuffer);
      this.logger.debug(`PDF parsed successfully: ${filePath}`);

      return {
        text: data.text,
        info: data.info,
        metadata: data.metadata,
        numpages: data.numpages,
        hash,
        isOcrProcessed: false,
      };
    } catch (error) {
      this.handleParsingError('parsePdf', filePath, error);
      throw error;
    }
  }

  /**
   * Parse a PDF file and extract text content page by page
   * For image-based PDFs, uses OCR processing for better results
   *
   * @param filePath - Path to the PDF file
   * @param calculateHash - Whether to calculate a hash of the file
   * @param statusCallback - Optional callback for status updates
   * @returns Object containing an array of page contents and metadata
   * @throws Error if file not found or parsing fails
   */
  async parsePdfByPage(
    filePath: string,
    calculateHash = false,
    statusCallback?: (status: string) => Promise<void>,
  ): Promise<PdfPageParseResult> {
    this.validateFilePath(filePath);

    try {
      const dataBuffer = this.readPdfFile(filePath);
      const hash = calculateHash
        ? this.calculateFileHash(dataBuffer)
        : undefined;
      const isImageBased =
        await this.ocrParserService.isImageBasedPdf(filePath);
      if (isImageBased) {
        this.logger.log(
          `Detected image-based PDF, using OCR for text extraction: ${filePath}`,
        );
        if (statusCallback) {
          await statusCallback('ocr_detected');
        }
        try {
          if (statusCallback) {
            await statusCallback('ocr_processing');
          }
          const ocrResult =
            await this.ocrParserService.processPdfWithOcr(filePath);
          if (statusCallback) {
            await statusCallback('ocr_completed');
          }
          const data = await pdfParse(dataBuffer);

          return {
            pages: ocrResult.pages.map((page) => page.text),
            info: data.info,
            totalPages: ocrResult.totalPages,
            hash,
            isOcrProcessed: true,
          };
        } catch (ocrError) {
          this.logger.warn(
            `OCR processing failed, falling back to standard parsing: ${ocrError.message}`,
          );
          if (statusCallback) {
            await statusCallback('ocr_failed');
          }
        }
      }

      const data = await pdfParse(dataBuffer);
      const pdfDoc = await PDFDocument.load(dataBuffer);
      const totalPages = pdfDoc.getPageCount();
      const pages = await this.extractPagesContent(pdfDoc, totalPages);
      this.logger.log(
        `PDF parsed by page successfully: ${filePath} (${totalPages} pages)`,
      );
      return {
        pages,
        info: data.info,
        totalPages,
        hash,
        isOcrProcessed: false,
      };
    } catch (error) {
      this.handleParsingError('parsePdfByPage', filePath, error);
      throw error;
    }
  }

  /**
   * Download a PDF from a URL and save it to disk
   *
   * @param options - Download options including URL and optional filename
   * @returns Download result including file path and optional hash
   * @throws Error if download fails
   */
  async downloadPdfFromUrl(
    options: PdfDownloadOptions,
  ): Promise<PdfDownloadResult> {
    const { url, filename, calculateHash = false, headers = {} } = options;

    try {
      this.logger.log(`Downloading PDF from URL: ${url}`);

      // Generate a filename if not provided
      const generatedFilename = filename || this.generateFilenameFromUrl(url);

      // Download file content
      const fileContent = await this.downloadFileContent(url, headers);

      // Calculate hash if requested
      const hash = calculateHash
        ? this.calculateFileHash(fileContent)
        : undefined;

      // Save to disk
      const filePath = this.saveFileToDisk(generatedFilename, fileContent);

      // Validate that it's a PDF
      if (!this.validatePdf(filePath)) {
        throw new Error('Downloaded file is not a valid PDF');
      }

      const fileSize = fs.statSync(filePath).size;

      return {
        filePath,
        hash,
        filename: generatedFilename,
        fileSize,
      };
    } catch (error) {
      this.logger.error(`Failed to download PDF: ${error.message}`);
      throw error;
    }
  }

  /**
   * Calculate the SHA-256 hash of a PDF file
   *
   * @param filePath - Path to the PDF file
   * @returns SHA-256 hash as a hex string
   * @throws Error if file not found or hashing fails
   */
  calculatePdfHash(filePath: string): string {
    this.validateFilePath(filePath);

    try {
      const fileBuffer = this.readPdfFile(filePath);
      return this.calculateFileHash(fileBuffer);
    } catch (error) {
      this.logger.error(`Failed to calculate PDF hash: ${error.message}`);
      throw error;
    }
  }

  /**
   * Calculate SHA-256 hash of a buffer
   */
  private calculateFileHash(data: Buffer): string {
    return crypto.createHash('sha256').update(data).digest('hex');
  }

  /**
   * Generate a safe filename from a URL
   */
  private generateFilenameFromUrl(url: string): string {
    // Extract filename from URL or generate a timestamp-based name
    try {
      const urlObj = new URL(url);
      const pathSegments = urlObj.pathname.split('/');
      const lastSegment = pathSegments[pathSegments.length - 1];

      if (lastSegment && lastSegment.toLowerCase().endsWith('.pdf')) {
        // Use the filename from URL path
        return lastSegment.replace(/[^a-zA-Z0-9.-]/g, '_');
      }
    } catch (error) {
      this.logger.warn(`Error parsing URL for filename: ${error.message}`);
    }

    // Fallback to timestamp-based name
    return `document_${Date.now()}.pdf`;
  }

  /**
   * Download file content from a URL
   */
  private async downloadFileContent(
    url: string,
    headers: Record<string, string> = {},
  ): Promise<Buffer> {
    const response = await axios({
      method: 'GET',
      url,
      headers: {
        Accept: '*/*',
        ...headers,
      },
      responseType: 'arraybuffer',
    });

    return response.data;
  }

  /**
   * Save file content to disk with the given filename
   */
  private saveFileToDisk(filename: string, content: Buffer): string {
    const safeFilename = filename.replace(/[^a-zA-Z0-9.-]/g, '_');
    const filePath = path.join(this.downloadDir, safeFilename);

    fs.writeFileSync(filePath, content);

    const fileSize = fs.statSync(filePath).size;
    this.logger.log(`File saved to: ${filePath} (${fileSize} bytes)`);

    return filePath;
  }

  /**
   * Extract content from each page of the PDF
   */
  private async extractPagesContent(
    pdfDoc: PDFDocument,
    totalPages: number,
  ): Promise<string[]> {
    const pages: string[] = [];

    for (let i = 0; i < totalPages; i++) {
      // Create a new document with just the current page
      const singlePageDoc = await PDFDocument.create();
      const [copiedPage] = await singlePageDoc.copyPages(pdfDoc, [i]);
      singlePageDoc.addPage(copiedPage);

      // Save the single page document and parse it
      const pageBuffer = await singlePageDoc.save();
      const pageData = await pdfParse(Buffer.from(pageBuffer));

      // Store the page text content
      pages.push(pageData.text.trim());
    }

    return pages;
  }

  /**
   * Read PDF file from disk
   */
  private readPdfFile(filePath: string): Buffer {
    return fs.readFileSync(filePath);
  }

  /**
   * Validate that file exists at the given path
   */
  private validateFilePath(filePath: string): void {
    if (!fs.existsSync(filePath)) {
      throw new Error(`PDF file not found at: ${filePath}`);
    }
  }

  /**
   * Handle and log parsing errors
   */
  private handleParsingError(
    method: string,
    filePath: string,
    error: any,
  ): void {
    this.logger.error(
      `Failed to parse PDF (${method}): ${error.message}`,
      error.stack,
    );
  }

  /**
   * Create a preview of content for logging
   */
  private previewContent(text: string): string {
    const maxLength = 200;
    return text.length > maxLength
      ? `${text.substring(0, maxLength)}...`
      : text;
  }

  /**
   * Check if a file is a PDF based on extension
   */
  private isPdf(filePath: string): boolean {
    return filePath.toLowerCase().endsWith('.pdf');
  }

  /**
   * Validate that a file is a valid PDF by checking header
   */
  private validatePdf(filePath: string): boolean {
    try {
      // More robust validation: check for PDF header with potential whitespace or BOM
      const buffer = Buffer.alloc(20); // Read more bytes to catch PDF headers with leading whitespace
      const fd = fs.openSync(filePath, 'r');
      const bytesRead = fs.readSync(fd, buffer, 0, 20, 0);
      fs.closeSync(fd);

      // Convert to string and check for PDF header
      const header = buffer.toString('utf8', 0, bytesRead);

      // Check if the file contains the PDF signature anywhere in the first few bytes
      // Some PDFs may have whitespace or other characters before the signature
      return header.includes('%PDF-');
    } catch (error) {
      this.logger.error(`Error validating PDF: ${error.message}`);
      return false;
    }
  }
}
