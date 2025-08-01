import { Injectable, Logger } from '@nestjs/common';
import {
  OCR_STATUS_MESSAGE,
  OCR_FAILURE_MESSAGE,
} from '../utils/app-messages.constants';

interface OcrStatusTracker {
  lastMessageTime: Date;
  statusSent: boolean;
  failureSent: boolean;
}

/**
 * Service to manage OCR messaging to users
 * Prevents sending too many messages during OCR processing
 */
@Injectable()
export class OcrMessagingService {
  private readonly logger = new Logger(OcrMessagingService.name);
  private userStatusTrackers = new Map<string, OcrStatusTracker>();

  constructor() {
    // Periodically clean up old trackers to prevent memory leaks
    setInterval(() => this.cleanupOldTrackers(), 3600000); // Clean every hour
  }

  /**
   * Handle OCR status messaging with rate limiting
   * Only sends one OCR status message per user/document
   *
   * @param userIdentifier User ID or phone number
   * @param status OCR processing status
   * @param sendMessage Function to send a message to the user
   * @returns Promise resolving to boolean indicating if message was sent
   */
  async handleOcrStatus(
    userIdentifier: string,
    status: string,
    sendMessage: (recipient: string, message: string) => Promise<any>,
  ): Promise<boolean> {
    // Get or create status tracker for this user
    const tracker = this.getOrCreateTracker(userIdentifier);
    const now = new Date();

    // Determine if we should send a message based on status and rate limit
    if (status === 'ocr_failed' && !tracker.failureSent) {
      // Always send failure message if not sent before
      try {
        await sendMessage(userIdentifier, OCR_FAILURE_MESSAGE);
        tracker.failureSent = true;
        tracker.lastMessageTime = now;
        return true;
      } catch (error) {
        this.logger.error(
          `Failed to send OCR failure message: ${error.message}`,
        );
        return false;
      }
    } else if (
      !tracker.statusSent &&
      ['ocr_detected', 'ocr_processing', 'ocr_completed'].includes(status)
    ) {
      // Send only one status message for the entire OCR process
      try {
        await sendMessage(userIdentifier, OCR_STATUS_MESSAGE);
        tracker.statusSent = true;
        tracker.lastMessageTime = now;
        this.logger.log(`Sent OCR status message to ${userIdentifier}`);
        return true;
      } catch (error) {
        this.logger.error(
          `Failed to send OCR status message: ${error.message}`,
        );
        return false;
      }
    }

    // No message was sent
    return false;
  }

  /**
   * Create a callback function for OCR status messaging
   *
   * @param userIdentifier User ID or phone number
   * @param sendMessage Function to send messages to users
   */
  createStatusCallback(
    userIdentifier: string,
    sendMessage: (recipient: string, message: string) => Promise<any>,
  ): (status: string) => Promise<void> {
    return async (status: string) => {
      await this.handleOcrStatus(userIdentifier, status, sendMessage);
    };
  }

  /**
   * Reset status tracking for a user
   * Call this when starting a new document processing
   *
   * @param userIdentifier User ID or phone number
   */
  resetUserTracking(userIdentifier: string): void {
    this.userStatusTrackers.set(userIdentifier, {
      lastMessageTime: new Date(),
      statusSent: false,
      failureSent: false,
    });
  }

  /**
   * Get or create a status tracker for a user
   */
  private getOrCreateTracker(userIdentifier: string): OcrStatusTracker {
    if (!this.userStatusTrackers.has(userIdentifier)) {
      this.resetUserTracking(userIdentifier);
    }
    return this.userStatusTrackers.get(userIdentifier);
  }

  /**
   * Clean up old status trackers to prevent memory leaks
   * Removes trackers older than 2 hours
   */
  private cleanupOldTrackers(): void {
    const now = new Date();
    let cleanupCount = 0;

    this.userStatusTrackers.forEach((tracker, userIdentifier) => {
      const hoursDiff =
        (now.getTime() - tracker.lastMessageTime.getTime()) / (1000 * 60 * 60);

      if (hoursDiff > 2) {
        this.userStatusTrackers.delete(userIdentifier);
        cleanupCount++;
      }
    });

    if (cleanupCount > 0) {
      this.logger.log(`Cleaned up ${cleanupCount} old OCR status trackers`);
    }
  }
}
