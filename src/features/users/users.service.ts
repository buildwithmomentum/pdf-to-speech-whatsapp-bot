import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { User } from './interfaces/user.interface';
import { UserPreferences } from './interfaces/user-preferences.interface';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  /**
   * Find user by phone number or create if not exists
   * @param phoneNumber User's phone number
   * @returns User data
   */
  async findOrCreateUser(phoneNumber: string): Promise<User> {
    try {
      // Try to find existing user
      const existingUsers = await this.supabaseService.get('users', {
        filters: { phone_number: phoneNumber },
      });

      // If user exists, return it
      if (existingUsers && existingUsers.length > 0) {
        this.logger.log(`User found with phone number: ${phoneNumber}`);

        // Update last_active_at timestamp
        await this.supabaseService.update(
          'users',
          { last_active_at: new Date() },
          { phone_number: phoneNumber },
        );

        return existingUsers[0];
      }

      // User not found, create new user
      this.logger.log(`Creating new user with phone number: ${phoneNumber}`);
      const newUser = {
        phone_number: phoneNumber,
        created_at: new Date(),
        last_active_at: new Date(),
      };

      const result = await this.supabaseService.insert('users', newUser);

      if (result && result.length > 0) {
        // Create default user preferences
        await this.createDefaultUserPreferences(result[0].id);
        return result[0];
      }

      throw new Error('Failed to create user');
    } catch (error) {
      this.logger.error(
        `Error in findOrCreateUser: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Create default user preferences
   * @param userId User ID
   */
  private async createDefaultUserPreferences(userId: string): Promise<void> {
    try {
      const defaultPreferences: UserPreferences = {
        user_id: userId,
        voice_id: 'alloy', // Default voice
        language: 'auto', // Auto-detect language from PDF
        tone_instruction: 'Speak in a natural, clear tone.', // Default tone
        updated_at: new Date(),
      };

      await this.supabaseService.insert('user_preferences', defaultPreferences);
      this.logger.log(`Created default preferences for user: ${userId}`);
    } catch (error) {
      this.logger.error(
        `Error creating default preferences: ${error.message}`,
        error.stack,
      );
    }
  }

  /**
   * Get user preferences
   * @param userId User ID
   * @returns User preferences
   */
  async getUserPreferences(userId: string): Promise<UserPreferences | null> {
    try {
      const preferences = await this.supabaseService.get('user_preferences', {
        filters: { user_id: userId },
      });

      return preferences && preferences.length > 0 ? preferences[0] : null;
    } catch (error) {
      this.logger.error(
        `Error getting user preferences: ${error.message}`,
        error.stack,
      );
      return null;
    }
  }

  /**
   * Get user preferences by phone number
   * @param phoneNumber User's phone number
   * @returns User preferences
   */
  async getUserPreferencesByPhone(
    phoneNumber: string,
  ): Promise<UserPreferences | null> {
    try {
      // Find the user by phone number
      const users = await this.supabaseService.get('users', {
        filters: { phone_number: phoneNumber },
      });

      if (!users || users.length === 0) {
        return null;
      }

      // Get preferences for the found user
      return this.getUserPreferences(users[0].id);
    } catch (error) {
      this.logger.error(
        `Error getting preferences by phone: ${error.message}`,
        error.stack,
      );
      return null;
    }
  }

  /**
   * Update user preferences
   * @param userId User ID
   * @param preferences Preferences to update
   * @returns Updated preferences
   */
  async updateUserPreferences(
    userId: string,
    preferences: Partial<UserPreferences>,
  ): Promise<UserPreferences | null> {
    try {
      // Make sure we don't try to update the user_id
      const { user_id, ...updateData } = preferences;

      // Add updated timestamp
      updateData.updated_at = new Date();

      // Update preferences
      const result = await this.supabaseService.update(
        'user_preferences',
        updateData,
        { user_id: userId },
      );

      this.logger.log(`Updated preferences for user: ${userId}`);
      return result && result.length > 0 ? result[0] : null;
    } catch (error) {
      this.logger.error(
        `Error updating preferences: ${error.message}`,
        error.stack,
      );
      return null;
    }
  }

  /**
   * Update user preferences by phone number
   * @param phoneNumber User's phone number
   * @param preferences Preferences to update
   * @returns Updated preferences
   */
  async updateUserPreferencesByPhone(
    phoneNumber: string,
    preferences: Partial<UserPreferences>,
  ): Promise<UserPreferences | null> {
    try {
      // Find the user
      const users = await this.supabaseService.get('users', {
        filters: { phone_number: phoneNumber },
      });

      if (!users || users.length === 0) {
        this.logger.error(`User not found with phone number: ${phoneNumber}`);
        return null;
      }

      // Update preferences for the found user
      return this.updateUserPreferences(users[0].id, preferences);
    } catch (error) {
      this.logger.error(
        `Error updating preferences by phone: ${error.message}`,
        error.stack,
      );
      return null;
    }
  }

  /**
   * Get user mode
   * @param phoneNumber User's phone number
   * @returns Current user mode ('normal', 'config', or 'history')
   */
  async getUserMode(phoneNumber: string): Promise<string> {
    try {
      const users = await this.supabaseService.get('users', {
        filters: { phone_number: phoneNumber },
      });

      if (!users || users.length === 0) {
        this.logger.error(`User not found with phone number: ${phoneNumber}`);
        return 'normal'; // Default to normal mode
      }

      return users[0].mode || 'normal';
    } catch (error) {
      this.logger.error(
        `Error getting user mode: ${error.message}`,
        error.stack,
      );
      return 'normal'; // Default to normal mode on error
    }
  }

  /**
   * Set user mode
   * @param phoneNumber User's phone number
   * @param mode Mode to set ('normal', 'config', or 'history')
   * @returns Success status
   */
  async setUserMode(phoneNumber: string, mode: string): Promise<boolean> {
    try {
      // Validate mode
      if (!['normal', 'config', 'history'].includes(mode)) {
        this.logger.error(`Invalid mode: ${mode}`);
        return false;
      }

      const result = await this.supabaseService.update(
        'users',
        { mode, last_active_at: new Date() },
        { phone_number: phoneNumber },
      );

      if (result && result.length > 0) {
        this.logger.log(`Updated mode for user ${phoneNumber} to ${mode}`);
        return true;
      }

      return false;
    } catch (error) {
      this.logger.error(
        `Error setting user mode: ${error.message}`,
        error.stack,
      );
      return false;
    }
  }

  /**
   * Check if user is in a specific mode
   * @param phoneNumber User's phone number
   * @param mode Mode to check ('normal', 'config', or 'history')
   * @returns True if user is in specified mode
   */
  async isUserInMode(phoneNumber: string, mode: string): Promise<boolean> {
    const currentMode = await this.getUserMode(phoneNumber);
    return currentMode === mode;
  }
}
