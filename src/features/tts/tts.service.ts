import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../users/users.service';
import { AudioStorageService } from './audio-storage.service';
import OpenAI from 'openai';
import * as fs from 'fs';
import * as util from 'util';
import * as path from 'path';
import * as crypto from 'crypto';
import * as os from 'os';
import axios from 'axios';
import {
  TtsConfig,
  TtsModel,
  TtsOptions,
  TtsOutputFormat,
  TtsResponse,
  TtsVoice,
} from './interfaces/tts.interface';

const writeFileAsync = util.promisify(fs.writeFile);

/**
 * Response from TTS conversion
 */
export interface TtsConversionResult {
  success: boolean;
  audioFilePath?: string;
  durationInSeconds?: number;
  error?: {
    message: string;
    code?: string;
  };
}

/**
 * Service for text-to-speech conversion using OpenAI's API
 */
@Injectable()
export class TtsService {
  private readonly logger = new Logger(TtsService.name);
  private readonly openai: OpenAI;
  private readonly openaiApiKey: string;
  private readonly config: TtsConfig;

  constructor(
    private readonly configService: ConfigService,
    private readonly audioStorageService: AudioStorageService,
    @Inject(forwardRef(() => UsersService))
    private readonly usersService: UsersService,
  ) {
    this.openaiApiKey = this.configService.get<string>('OPENAI_API_KEY');

    if (!this.openaiApiKey) {
      throw new Error('OPENAI_API_KEY is not set in environment variables');
    }

    this.openai = new OpenAI({
      apiKey: this.openaiApiKey,
    });

    // Initialize configuration
    this.config = {
      apiKey: process.env.OPENAI_API_KEY,
      defaultVoice: TtsVoice.NOVA,
      defaultModel: TtsModel.GPT_4O_MINI_TTS,
      defaultFormat: TtsOutputFormat.MP3,
      defaultSpeed: 1.0,
    };

    this.logger.log(`TTS service initialized`);

    if (!this.config.apiKey) {
      this.logger.warn(
        'No OpenAI API key found. Please set OPENAI_API_KEY environment variable.',
      );
    }
  }

  /**
   * Convert text to speech using OpenAI's API
   *
   * @param text - Text to convert to speech
   * @param options - TTS options (optional)
   * @returns TTS response with audio file path
   */
  async textToSpeech(text: string, options?: TtsOptions): Promise<TtsResponse> {
    // If no API key, return error
    if (!this.openaiApiKey) {
      return {
        success: false,
        error: {
          code: 'NO_API_KEY',
          message:
            'OpenAI API key not found. Please set OPENAI_API_KEY environment variable.',
        },
      };
    }

    try {
      // Apply default options if not provided
      const model = options?.model || this.config.defaultModel;
      const voice = options?.voice || this.config.defaultVoice;
      const outputFormat = options?.outputFormat || this.config.defaultFormat;
      const speed = options?.speed || this.config.defaultSpeed;

      // Generate a temporary file path
      const outputPath = this.audioStorageService.createTempPath('tts');

      // Use the OpenAI client to generate speech
      const mp3 = await this.openai.audio.speech.create({
        model,
        voice: voice as any,
        input: text,
        response_format: outputFormat as any,
        speed,
      });

      // Get the audio data
      const buffer = Buffer.from(await mp3.arrayBuffer());

      // Write to file
      await writeFileAsync(outputPath, buffer);

      this.logger.log(`Generated audio file: ${path.basename(outputPath)}`);

      // Calculate rough duration (very approximate based on words and speed)
      const wordCount = text.split(/\s+/).length;
      const durationInSeconds = Math.round(((wordCount / 150) * 60) / speed);

      return {
        success: true,
        audioFilePath: outputPath,
        durationInSeconds,
      };
    } catch (error) {
      this.logger.error(
        `Error converting text to speech: ${error.message}`,
        error.stack,
      );

      return {
        success: false,
        error: {
          code: error.response?.status?.toString() || 'UNKNOWN_ERROR',
          message: error.message,
        },
      };
    }
  }

