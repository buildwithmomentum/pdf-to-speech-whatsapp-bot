/**
 * Response from the parsePdf method
 */
export interface PdfParseResult {
  text: string;
  info: any;
  metadata: any;
  numpages: number;
  hash?: string; // Optional hash if calculated
  isOcrProcessed?: boolean;
}

/**
 * Response from the parsePdfByPage method
 */
export interface PdfPageParseResult {
  pages: string[];
  info: any;
  totalPages: number;
  hash?: string; // Optional hash if calculated
  isOcrProcessed?: boolean;
}

/**
 * Options for downloading a PDF
 */
export interface PdfDownloadOptions {
  url: string;
  filename?: string;
  calculateHash?: boolean;
  headers?: Record<string, string>;
}

/**
 * Result of a PDF download operation
 */
export interface PdfDownloadResult {
  filePath: string;
  hash?: string;
  filename: string;
  fileSize: number;
}
