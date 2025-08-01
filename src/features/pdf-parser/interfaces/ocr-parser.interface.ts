/**
 * Interfaces for OCR parsing of image-based PDFs
 */

/**
 * Result of OCR processing for a single page
 */
export interface OcrPageResult {
  pageNumber: number;
  text: string;
  confidence?: number;
}

/**
 * Result of OCR processing for a whole PDF
 */
export interface OcrPdfResult {
  pages: OcrPageResult[];
  totalPages: number;
  hash?: string;
  isImageBased: boolean;
}

/**
 * Options for OCR processing
 */
export interface OcrOptions {
  language?: string;
  quality?: 'low' | 'medium' | 'high';
  extractTables?: boolean;
  timeout?: number;
}
