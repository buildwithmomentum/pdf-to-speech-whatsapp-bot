import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import * as pdfParse from 'pdf-parse';
import { PDFDocument } from 'pdf-lib';
import {
  OcrPageResult,
  OcrPdfResult,
  OcrOptions,
} from './interfaces/ocr-parser.interface';
import axios from 'axios';
import * as pdfjsLib from 'pdfjs-dist';
import { createCanvas } from 'canvas';

/**
 * Service responsible for OCR processing of image-based PDFs
 * Uses OpenAI's Vision API for text extraction
 */
@Injectable()
export class OcrParserService {
  private readonly logger = new Logger(OcrParserService.name);
  private readonly tempDir: string;
  private readonly openaiApiKey: string;
  private readonly openaiApiUrl: string;

  constructor(private configService: ConfigService) {
    this.tempDir = path.join(process.cwd(), 'temp');
    this.ensureTempDirectory();

    this.openaiApiKey = this.configService.get<string>('OPENAI_API_KEY');
    this.openaiApiUrl =
      this.configService.get<string>('OPENAI_API_URL') ||
      'https://api.openai.com/v1';

    if (!this.openaiApiKey) {
      this.logger.warn(
        'No OpenAI API key provided. OCR functionality will not work.',
      );
    }
  }

  /**
   * Creates the temp directory if it doesn't exist
   */
  private ensureTempDirectory(): void {
    if (!fs.existsSync(this.tempDir)) {
      fs.mkdirSync(this.tempDir, { recursive: true });
      this.logger.log(`Created temp directory: ${this.tempDir}`);
    }
  }

  /**
   * Clean up temporary files
   */
  cleanupTempFiles(): void {
    if (fs.existsSync(this.tempDir)) {
      try {
        const files = fs.readdirSync(this.tempDir);
        for (const file of files) {
          fs.unlinkSync(path.join(this.tempDir, file));
        }
        this.logger.log('Temporary files cleaned up');
      } catch (error) {
        this.logger.error(`Failed to clean up temp files: ${error.message}`);
      }
    }
  }

  /**
   * Check if a PDF is image-based (contains little to no extractable text)
   *
   * @param filePath Path to the PDF file
   * @returns Boolean indicating if the PDF is image-based
   */
  async isImageBasedPdf(filePath: string): Promise<boolean> {
    try {
      // Parse the PDF to extract text
      const dataBuffer = fs.readFileSync(filePath);
      const pdfData = await pdfParse(dataBuffer);

      // Calculate text density (characters per page)
      const charCount = pdfData.text.replace(/\s+/g, '').length;
      const textDensity = charCount / pdfData.numpages;

      // If text density is below threshold, consider it image-based
      // Typically, a text-based PDF would have thousands of characters per page
      const isImageBased = textDensity < 50; // Threshold can be adjusted

      this.logger.log(
        `PDF ${filePath} text density: ${textDensity} chars/page (image-based: ${isImageBased})`,
      );
      return isImageBased;
    } catch (error) {
      this.logger.error(
        `Error checking if PDF is image-based: ${error.message}`,
      );
      // If we can't determine, assume it's not image-based
      return false;
    }
  }

  /**
   * Process an image-based PDF using OCR
   *
   * @param filePath Path to the PDF file
   * @param options OCR processing options
   * @returns OCR results including extracted text
   */
  async processPdfWithOcr(
    filePath: string,
    options?: OcrOptions,
  ): Promise<OcrPdfResult> {
    // Check if OpenAI API key is available
    if (!this.openaiApiKey) {
      throw new Error('OpenAI API key is required for OCR processing');
    }

    try {
      // Check if this is actually an image-based PDF
      const isImageBased = await this.isImageBasedPdf(filePath);

      if (!isImageBased) {
        throw new Error(
          'This PDF appears to be text-based and does not require OCR',
        );
      }

      // Calculate hash for the file
      const fileBuffer = fs.readFileSync(filePath);
      const hash = crypto.createHash('sha256').update(fileBuffer).digest('hex');

      // Convert PDF pages to images and process with OpenAI
      const pdfBytes = fileBuffer;
      const images = await this.convertPdfToImages(pdfBytes);

      this.logger.log(
        `Extracted ${images.length} page images from PDF for OCR processing`,
      );

      // Process each page with OpenAI
      const ocrResults: OcrPageResult[] = [];

      for (let i = 0; i < images.length; i++) {
        const pageNumber = i + 1;
        this.logger.log(`Processing page ${pageNumber} with OCR`);

        try {
          const text = await this.extractTextWithOpenAI(images[i], options);
          ocrResults.push({
            pageNumber,
            text,
          });
        } catch (error) {
          this.logger.error(
            `Error processing page ${pageNumber} with OCR: ${error.message}`,
          );
          // Add an empty result to maintain page ordering
          ocrResults.push({
            pageNumber,
            text: `[OCR ERROR: ${error.message}]`,
          });
        }
      }

      // Clean up temporary image files
      this.cleanupTempFiles();

      return {
        pages: ocrResults,
        totalPages: images.length,
        hash,
        isImageBased: true,
      };
    } catch (error) {
      this.logger.error(`Failed to process PDF with OCR: ${error.message}`);
      throw error;
    }
  }

