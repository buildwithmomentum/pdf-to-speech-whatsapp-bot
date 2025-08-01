/**
 * Type definitions for WhatsApp API interactions
 */

/**
 * Represents a WhatsApp message object
 */
export interface WhatsAppMessage {
  from: string;
  id: string;
  timestamp: string;
  type: string;
  text?: {
    body: string;
  };
  document?: {
    id: string;
    mime_type: string;
    filename?: string;
  };
  [key: string]: any; // For other message types
}

/**
 * Response from the WhatsApp API when downloading media
 */
export interface MediaDownloadResult {
  success: boolean;
  filePath?: string;
  fileSize?: number;
  error?: string;
}

/**
 * Configuration options for WhatsApp API
 */
export interface WhatsAppConfig {
  apiUrl: string;
  phoneNumberId: string;
  apiToken: string;
  verifyToken: string;
  downloadDir: string;
}
