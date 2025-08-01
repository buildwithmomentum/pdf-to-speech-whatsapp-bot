import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { UsersService } from './users.service';
import { UserPreferences } from './interfaces/user-preferences.interface';
import {
  AVAILABLE_VOICES,
  TONE_PRESETS,
  AVAILABLE_LANGUAGES,
} from './interfaces/user-preferences.constants';
import { TtsService } from '../tts/tts.service';
import { AudioStorageService } from '../tts/audio-storage.service';
import { SupabaseService } from '../supabase/supabase.service';

/**
 * Service for handling user configuration operations
 */
@Injectable()
export class UserConfigService {
  private readonly logger = new Logger(UserConfigService.name);

  // Track active configuration sessions state
  private activeConfigSessions: Map<string, ConfigSession> = new Map();

  constructor(
    private readonly usersService: UsersService,
    @Inject(forwardRef(() => TtsService))
    private readonly ttsService: TtsService,
    @Inject(forwardRef(() => AudioStorageService))
    private readonly audioStorageService: AudioStorageService,
    private readonly supabaseService: SupabaseService,
  ) {}

  /**
   * Handle the /config command from a user
   */
  async handleConfigCommand(
    phoneNumber: string,
    messageSender: (to: string, message: string) => Promise<any>,
  ): Promise<void> {
    try {
      // Set user mode to 'config'
      await this.usersService.setUserMode(phoneNumber, 'config');
      this.logger.log(`Set user ${phoneNumber} to config mode`);

      // Get current preferences
      const preferences =
        await this.usersService.getUserPreferencesByPhone(phoneNumber);

      if (!preferences) {
        await messageSender(
          phoneNumber,
          `❌ *Configuration Error*\n\nWe couldn't find your preferences. Please try sending a message first.`,
        );
        return;
      }

      // Display current preferences
      await messageSender(
        phoneNumber,
        this.formatCurrentPreferences(preferences),
      );

      // Send options menu
      await messageSender(
        phoneNumber,
        this.formatConfigMenu() +
          `\n\nOr reply with *exit* to exit configuration mode.`,
      );

      // Create a new configuration session
      this.startConfigSession(phoneNumber);
    } catch (error) {
      this.logger.error(
        `Error handling config command: ${error.message}`,
        error.stack,
      );
      await messageSender(
        phoneNumber,
        `❌ *Configuration Error*\n\nWe encountered a problem with your request: ${error.message}`,
      );
    }
  }

  /**
   * Handle a message from a user who is in the middle of configuration
   */
  async handleConfigMessage(
    phoneNumber: string,
    message: string,
    messageSender: (to: string, message: string) => Promise<any>,
  ): Promise<boolean> {
    // Check if user has an active config session
    const session = this.activeConfigSessions.get(phoneNumber);
    if (!session) {
      return false; // No active session
    }

    try {
      const lowerMessage = message.trim().toLowerCase();

      // Check for exit command (previously 'cancel')
      if (lowerMessage === 'exit' || lowerMessage === 'cancel') {
        await messageSender(
          phoneNumber,
          `✅ *Configuration Exited*.\n\nYou've exited the configuration mode. Your settings have been saved.`,
        );

        // Set user mode back to normal
        await this.usersService.setUserMode(phoneNumber, 'normal');
        this.logger.log(`Set user ${phoneNumber} back to normal mode`);

        this.endActiveConfigSession(phoneNumber);
        return true;
      }

      // Handle different states of the configuration flow
      switch (session.state) {
        case 'MENU':
          return await this.handleMenuSelection(
            phoneNumber,
            message,
            messageSender,
          );

        case 'VOICE_SELECTION':
          return await this.handleVoiceSelection(
            phoneNumber,
            message,
            messageSender,
          );

        case 'TONE_SELECTION':
          return await this.handleToneSelection(
            phoneNumber,
            message,
            messageSender,
          );

        case 'LANGUAGE_SELECTION':
          return await this.handleLanguageSelection(
            phoneNumber,
            message,
            messageSender,
          );

        default:
          // Set user mode back to normal
          await this.usersService.setUserMode(phoneNumber, 'normal');
          this.logger.log(
            `Set user ${phoneNumber} back to normal mode due to invalid state`,
          );

          this.endActiveConfigSession(phoneNumber);
          return false;
      }
    } catch (error) {
      this.logger.error(
        `Error in config message handling: ${error.message}`,
        error.stack,
      );
      await messageSender(
        phoneNumber,
        `❌ *Configuration Error*\n\nWe encountered a problem: ${error.message}\n\nConfiguration has been exited.`,
      );

      // Set user mode back to normal
      await this.usersService.setUserMode(phoneNumber, 'normal');
      this.logger.log(
        `Set user ${phoneNumber} back to normal mode due to error`,
      );

      this.endActiveConfigSession(phoneNumber);
      return true;
    }
  }