  /**
   * Convert PDF pages to images
   *
   * @param pdfBytes PDF file as bytes
   * @returns Array of image data in base64 format
   */
  private async convertPdfToImages(pdfBytes: Buffer): Promise<string[]> {
    const images: string[] = [];

    try {
      // Convert Buffer to Uint8Array for PDF.js
      const uint8Array = new Uint8Array(
        pdfBytes.buffer,
        pdfBytes.byteOffset,
        pdfBytes.byteLength,
      );

      // Initialize PDF.js
      const pdf = await pdfjsLib.getDocument({ data: uint8Array }).promise;
      const numPages = pdf.numPages;

      for (let i = 1; i <= numPages; i++) {
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale: 2.0 }); // Higher scale for better quality

        // Prepare canvas for rendering
        const canvas = createCanvas(viewport.width, viewport.height);
        const context = canvas.getContext('2d') as any; // Cast to any to avoid type issues

        // Render PDF page to canvas
        await page.render({
          canvasContext: context,
          viewport,
        }).promise;

        // Convert canvas to image (PNG format)
        const imageData = canvas.toDataURL('image/png');

        // Strip the data URL prefix to get just the base64 data
        const base64Data = imageData.replace(/^data:image\/\w+;base64,/, '');
        images.push(base64Data);

        this.logger.log(`Converted page ${i} to image`);
      }

      return images;
    } catch (error) {
      this.logger.error(`Error converting PDF to images: ${error.message}`);
      throw error;
    }
  }

  /**
   * Extract text from an image using OpenAI's Vision API
   *
   * @param base64Image Image data in base64 format
   * @param options OCR processing options
   * @returns Extracted text
   */
  private async extractTextWithOpenAI(
    base64Image: string,
    options?: OcrOptions,
  ): Promise<string> {
    try {
      const url = `${this.openaiApiUrl}/chat/completions`;

      // Use options to set quality and other parameters
      const quality = options?.quality || 'high';
      const timeout = options?.timeout || 60000;

      const requestData = {
        model: 'gpt-4o',
        messages: [
          {
            role: 'system',
            content:
              'You are an expert OCR system. Extract all text from the image precisely as it appears, preserving formatting, tables, and layout as much as possible. If there are tables, structure them in a readable format.',
          },
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: 'Extract all text from this PDF page image. Preserve paragraphs, line breaks, and formatting. Include all text, headings, tables, captions, and footnotes.',
              },
              {
                type: 'image_url',
                image_url: {
                  url: `data:image/png;base64,${base64Image}`,
                  detail: quality === 'high' ? 'high' : 'low',
                },
              },
            ],
          },
        ],
      };

      const response = await axios.post(url, requestData, {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.openaiApiKey}`,
        },
        timeout,
      });

      // Extract text from response
      const extractedText = response.data.choices[0].message.content;

      return extractedText;
    } catch (error) {
      this.logger.error(`Error extracting text with OpenAI: ${error.message}`);
      throw error;
    }
  }

  /**
   * Get plain text from OCR results
   *
   * @param results OCR results
   * @returns Plain text content
   */
  getPlainTextFromResults(results: OcrPdfResult): string {
    return results.pages.map((page) => page.text).join('\n\n');
  }
}
