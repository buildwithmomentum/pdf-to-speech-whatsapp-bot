import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Logger,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { SendMessageDto } from './dto/whatsapp-message.dto';
import { DownloadMediaDto } from './dto/download-media.dto';
import { WhatsappWebhookPayload } from './interfaces/whatsapp.interface';
import {
  MediaDownloadResult,
  WhatsAppMessage,
  WhatsAppConfig,
} from './interfaces/whatsapp.types';
import { WhatsappService } from './whatsapp.service';
import * as fs from 'fs';

/**
 * Controller for handling WhatsApp webhook events and API interactions
 */
@ApiTags('whatsapp')
@Controller('api/whatsapp')
export class WhatsappController {
  private readonly logger = new Logger(WhatsappController.name);

  constructor(
    private readonly whatsappService: WhatsappService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Verifies the webhook URL for WhatsApp API integration
   * This endpoint is called by Meta/WhatsApp when setting up the webhook
   */
  @Get('webhook')
  @ApiOperation({ summary: 'Verify webhook for WhatsApp API' })
  @ApiResponse({ status: 200, description: 'Webhook verified successfully' })
  @ApiResponse({ status: 403, description: 'Verification failed' })
  verifyWebhook(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
    @Res() res: Response,
  ) {
    const verifyToken = this.configService.get<string>('WHATSAPP_VERIFY_TOKEN');

    if (mode === 'subscribe' && token === verifyToken) {
      this.logger.log('Webhook verified successfully');
      return res.status(HttpStatus.OK).send(challenge);
    }

    this.logger.error('Webhook verification failed');
    return res.status(HttpStatus.FORBIDDEN).send();
  }

  /**
   * Receives webhook events from WhatsApp API
   * Handles incoming messages, media, and status updates
   */
  @Post('webhook')
  @ApiOperation({ summary: 'Receive messages from WhatsApp' })
  @ApiResponse({ status: 200, description: 'Message processed successfully' })
  async receiveMessage(
    @Body() payload: WhatsappWebhookPayload,
    @Res() res: Response,
  ) {
    try {
      // Immediately send 200 OK to avoid timeouts
      res.status(HttpStatus.OK).send('EVENT_RECEIVED');

      // Validate and process the webhook payload
      if (!this.isValidWhatsAppPayload(payload)) {
        this.logger.warn('Invalid WhatsApp payload received');
        return;
      }

      // Process each entry in the payload
      await this.processWebhookEntries(payload);
    } catch (error) {
      this.logger.error(`Error processing webhook: ${error.message}`);
      // We've already sent a response, so this is just for logging
    }
  }

  /**
   * Process each entry in the webhook payload
   */
  private async processWebhookEntries(
    payload: WhatsappWebhookPayload,
  ): Promise<void> {
    for (const entry of payload.entry) {
      if (!entry.changes?.length) continue;

      for (const change of entry.changes) {
        if (change.field !== 'messages') continue;

        const value = change.value;
        if (!value.messages?.length) continue;

        // Process each message in the changes
        for (const message of value.messages) {
          await this.handleMessage(message);
        }
      }
    }
  }

  /**
   * Handle a specific message based on its type
   */
  private async handleMessage(message: WhatsAppMessage): Promise<void> {
    const from = message.from;
    this.logger.log(`Received ${message.type} message from ${from}`);

    switch (message.type) {
      case 'text':
        await this.handleTextMessage(from, message);
        break;

      case 'document':
        await this.handleDocumentMessage(from, message);
        break;

      default:
        this.logger.log(
          `Received unsupported ${message.type} message from ${from}`,
        );
        // Send a response for unsupported message types
        await this.whatsappService.sendMessage(
          from,
          this.whatsappService.getUnsupportedFormatMessage(),
        );
    }
  }

  /**
   * Handle text messages from WhatsApp
   */
  private async handleTextMessage(
    from: string,
    message: WhatsAppMessage,
  ): Promise<void> {
    if (!message.text?.body) return;

    await this.whatsappService.processIncomingMessage(from, message.text.body);
  }

  /**
   * Handle document messages from WhatsApp
   * Currently only processes PDF documents
   */
  private async handleDocumentMessage(
    from: string,
    message: WhatsAppMessage,
  ): Promise<void> {
    if (!message.document || message.document.mime_type !== 'application/pdf') {
      await this.whatsappService.sendMessage(
        from,
        this.whatsappService.getUnsupportedFormatMessage(),
      );
      return;
    }

    const filename =
      message.document.filename || `pdf_${message.document.id}.pdf`;

    try {
      await this.whatsappService.sendMessage(
        from,
        `📚 *Your PDF is being processed*\n\nWe've received "${filename}" and started converting it to audio.\n\nYou'll receive audio links for each page shortly. Please wait while we work our magic! ✨`,
      );

      const filePath = await this.whatsappService.downloadMedia(
        message.document.id,
        filename,
        from,
      );

      this.logger.log(`PDF downloaded and processed: ${filePath}`);
    } catch (error) {
      this.logger.error(`Failed to process PDF: ${error.message}`);
      await this.whatsappService.sendMessage(
        from,
        `❌ *Processing Error*\n\nWe encountered an issue with your PDF document: ${error.message}\n\nPlease try these troubleshooting steps:\n• Check if the PDF is password-protected\n• Ensure the file isn't corrupted\n• Try sending a different PDF\n\nNeed help? Let us know!`,
      );
    }
  }

  /**
   * API endpoint to send a WhatsApp message programmatically
   */
  @Post('send')
  @ApiOperation({ summary: 'Send a message to a WhatsApp number' })
  @ApiResponse({ status: 200, description: 'Message sent successfully' })
  async sendMessage(@Body() sendMessageDto: SendMessageDto) {
    return this.whatsappService.sendMessage(
      sendMessageDto.phoneNumber,
      sendMessageDto.message,
    );
  }

  /**
   * API endpoint to download media from WhatsApp by ID
   */
  @Post('media/download')
  @ApiOperation({ summary: 'Download media from WhatsApp by ID' })
  @ApiResponse({ status: 200, description: 'Media downloaded successfully' })
  @ApiResponse({ status: 400, description: 'Invalid request' })
  @ApiResponse({ status: 500, description: 'Failed to download media' })
  async downloadMedia(
    @Body() downloadDto: DownloadMediaDto,
  ): Promise<MediaDownloadResult> {
    try {
      // Download the media - pass recipient number if provided
      const filePath = await this.whatsappService.downloadMedia(
        downloadDto.mediaId,
        downloadDto.filename || `media_${downloadDto.mediaId}`,
        downloadDto.sendTo, // Optional: send parsed content to this number
      );

      // Get file size
      const fileSize = fs.statSync(filePath).size;

      return {
        success: true,
        filePath,
        fileSize,
      };
    } catch (error) {
      this.logger.error(`Failed to download media: ${error.message}`);
      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * Validates the WhatsApp webhook payload structure
   */
  private isValidWhatsAppPayload(payload: WhatsappWebhookPayload): boolean {
    if (!payload?.object) {
      return false;
    }

    if (payload.object !== 'whatsapp_business_account') {
      return false;
    }

    if (!payload.entry?.length) {
      return false;
    }

    return true;
  }
}
