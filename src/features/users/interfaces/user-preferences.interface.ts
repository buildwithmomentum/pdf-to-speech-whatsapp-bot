/**
 * User preferences interface representing the user_preferences table in Supabase
 */
export interface UserPreferences {
  user_id: string;
  voice_id?: string; // Default: 'alloy'
  language?: string; // Default: 'auto' (auto-detect from PDF content)
  tone_instruction?: string; // Default: 'Speak in a natural, clear tone.'
  created_at?: Date;
  updated_at?: Date;
}
