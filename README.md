# 🤖 WhatsApp PDF Reader Bot

<div align="center">
  <img src="https://raw.githubusercontent.com/Tarikul-Islam-Anik/Animated-Fluent-Emojis/master/Emojis/Objects/Books.png" alt="Logo" width="150" />
  
  <h3>Transform PDFs into Speech with AI</h3>
  
  [![NestJS](https://img.shields.io/badge/NestJS-E0234E?style=for-the-badge&logo=nestjs&logoColor=white)](https://nestjs.com/)
  [![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
  [![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.io/)
  [![OpenAI](https://img.shields.io/badge/OpenAI-412991?style=for-the-badge&logo=openai&logoColor=white)](https://openai.com/)
  [![WhatsApp](https://img.shields.io/badge/WhatsApp-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)](https://www.whatsapp.com/)
  
  <p>A NestJS service that reads PDF documents and converts them to speech, accessible through WhatsApp</p>
</div>

---

## ✨ What it does

Send any PDF document through WhatsApp, and this bot will:

- 📄 Extract and process the text content
- 🔊 Convert it to natural-sounding audio using OpenAI's TTS
- ☁️ Store audio files in the cloud for easy access
- 🔗 Send back playable audio links for each page
- 🧠 Use AI to enhance text formatting before conversion

## 📚 User Guide

For detailed instructions on how to use the bot, please refer to our [comprehensive user guide](docs/user_guide.md).

This guide includes:

- Step-by-step instructions for sending PDFs
- How to customize voice and language settings
- Managing your document history
- Troubleshooting common issues

## 🚀 Quick Start

```bash
# Clone the repo
git clone https://github.com/abdurrahman/whatsapp-pdf-reader.git

# Install dependencies
npm install

# Set up environment variables
cp .env.example .env

# Start the development server
npm run start:dev
```

## 🏗️ Architecture

<div align="center">
  <img src="https://mermaid.ink/img/pako:eNp1kU1vgzAMhv-K5TNILeXjBmJHNE2atIPUA0mFEDRiJUSJ00GT-O9LGbRTt_Ws2I_fvHbsBDVVQIzYaLfXfLSmEJutxKpVSteJd2Pf1Fhp5_vDGZWktZQHfDXEJ4sF3j2Wj2X7ZvCk74C9Yq_Y47WdI9KzGQqrfBdxGO1BDRnpTVAH9P6Mfv98fjGd9v9LqezA9nCPRVn07EcaOCOGFivlBYcRXkKS9W3yWX6MZNHb1Ef_qJFzZS5SmdqbD4Z5W6jBocE8QTmqk7ZYrxbL8m-GW84sPHX1Sg3a4iVTpq74lv3uh0UmsFv2Dkv0vUDMrMFANDiVZKySbj-yyPRDmQRzODDLM-ZcGjwN84YZEVsSc2-D6IcyTGf5eN9mO5FQPRBpmbxN9XQwkjQnEXfI9mj4wqPzDxSZpnA" alt="Architecture Diagram" />
</div>

## 🌟 Features

| Feature                    | Description                                                                                  |
| -------------------------- | -------------------------------------------------------------------------------------------- |
| **Intelligent Processing** | Uses OpenAI's LLM to optimize text formatting                                                |
| **High-Quality TTS**       | Natural-sounding voices using cutting-edge AI                                                |
| **Cloud Storage**          | Securely stores audio files in Supabase storage                                              |
| **Duplicate Detection**    | Avoids reprocessing documents you've sent before                                             |
| **User Preferences**       | Stores your preferences for voice and reading speed                                          |
| **Lightweight**            | Processes files locally, then cleans up to save space                                        |
| **Combined Audio**         | Provides both individual page audio files and a single combined file for the entire document |

## 🧩 Components

- **WhatsApp Integration** - Connects with WhatsApp Business API
- **PDF Parser** - Extracts and processes text from documents
- **TTS Engine** - Converts text to natural-sounding speech
- **Cloud Storage** - Manages audio file storage and retrieval
- **User Management** - Tracks users and their documents

## 🔧 Configuration

Create an `.env` file with the following variables:

```env
# WhatsApp API
WHATSAPP_VERIFY_TOKEN=your_verification_token
WHATSAPP_API_TOKEN=your_api_token
WHATSAPP_PHONE_NUMBER_ID=your_phone_number_id

# OpenAI
OPENAI_API_KEY=your_openai_api_key

# Supabase
SUPABASE_URL=your_supabase_url
SUPABASE_KEY=your_supabase_key
```

## 📱 Using the Bot

1. **Start a Chat** - Message the bot's WhatsApp number
2. **Send a PDF** - Upload any PDF document
3. **Receive Audio** - Get links to audio files for each page
4. **Listen Anytime** - Access your audio from anywhere

For complete instructions, see our [user guide](docs/user_guide.md).

### 📋 Available Commands

- **/history** - Access your previously processed PDFs

  - View a list of your documents
  - Select documents by number to get audio files
  - Delete specific documents or all documents
  - Type "exit" or "0" to return to normal mode

- **/config** - Customize your text-to-speech preferences
  - Change the voice (alloy, echo, fable, onyx, nova, shimmer)
  - Set language preferences
  - Customize tone instructions
  - Type "exit" or "0" to return to normal mode

## 💾 Database Schema

```mermaid
erDiagram
    USERS {
        uuid id PK
        string phone_number
        timestamp created_at
        timestamp updated_at
        timestamp last_active_at
        string mode
    }
    PDF_DOCUMENTS {
        uuid id PK
        uuid user_id FK "nullable"
        string filename
        string file_hash
        int page_count
        timestamp created_at
        timestamp updated_at
    }
    AUDIO_FILES {
        uuid id PK
        uuid pdf_document_id FK "nullable"
        int page_number
        string storage_path
        float duration_seconds "nullable"
        timestamp created_at
        timestamp updated_at
    }
    USER_PREFERENCES {
        uuid user_id PK,FK
        string voice_id "default:'default'"
        string language "default:'en'"
        string tone_instruction "default:'Speak in a natural, clear tone.'"
        timestamp created_at
        timestamp updated_at
    }

    USERS ||--o{ PDF_DOCUMENTS : "has"
    PDF_DOCUMENTS ||--o{ AUDIO_FILES : "contains"
    USERS ||--|| USER_PREFERENCES : "has"
```

## 👨‍💻 Development

The modular architecture makes it easy to extend:

```
src/
├── features/
│   ├── whatsapp/       # WhatsApp Business API integration
│   ├── pdf-parser/     # PDF document processing
│   ├── tts/            # Text-to-speech conversion
│   ├── llm/            # AI text enhancement
│   ├── users/          # User management
│   └── supabase/       # Database operations
```

## 📄 License

MIT

## 🏢 Property

This project is the property of Texagon.

## 👨‍💻 Developer

Developed by [Abdur Rahman Iqbal](https://github.com/abdurehman760)

---