  /**
   * Handle main menu selection
   */
  private async handleMenuSelection(
    phoneNumber: string,
    message: string,
    messageSender: (to: string, message: string) => Promise<any>,
  ): Promise<boolean> {
    const option = message.trim();

    switch (option) {
      case '1':
        // Change voice
        await messageSender(phoneNumber, this.formatVoiceOptions());
        this.updateSessionState(phoneNumber, 'VOICE_SELECTION');
        return true;

      case '2':
        // Change tone
        await messageSender(phoneNumber, this.formatToneOptions());
        this.updateSessionState(phoneNumber, 'TONE_SELECTION');
        return true;

      case '3':
        // Change language
        await messageSender(phoneNumber, this.formatLanguageOptions());
        this.updateSessionState(phoneNumber, 'LANGUAGE_SELECTION');
        return true;

      case '4':
        // Test current settings
        await this.handleSettingsTest(phoneNumber, messageSender);
        return true;

      case '0':
        // Exit configuration
        await messageSender(
          phoneNumber,
          `✅ *Configuration Exited*.\n\nYou've exited the configuration mode. Your settings have been saved.`,
        );

        // Set user mode back to normal
        await this.usersService.setUserMode(phoneNumber, 'normal');
        this.logger.log(
          `Set user ${phoneNumber} back to normal mode using '0' exit command`,
        );

        this.endActiveConfigSession(phoneNumber);
        return true;

      default:
        await messageSender(
          phoneNumber,
          `❓ *Invalid Option*\n\nPlease reply with 1, 2, 3, 4 to select an option, or 0 to exit.`,
        );
        return true;
    }
  }

  /**
   * Handle voice selection
   */
  private async handleVoiceSelection(
    phoneNumber: string,
    message: string,
    messageSender: (to: string, message: string) => Promise<any>,
  ): Promise<boolean> {
    const option = message.trim().toLowerCase();

    // Check if user wants to go back to main menu
    if (option === '0') {
      await messageSender(phoneNumber, this.formatConfigMenu());
      this.updateSessionState(phoneNumber, 'MENU');
      return true;
    }

    // Check if input is a number or voice name
    let voice: string;
    if (/^\d+$/.test(option)) {
      const index = parseInt(option) - 1;
      if (index >= 0 && index < AVAILABLE_VOICES.length) {
        voice = AVAILABLE_VOICES[index];
      } else {
        await messageSender(
          phoneNumber,
          `❓ *Invalid Option*\n\nPlease select a number between 1 and ${AVAILABLE_VOICES.length}, or 0 to return to the main menu.`,
        );
        return true;
      }
    } else if (AVAILABLE_VOICES.includes(option)) {
      voice = option;
    } else {
      await messageSender(
        phoneNumber,
        `❓ *Invalid Voice*\n\nPlease select from the available options or enter a valid voice name. Reply with 0 to return to the main menu.`,
      );
      return true;
    }

    // Update the voice preference
    await this.usersService.updateUserPreferencesByPhone(phoneNumber, {
      voice_id: voice,
    });

    // Send confirmation
    await messageSender(
      phoneNumber,
      `✅ *Voice Updated*\n\nYour voice has been set to: *${voice}*\n\nYour PDF audio will now be generated using this voice.`,
    );

    // Show main menu again
    await messageSender(phoneNumber, this.formatConfigMenu());

    this.updateSessionState(phoneNumber, 'MENU');
    return true;
  }

