# WhatsApp PDF-to-Speech Bot: User Guide

Welcome to the WhatsApp PDF-to-Speech Bot! This guide will help you understand how to use our service to convert your PDF documents into audio files you can listen to anywhere.

## Table of Contents

- [What This Bot Does](#what-this-bot-does)
- [Getting Started](#getting-started)
- [Uploading Your PDF](#uploading-your-pdf)
- [What to Expect During Processing](#what-to-expect-during-processing)
- [Configuring Your Settings](#configuring-your-settings)
  - [Basic Configuration](#basic-configuration)
  - [Voice Options](#voice-options)
  - [Tone Options](#tone-options)
  - [Language Settings](#language-settings)
  - [Testing Your Settings](#testing-your-settings)
- [Managing Your Document History](#managing-your-document-history)
  - [Viewing Your History](#viewing-your-history)
  - [Getting Audio Files Again](#getting-audio-files-again)
  - [Deleting Documents](#deleting-documents)
- [Common Issues and Solutions](#common-issues-and-solutions)
- [Tips for Best Results](#tips-for-best-results)
- [Quick Command Reference](#quick-command-reference)

## What This Bot Does

This WhatsApp bot turns your PDF documents into natural-sounding audio files. It's like having someone read your documents to you!

## Getting Started

1. Save our WhatsApp number to your contacts
2. Send any message to start the conversation
3. The bot will welcome you and explain how to use the service
4. Upload a PDF document to begin the conversion process

## Uploading Your PDF

1. Tap the attachment icon in WhatsApp
2. Select "Document"
3. Browse for the PDF file you want to convert
4. Select your PDF and send it
5. The bot will start processing your document right away

> **Important**: Make sure your PDF is not password protected or encrypted. The bot cannot process encrypted PDFs.

## What to Expect During Processing

After you upload a PDF, here's what happens:

1. **Initial Receipt**: The bot confirms it received your PDF
2. **Processing Time**: The time it takes depends on:
   - Number of pages in your document
   - Type of PDF (text or image-based)
   - Current system load
   - Processing queue (we handle up to 10 files in parallel)
3. **Page-by-Page Updates**: You'll receive a message as each page is processed
4. **Audio Links**: You'll receive:
   - A single combined audio file of the entire document for easy listening
   - Individual audio files for each page if you prefer to listen selectively
5. **Completion Message**: The bot will let you know when all pages are done

> **Note**: Image-based PDFs (like scanned documents) take longer to process because the system needs to recognize the text first.

> **Processing Limits**: Our system can process up to 10 PDF files at the same time. If many users are uploading documents, your file may be queued until resources are available.

## Configuring Your Settings

You can customize how your audio sounds with a few simple commands:

### Basic Configuration

1. Send `/config` to the bot
2. You'll see a menu of options with numbers:
   - **1** - Voice: Choose a voice style
   - **2** - Tone: Select the speaking style
   - **3** - Language: Pick your preferred language
   - **4** - Test: Hear a sample with your current settings
   - **0** - Exit configuration mode
3. Reply with the number of the option you want to select (e.g., send "1" to change voice)

### Voice Options

When you select option **1** (Voice), you'll see a list of available voices.
Each voice has a number assigned to it:

- **1** - Alloy: Balanced, versatile voice
- **2** - Ash: Lighter, clearer voice
- **3** - Ballad: Smooth, melodic voice
- **4** - Coral: Warm, friendly voice
- **5** - Echo: Deep, resonant voice
- **6** - Fable: Soft, gentle voice
- **7** - Nova: Crisp, focused voice
- **8** - Onyx: Strong, authoritative voice
- **9** - Sage: Measured, thoughtful voice
- **10** - Shimmer: Bright, vibrant voice
- **0** - Return to main config menu

Reply with the number of the voice you want to use.

### Tone Options

When you select option **2** (Tone), you'll see tone options with numbers:

- **1** - Natural: Clear, regular speaking
- **2** - Cheerful: Happy, upbeat tone
- **3** - Serious: Professional, authoritative
- **4** - Calm: Relaxed, soothing voice
- **5** - Excited: Energetic, enthusiastic
- **6** - Professional: Formal, business-like
- **7** - Whisper: Soft, quiet voice
- **8** - Storyteller: Engaging, varied style
- **9** - Poetic: Rhythmic, musical tone
- **10** - Dramatic: Intense, emotional delivery
- **0** - Return to main config menu

Reply with the number of the tone you want to use.

### Language Settings

When you select option **3** (Language), you'll see language options with numbers:

- **1** - Auto-detect (default)
- **2** - English
- **3** - Hindi
- **4** - Urdu
- **5** - Spanish
- **6** - French
- **7** - German
- **8** - Chinese
- **9** - Japanese
- **10** - Arabic
- **0** - Return to main config menu

Reply with the number of the language you want to use.

### Testing Your Settings

To test your current settings:

1. Select option **4** (Test) from the main configuration menu
2. The bot will create a sample audio with your current settings
3. Listen to the sample to decide if you like it
4. **Important**: The test audio file will be automatically deleted after 60 seconds
5. You'll automatically return to the configuration menu after the test

To exit the configuration mode at any time, select option **0**.

## Managing Your Document History

The bot remembers your documents so you can access them again later.

### Viewing Your History

1. Send `/history` to the bot
2. You'll see a list of documents you've processed with numbers assigned to each
3. Each document shows:
   - Document number (for selection)
   - Filename
   - Number of pages
   - Date it was processed
   - Document ID (for reference)
4. You'll also see command options:
   - Simply type the document number (e.g., **3**)
   - Or use **get [number]** (e.g., **get 3**)
   - **delete [number]** - Delete document with that number
   - **delete all** - Delete all documents
   - **exit** or **0** - Exit history mode

### Getting Audio Files Again

To get links to audio files from a previous document:

1. From the history list, simply type the document number (e.g., **3**)
   OR
   Type **get** followed by the number (e.g., **get 3**)
2. You'll receive:
   - The combined audio file for the entire document
   - Individual audio files for each page

### Deleting Documents

To remove documents from your history:

- Delete a specific document: **delete [number]**
  (For example: **delete 2** to delete the second document in the list)
- Delete all documents: **delete all**
- To cancel: **exit** or **0**

## Common Issues and Solutions

### "Processing is taking too long"

Reasons:

- Image-based PDFs require OCR (text recognition) which takes more time
- Very large documents take longer to process
- Many pages need more processing time
- The system may be processing up to 10 files in parallel from other users
- Peak usage times may cause longer processing times

Solution:

- Please be patient, especially with scanned documents
- The bot will notify you as each page completes
- During busy periods, your document may be queued until resources become available

### "The audio doesn't sound right"

Reasons:

- PDF may have unusual formatting
- Language detection might not be accurate
- Text might contain special characters or symbols

Solutions:

- Try setting a specific language in `/config` (option **3**, then select language)
- Try a different voice or tone (options **1** or **2**)
- Check if your PDF has clear, readable text

### "The bot doesn't respond"

Reasons:

- Server might be busy
- Connection issues
- System maintenance

Solutions:

- Wait a few minutes and try again
- Send a simple message to check if the bot is responsive
- If problems persist, contact support

### "Error Processing PDF"

Reasons:

- PDF might be password protected or encrypted
- File might be corrupted
- PDF might have unusual formatting

Solutions:

- Make sure your PDF isn't password protected or encrypted
- Check if you can open the PDF normally
- Try a different PDF to see if the issue persists

## Tips for Best Results

1. **Use Clear PDFs**: Documents with clean, standard text work best
2. **Check File Size**: Very large PDFs might take longer to process
3. **Remove Encryption**: Make sure your PDF has no password or encryption
4. **Test Settings**: Use the sample audio test (option **4** in configuration)
5. **Save Important Links**: Save audio links to your favorite documents somewhere safe
6. **Use Headphones**: For the best listening experience
7. **Avoid Peak Times**: If possible, try using the service during off-peak hours for faster processing
8. **Remember Numbers**: In the configuration menu, remember that **1** is for voice, **2** for tone, **3** for language, and **4** for testing

## Quick Command Reference

- Send any PDF: Start processing
- `/config`: Change voice, tone, and language settings
- `/history`: View your document history
- Simply type a document number (e.g., **3**) or **get [number]** to retrieve audio files
- **delete [number]**: Remove a document from your history
- **delete all**: Clear your entire document history
- **exit** or **0**: Exit from history or configuration mode

We hope you enjoy using our WhatsApp PDF-to-Speech Bot! If you have any questions or feedback, please let us know.
