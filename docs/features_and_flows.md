# WhatsApp PDF-to-Speech Bot: Features and Flows

This document describes the main features and user interaction flows of our WhatsApp PDF-to-Speech bot application.

## Overview

The WhatsApp PDF-to-Speech Bot converts PDF documents into high-quality audio files, enabling users to listen to their documents on the go. The application integrates with WhatsApp Business API, providing a convenient interface accessible from any WhatsApp account.

## Core Features

### 1. PDF Processing

- **PDF Upload**: Users can upload PDF documents directly through WhatsApp
- **Text Extraction**: The system extracts text content from PDFs
- **OCR Processing**: Automatic detection and processing of image-based PDFs using OCR technology
- **Document Storage**: PDF metadata is stored for future reference
- **Content Processing**: Text is processed to ensure high-quality speech output
- **Duplicate Detection**: System recognizes previously processed PDFs using hash identification

### 2. Text-to-Speech Conversion

- **High-Quality Audio Generation**: PDF text is converted to natural-sounding speech using OpenAI's TTS API
- **Customizable Voices**: Multiple voice options available
- **Page-by-Page Processing**: Each page processed individually for manageable audio files
- **Page Indicators**: Audio files include page number announcements for better navigation
- **Audio Storage**: Generated audio files stored in Supabase cloud storage
- **Audio Sharing**: Public links provided for easy access to audio files

### 3. User Configuration

- **Voice Selection**: Users can choose from multiple voice options (alloy, ash, ballad, coral, echo, fable, nova, onyx, sage, shimmer)
- **Language Settings**: Support for multiple languages with automatic language detection:
  - English (default)
  - Hindi
  - Urdu
  - Spanish
  - French
  - German
  - Chinese
  - Japanese
  - Arabic
- **Tone Customization**: Various tone presets available:
  - Natural: Clear, neutral tone
  - Cheerful: Positive, upbeat tone
  - Serious: Authoritative tone
  - Calm: Soothing tone
  - Excited: Energetic tone
  - Professional: Formal tone
  - Whisper: Soft, hushed tone
  - Storyteller: Dramatic, varied-pitch tone
  - Poetic: Rhythmic, melodic tone
  - Dramatic: Intense, emotional tone
- **Audio Sample Testing**: Test current settings with sample audio that demonstrates language capabilities

### 4. Document Management

- **History Viewing**: View previously processed documents
- **Audio Retrieval**: Get links to previously generated audio files
- **Duplicate Detection**: Automatic recognition of previously processed documents
- **Document Deletion**: Delete individual documents or all documents
- **Storage Management**: Automatic cleanup of temporary files

## User Interaction Flows

### New User Onboarding Flow

1. User sends initial message to bot
2. Bot responds with welcome message explaining the service
3. Bot prompts user to upload a PDF document
4. User uploads PDF document
5. Processing begins automatically

### PDF Processing Flow

1. User uploads PDF document
2. System checks if PDF was previously processed
   - If duplicate found: System retrieves existing audio files
   - If new document: System initiates processing
3. System extracts text from PDF
   - For text-based PDFs: Direct extraction
   - For image-based PDFs: OCR processing with status notifications
4. System processes text content using LLM for optimal speech output
5. System converts text to speech with page indicators
6. System notifies user for each processed page
7. System delivers audio links page by page
8. System confirms when all pages are processed

### OCR Processing Flow

1. System detects that PDF contains image-based content
2. System notifies user about OCR processing
3. OCR technology extracts text from images
4. System continues with standard processing flow
5. If OCR fails, system attempts extraction with standard methods

### Configuration Flow

1. User sends `/config` command
2. System displays current configuration
3. System presents configuration options
4. User selects option to modify (voice, tone, language, or test)
5. System presents available choices for selected option
6. User selects preferred setting
7. System confirms change and returns to configuration menu
8. User can exit configuration mode at any time
9. User can test settings with sample audio that demonstrates current voice, tone, and language settings

### History Management Flow

1. User sends `/history` command
2. System retrieves user's document history
3. System displays list of recently processed documents
4. For each document, system shows:
   - Filename
   - Page count
   - Processing date
   - Audio file count
   - Document ID
5. System provides sample audio links (up to 3 per document)
6. User can request full audio set for a document using `get [document-id]`
7. User can delete specific document using `delete [document-id]`
8. User can delete all documents using `delete all`

## Command Reference

- **/config**: Enter configuration mode to customize voice, tone, and language settings
- **/history**: View previously processed PDF documents and access their audio files
- **get [document-id]**: Retrieve all audio files for a specific document
- **delete [document-id]**: Delete a specific document and its audio files
- **delete all**: Delete all documents and their audio files

## Technical Architecture

The application is built on a modular NestJS architecture with the following main components:

1. **WhatsApp Module**: Handles WhatsApp API integration and messaging
2. **PDF Parser Module**: Handles PDF processing and OCR detection
3. **LLM Module**: Processes text for optimal speech output using OpenAI
4. **TTS Module**: Handles text-to-speech conversion using OpenAI's TTS API
5. **User Module**: Manages user preferences and history
6. **Supabase Module**: Handles database and storage operations
7. **Utils Module**: Provides utility functions for file handling and messaging
8. **DB Monitor Module**: Monitors database operations
9. **PDF-to-Speech Module**: Orchestrates the entire PDF processing workflow

## Data Storage

The application uses Supabase for data storage:

1. **Users Table**: Stores user information and preferences
2. **PDF Documents Table**: Stores metadata about processed PDFs
3. **Audio Files Table**: Stores metadata about generated audio files
4. **User Preferences Table**: Stores user configuration settings
5. **Supabase Storage**: Stores the actual audio files

## Security and Privacy

- **Data Isolation**: Each user's data is isolated and accessible only to them
- **Authorization Checks**: All document access requires user verification
- **Secure Storage**: Audio files are stored securely in cloud storage
- **Temporary File Management**: Local files are deleted after processing
- **Hash-based Identification**: Documents are identified by content hash to prevent duplication