  /**
   * Handle tone selection
   */
  private async handleToneSelection(
    phoneNumber: string,
    message: string,
    messageSender: (to: string, message: string) => Promise<any>,
  ): Promise<boolean> {
    const option = message.trim().toLowerCase();

    // Check if user wants to go back to main menu
    if (option === '0') {
      await messageSender(phoneNumber, this.formatConfigMenu());
      this.updateSessionState(phoneNumber, 'MENU');
      return true;
    }

    // Check if input is a number or tone name
    let tone: string;
    const toneNames = Object.keys(TONE_PRESETS);

    if (/^\d+$/.test(option)) {
      const index = parseInt(option) - 1;
      if (index >= 0 && index < toneNames.length) {
        tone = TONE_PRESETS[toneNames[index]];
      } else {
        await messageSender(
          phoneNumber,
          `❓ *Invalid Option*\n\nPlease select a number between 1 and ${toneNames.length}, or 0 to return to the main menu.`,
        );
        return true;
      }
    } else if (toneNames.includes(option)) {
      tone = TONE_PRESETS[option];
    } else {
      // Custom tone instruction
      tone = option;
    }

    // Update the tone preference
    await this.usersService.updateUserPreferencesByPhone(phoneNumber, {
      tone_instruction: tone,
    });

    // Send confirmation
    await messageSender(
      phoneNumber,
      `✅ *Tone Updated*\n\nYour tone instruction has been set to: *${tone}*\n\nYour PDF audio will now be generated using this tone.`,
    );

    // Show main menu again
    await messageSender(phoneNumber, this.formatConfigMenu());

    this.updateSessionState(phoneNumber, 'MENU');
    return true;
  }

  /**
   * Handle language selection
   */
  private async handleLanguageSelection(
    phoneNumber: string,
    message: string,
    messageSender: (to: string, message: string) => Promise<any>,
  ): Promise<boolean> {
    const option = message.trim().toLowerCase();

    // Check if user wants to go back to main menu
    if (option === '0') {
      await messageSender(phoneNumber, this.formatConfigMenu());
      this.updateSessionState(phoneNumber, 'MENU');
      return true;
    }

    // Check if input is a number or language code
    let language: string;
    const languageCodes = Object.keys(AVAILABLE_LANGUAGES);

    if (/^\d+$/.test(option)) {
      const index = parseInt(option) - 1;
      if (index >= 0 && index < languageCodes.length) {
        language = languageCodes[index];
      } else {
        await messageSender(
          phoneNumber,
          `❓ *Invalid Option*\n\nPlease select a number between 1 and ${languageCodes.length}, or 0 to return to the main menu.`,
        );
        return true;
      }
    } else if (languageCodes.includes(option)) {
      language = option;
    } else {
      // Try to match language name to code
      const matchedCode = Object.entries(AVAILABLE_LANGUAGES).find(
        ([_, name]) => name.toLowerCase() === option,
      )?.[0];

      if (matchedCode) {
        language = matchedCode;
      } else {
        await messageSender(
          phoneNumber,
          `❓ *Invalid Language*\n\nPlease select from the available options or enter a valid language code. Reply with 0 to return to the main menu.`,
        );
        return true;
      }
    }

    // Update the language preference
    await this.usersService.updateUserPreferencesByPhone(phoneNumber, {
      language,
    });

    // Send confirmation
    await messageSender(
      phoneNumber,
      `✅ *Language Updated*\n\nYour language has been set to: *${AVAILABLE_LANGUAGES[language]}*\n\nYour PDF summaries will now be translated to this language.`,
    );

    // Show main menu again
    await messageSender(phoneNumber, this.formatConfigMenu());

    this.updateSessionState(phoneNumber, 'MENU');
    return true;
  }

