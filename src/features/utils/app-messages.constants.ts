/**
 * Constants file for predefined app messages
 */

// Maximum characters for WhatsApp messages (4096 minus some buffer)
export const MAX_MESSAGE_LENGTH = 4000;

// Welcome message for new users
export const WELCOME_MESSAGE =
  '👋 *Welcome to PDF to Speech Service!*\n\n' +
  'We convert your PDF documents into high-quality audio files, making it easy to listen to your content on the go.\n\n' +
  'Our service extracts text from your PDFs and converts it to natural-sounding speech.';

// Upload PDF message
export const UPLOAD_PDF_MESSAGE =
  '📄 *Please upload a PDF document* to get started!\n\n' +
  "Simply send a PDF file as an attachment, and we'll convert it to audio for you. " +
  "You'll receive links to listen to each page within moments.\n\n" +
  '💡 *Tips:*\n• Use */history* to access your previously processed PDFs\n• Use */config* to customize your audio settings';

// Unsupported format message
export const UNSUPPORTED_FORMAT_MESSAGE =
  '❗ *Unsupported Format*\n\nI can only process PDF documents at this time. Please upload a PDF file for me to convert to audio.';

// Combined OCR status message - replaces the three separate messages
export const OCR_STATUS_MESSAGE =
  '🔎 *Image-Based PDF Processing*\n\n' +
  "Your PDF appears to be image-based (like a scan or screenshot). We're using advanced OCR technology to extract the text before converting it to audio.\n\n" +
  'This may take a few extra moments, but will provide better results. Please wait while we process your document.';

// OCR failure message
export const OCR_FAILURE_MESSAGE =
  "⚠️ *OCR Processing Issue*\n\nWe encountered a problem using OCR to extract text from your image-based PDF. We'll continue processing with standard methods, but the results may be limited for image-based content.";

// For backward compatibility - these will be deprecated
export const OCR_DETECTION_MESSAGE = OCR_STATUS_MESSAGE;
export const OCR_PROCESSING_MESSAGE = OCR_STATUS_MESSAGE;
export const OCR_COMPLETION_MESSAGE = OCR_STATUS_MESSAGE;