  /**
   * Convert PDF page content to speech
   * Uses OpenAI's TTS API to generate audio
   *
   * @param content Text content to convert
   * @param pageNumber Page number (for naming)
   * @param documentId Document ID or hash
   * @param userId Optional user ID to use their preferences
   * @returns Information about the generated audio
   */
  async convertPdfPageToSpeech(
    content: string,
    pageNumber: number,
    documentId: string,
    userId?: string,
  ): Promise<TtsConversionResult> {
    try {
      // Get default or specified user preferences
      let voice = 'alloy';
      let toneInstruction = 'Speak in a natural, clear tone.';
      let language = 'auto';

      if (userId) {
        const preferences = await this.usersService.getUserPreferences(userId);
        if (preferences) {
          voice = preferences.voice_id || voice;
          toneInstruction = preferences.tone_instruction || toneInstruction;
          language = preferences.language || language;
        }
      }

      // Create a temporary file path
      const outputPath = this.audioStorageService.createTempPath(
        `${documentId}_page${pageNumber}`,
      );

      // If language is auto, the instructions will handle the language detection
      // If a specific language is set, we can include it in instructions
      const languageInstructions =
        language === 'auto'
          ? `Detect the language in the content and speak in that language. ${toneInstruction}`
          : `Speak in ${language}. ${toneInstruction}`;

      // Generate speech with OpenAI
      const mp3 = await this.openai.audio.speech.create({
        model: TtsModel.GPT_4O_MINI_TTS,
        voice: voice as any,
        input: content,
        instructions: languageInstructions,
      });

      // Get the audio data
      const buffer = Buffer.from(await mp3.arrayBuffer());

      // Write to temp file
      await writeFileAsync(outputPath, buffer);

      // Estimate duration (assuming ~150 words per minute for TTS)
      // This is a rough estimate since we don't have direct access to duration metadata
      const wordCount = content.split(/\s+/).length;
      const estimatedDurationInSeconds = Math.max(
        3,
        Math.round((wordCount / 150) * 60),
      );

      this.logger.log(
        `Generated audio for page ${pageNumber}, estimated duration: ${estimatedDurationInSeconds}s`,
      );

      return {
        success: true,
        audioFilePath: outputPath,
        durationInSeconds: estimatedDurationInSeconds,
      };
    } catch (error) {
      this.logger.error(`TTS conversion error: ${error.message}`, error.stack);
      return {
        success: false,
        error: {
          message: error.message,
          code: error.code,
        },
      };
    }
  }

  /**
   * Generate a sample audio with the user's current settings
   * Used for testing configuration options
   *
   * @param userId User ID to get preferences from
   * @returns Information about the generated sample audio
   */
  async generateSampleAudio(userId: string): Promise<TtsConversionResult> {
    try {
      // Get user preferences
      let voice = 'alloy';
      let toneInstruction = 'Speak in a natural, clear tone.';
      let language = 'auto';

      const preferences = await this.usersService.getUserPreferences(userId);
      if (preferences) {
        voice = preferences.voice_id || voice;
        toneInstruction = preferences.tone_instruction || toneInstruction;
        language = preferences.language || language;
      }

      // Create a temporary file path with a unique identifier
      const timestamp = Date.now();
      const outputPath = this.audioStorageService.createTempPath(
        `sample_${timestamp}`,
      );

      // Sample text to demonstrate voice, tone and language
      let sampleText =
        'This is a sample of your selected voice and tone settings. ';

      // Add language-specific content if not auto-detect
      if (language !== 'auto') {
        switch (language) {
          case 'es':
            sampleText +=
              'Este es un ejemplo de las configuraciones de voz y tono que has seleccionado.';
            break;
          case 'fr':
            sampleText +=
              'Ceci est un exemple de vos paramètres de voix et de ton sélectionnés.';
            break;
          case 'de':
            sampleText +=
              'Dies ist ein Beispiel für Ihre ausgewählten Stimm- und Toneinstellungen.';
            break;
          case 'zh':
            sampleText += '这是您选择的语音和语调设置的示例。';
            break;
          case 'ja':
            sampleText +=
              'これはあなたが選択した声とトーンの設定のサンプルです。';
            break;
          case 'ar':
            sampleText += 'هذا نموذج لإعدادات الصوت والنغمة المحددة.';
            break;
          case 'hi':
            sampleText += 'यह आपके चयनित आवाज़ और टोन सेटिंग्स का एक नमूना है।';
            break;
          case 'ur':
            sampleText +=
              'یہ آپ کی منتخب کردہ آواز اور ٹون کی ترتیبات کا ایک نمونہ ہے۔';
            break;
          default:
            // For English or other languages, just use the English sample
            break;
        }
      } else {
        // For auto-detect, add a multi-language sample
        sampleText += 'Here are a few samples in different languages. ';
        sampleText +=
          "Hola, esto es un ejemplo en español. Bonjour, c'est un exemple en français. ";
      }

      // Prepare language instructions based on the setting
      const languageInstructions =
        language === 'auto'
          ? `Detect the language in the content and speak in that language. ${toneInstruction}`
          : `Speak in ${language}. ${toneInstruction}`;

      // Generate speech with OpenAI
      const mp3 = await this.openai.audio.speech.create({
        model: TtsModel.GPT_4O_MINI_TTS,
        voice: voice as any,
        input: sampleText,
        instructions: languageInstructions,
      });

      // Get the audio data
      const buffer = Buffer.from(await mp3.arrayBuffer());

      // Write to temp file
      await writeFileAsync(outputPath, buffer);

      // Estimate duration (assuming ~150 words per minute for TTS)
      const wordCount = sampleText.split(/\s+/).length;
      const estimatedDurationInSeconds = Math.max(
        3,
        Math.round((wordCount / 150) * 60),
      );

      this.logger.log(
        `Generated sample audio for user ${userId}, duration: ~${estimatedDurationInSeconds}s`,
      );

      return {
        success: true,
        audioFilePath: outputPath,
        durationInSeconds: estimatedDurationInSeconds,
      };
    } catch (error) {
      this.logger.error(
        `Sample audio generation error: ${error.message}`,
        error.stack,
      );
      return {
        success: false,
        error: {
          message: error.message,
          code: error.code,
        },
      };
    }
  }
}