  /**
   * Format current preferences message
   */
  private formatCurrentPreferences(preferences: UserPreferences): string {
    const voiceId = preferences.voice_id || 'alloy';
    const language = preferences.language || 'auto';
    const languageName =
      AVAILABLE_LANGUAGES[language] || 'Auto-detect from PDF';
    const tone =
      preferences.tone_instruction || 'Speak in a natural, clear tone.';

    return (
      `⚙️ *Current Configuration*\n\n` +
      `🎙️ *Voice:* ${voiceId}\n` +
      `📢 *Tone:* ${tone}\n` +
      `🌎 *Language:* ${languageName} (${language})\n\n` +
      `These settings affect how your PDFs are processed and converted to audio.`
    );
  }

  /**
   * Format voice options message
   */
  private formatVoiceOptions(): string {
    let message = `🎙️ *Select Voice*\n\nChoose from the following voices:\n\n`;

    AVAILABLE_VOICES.forEach((voice, index) => {
      message += `${index + 1}. ${voice}\n`;
    });

    message += `\n0. Return to main menu\n`;
    message += `\nReply with the number or name of your preferred voice.`;
    return message;
  }

  /**
   * Format tone options message
   */
  private formatToneOptions(): string {
    let message = `📢 *Select Tone*\n\nChoose from the following tone presets:\n\n`;

    Object.entries(TONE_PRESETS).forEach(([name, instruction], index) => {
      message += `${index + 1}. ${name}: ${instruction}\n`;
    });

    message += `\n0. Return to main menu\n`;
    message += `\nReply with the number, name, or your own custom tone instruction.`;
    return message;
  }

  /**
   * Format language options message
   */
  private formatLanguageOptions(): string {
    let message = `🌎 *Select Language*\n\nChoose from the following languages:\n\n`;

    Object.entries(AVAILABLE_LANGUAGES).forEach(([code, name], index) => {
      message += `${index + 1}. ${name} (${code})\n`;
    });

    message += `\n0. Return to main menu\n`;
    message += `\nReply with the number, language code, or language name.`;
    return message;
  }

  /**
   * Format configuration menu
   */
  private formatConfigMenu(): string {
    return (
      `✏️ *Edit Configuration*\n\nTo change your preferences, reply with one of these options:\n\n` +
      `1️⃣ - Change Voice\n` +
      `2️⃣ - Change Tone\n` +
      `3️⃣ - Change Language\n` +
      `4️⃣ - Test Settings\n` +
      `0️⃣ - Exit Configuration Mode`
    );
  }

  /**
   * Start a new configuration session
   */
  private startConfigSession(phoneNumber: string): void {
    this.activeConfigSessions.set(phoneNumber, {
      phoneNumber,
      state: 'MENU',
      startTime: Date.now(),
    });

    // Set an expiration timeout (10 minutes)
    setTimeout(
      () => {
        if (this.activeConfigSessions.has(phoneNumber)) {
          this.endActiveConfigSession(phoneNumber);
        }
      },
      10 * 60 * 1000,
    );
  }

  /**
   * Update session state
   */
  private updateSessionState(
    phoneNumber: string,
    state: ConfigSessionState,
  ): void {
    const session = this.activeConfigSessions.get(phoneNumber);
    if (session) {
      session.state = state;
      this.activeConfigSessions.set(phoneNumber, session);
    }
  }

  /**
   * End an active configuration session (public method for external use)
   * @param phoneNumber User's phone number
   */
  async endActiveConfigSession(phoneNumber: string): Promise<void> {
    // Clear the in-memory session
    this.activeConfigSessions.delete(phoneNumber);

    // Set user mode back to normal
    await this.usersService.setUserMode(phoneNumber, 'normal');
    this.logger.log(`Set user ${phoneNumber} back to normal mode`);
  }

  /**
   * Check if a user has an active configuration session
   */
  async hasActiveConfigSession(phoneNumber: string): Promise<boolean> {
    // Check user mode in the database only
    return await this.usersService.isUserInMode(phoneNumber, 'config');
  }

