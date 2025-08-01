-- WhatsApp Bot Application Database Setup Script

-- Enable necessary extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_stat_statements";

-- Create users table if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'users') THEN
    CREATE TABLE public.users (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      phone_number TEXT UNIQUE NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      last_active_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
  END IF;
END
$$;

-- Create pdf_documents table if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'pdf_documents') THEN
    CREATE TABLE public.pdf_documents (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      file_hash TEXT NOT NULL,
      page_count INTEGER NOT NULL,
      processing_status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      
      CONSTRAINT unique_file_per_user UNIQUE (user_id, file_hash)
    );
    
    -- Create index for faster lookups
    CREATE INDEX idx_pdf_documents_user_id ON public.pdf_documents(user_id);
  ELSIF EXISTS (
    SELECT FROM information_schema.columns 
    WHERE table_schema = 'public' AND table_name = 'pdf_documents' AND column_name = 'storage_path'
  ) THEN
    -- If the table exists but has a storage_path column, remove it
    ALTER TABLE public.pdf_documents DROP COLUMN storage_path;
  END IF;
END
$$;

-- Create audio_files table if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'audio_files') THEN
    CREATE TABLE public.audio_files (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      pdf_document_id UUID NOT NULL REFERENCES public.pdf_documents(id) ON DELETE CASCADE,
      page_number INTEGER NOT NULL,
      storage_path TEXT NOT NULL,
      duration_seconds NUMERIC(10, 2),
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      
      CONSTRAINT unique_page_per_document UNIQUE (pdf_document_id, page_number)
    );
    
    -- Create index for faster lookups
    CREATE INDEX idx_audio_files_pdf_document_id ON public.audio_files(pdf_document_id);
  END IF;
END
$$;

-- Create user_preferences table if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'user_preferences') THEN
    CREATE TABLE public.user_preferences (
      user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
      voice_id TEXT NOT NULL DEFAULT 'alloy', -- Default voice for TTS
      language TEXT NOT NULL DEFAULT 'auto', -- Auto-detect language from PDF
      tone_instruction TEXT NOT NULL DEFAULT 'Speak in a natural, clear tone.', -- Default tone instruction for TTS
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
  ELSE
    -- Add tone_instruction column if it doesn't exist
    IF NOT EXISTS (
      SELECT FROM information_schema.columns 
      WHERE table_schema = 'public' AND table_name = 'user_preferences' AND column_name = 'tone_instruction'
    ) THEN
      ALTER TABLE public.user_preferences 
      ADD COLUMN tone_instruction TEXT NOT NULL DEFAULT 'Speak in a natural, clear tone.';
    END IF;
    
    -- Remove reading_speed column if it exists
    IF EXISTS (
      SELECT FROM information_schema.columns 
      WHERE table_schema = 'public' AND table_name = 'user_preferences' AND column_name = 'reading_speed'
    ) THEN
      ALTER TABLE public.user_preferences 
      DROP COLUMN reading_speed;
    END IF;
  END IF;
END
$$;

-- Create storage bucket for audio files and configure proper access policies
DO $$
BEGIN
  -- Create audio storage bucket if it doesn't exist
  IF NOT EXISTS (
    SELECT FROM storage.buckets WHERE name = 'audio'
  ) THEN
    INSERT INTO storage.buckets (id, name, public, avif_autodetection, file_size_limit, allowed_mime_types)
    VALUES ('audio', 'audio', true, false, 52428800, ARRAY['audio/mpeg', 'audio/mp3', 'audio/wav']);
  END IF;
  
  -- Disable Row Level Security for audio bucket
  -- This allows service account to upload files without RLS policies
  ALTER TABLE storage.objects DISABLE ROW LEVEL SECURITY;
  
  -- Create policy to allow authenticated service account to upload files
  -- If you want to use RLS instead of disabling it completely, uncomment and use these policies:
  /*
  CREATE POLICY "Allow all authenticated users to upload audio files"
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (bucket_id = 'audio');
    
  CREATE POLICY "Allow public to read audio files"
    ON storage.objects FOR SELECT
    TO public
    USING (bucket_id = 'audio');
    
  CREATE POLICY "Allow authenticated users to delete their own audio files"
    ON storage.objects FOR DELETE
    TO authenticated
    USING (bucket_id = 'audio');
  */
END
$$;
