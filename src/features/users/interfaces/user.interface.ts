/**
 * User interface representing the users table in Supabase
 */
export interface User {
  id?: string;
  phone_number: string;
  created_at?: Date;
  last_active_at?: Date;
  mode?: string; // Tracks user mode: 'normal', 'config', or 'history'
}