  /**
   * Handle testing current voice and tone settings
   */
  private async handleSettingsTest(
    phoneNumber: string,
    messageSender: (to: string, message: string) => Promise<any>,
  ): Promise<void> {
    try {
      // Get current user preferences
      const preferences =
        await this.usersService.getUserPreferencesByPhone(phoneNumber);

      if (!preferences) {
        await messageSender(
          phoneNumber,
          `❌ *Test Error*\n\nWe couldn't find your preferences. Please try again later.`,
        );
        return;
      }

      // Send message that we're generating a sample
      await messageSender(
        phoneNumber,
        `🔊 *Generating Sample Audio*\n\nWe're creating a short audio sample with your current settings:\n\n` +
          `• Voice: ${preferences.voice_id || 'alloy'}\n` +
          `• Tone: ${preferences.tone_instruction || 'Natural'}\n` +
          `• Language: ${preferences.language || 'auto'}\n\n` +
          `This will only take a moment...`,
      );

      // Get the user's ID for the TTS service
      const users = await this.supabaseService.get('users', {
        filters: { phone_number: phoneNumber },
      });

      if (!users || users.length === 0) {
        await messageSender(
          phoneNumber,
          `❌ *Test Error*\n\nWe couldn't find your user account. Please try again later.`,
        );
        return;
      }

      const userId = users[0].id;

      // Generate a sample audio using the TTS service
      const ttsResponse = await this.ttsService.generateSampleAudio(userId);

      if (!ttsResponse.success || !ttsResponse.audioFilePath) {
        await messageSender(
          phoneNumber,
          `❌ *Audio Generation Error*\n\nWe encountered a problem creating your sample audio. Please try again later.`,
        );
        return;
      }

      // Upload the audio file to storage and mark it as a sample for auto-deletion
      const audioUploadResult = await this.audioStorageService.uploadAudioFile(
        ttsResponse.audioFilePath,
        true, // Mark as sample for auto-deletion
        60000, // Auto-delete after 1 minute (60,000 ms)
      );

      if (!audioUploadResult) {
        await messageSender(
          phoneNumber,
          `❌ *Storage Error*\n\nWe generated your audio sample but couldn't upload it to our servers. Please try again later.`,
        );
        // Clean up the local file
        this.audioStorageService.deleteLocalFile(ttsResponse.audioFilePath);
        return;
      }

      // Send the audio link to the user
      await messageSender(
        phoneNumber,
        `✅ *Sample Audio Ready*\n\n` +
          `Here's a sample of how your PDFs will sound with your current settings.\n\n` +
          `⏱️ *Duration:* ${ttsResponse.durationInSeconds} seconds\n\n` +
          `🔗 *Listen now:* ${audioUploadResult.publicUrl}\n\n` +
          `Note: This sample will be available for 60 seconds only.\n\n` +
          `If you're happy with these settings, you can exit configuration mode by typing *exit*. Otherwise, you can continue adjusting your settings.`,
      );

      // Clean up the local file after sending
      this.audioStorageService.deleteLocalFile(ttsResponse.audioFilePath);

      // Back to main menu
      await this.delay(1000);
      await messageSender(
        phoneNumber,
        this.formatConfigMenu() +
          `\n\nOr reply with *exit* to exit configuration mode.`,
      );
    } catch (error) {
      this.logger.error(
        `Error testing settings: ${error.message}`,
        error.stack,
      );
      await messageSender(
        phoneNumber,
        `❌ *Test Error*\n\nWe encountered a problem generating your sample: ${error.message}`,
      );
    }
  }

  /**
   * Create a delay using a promise
   */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

/**
 * Configuration session state
 */
type ConfigSessionState =
  | 'MENU'
  | 'VOICE_SELECTION'
  | 'TONE_SELECTION'
  | 'LANGUAGE_SELECTION';

/**
 * Configuration session
 */
interface ConfigSession {
  phoneNumber: string;
  state: ConfigSessionState;
  startTime: number;
}
