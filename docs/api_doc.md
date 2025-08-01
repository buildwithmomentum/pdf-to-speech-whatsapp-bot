# WhatsApp API Documentation

## Table of Contents

1. [Introduction](#1-introduction)
2. [Authentication](#2-authentication)
3. [Endpoints](#3-endpoints)
   1. [Webhook Verification](#31-webhook-verification)
   2. [Receive Messages](#32-receive-messages)
   3. [Send Message](#33-send-message)
   4. [Download Media](#34-download-media)
4. [Message Types](#4-message-types)
   1. [Text Messages](#41-text-messages)
   2. [PDF Documents](#42-pdf-documents)
   3. [Other Media Types](#43-other-media-types)
5. [Error Handling](#5-error-handling)
6. [Implementation Notes](#6-implementation-notes)
7. [Usage Guide](#7-usage-guide)

## 1. Introduction

This API provides integration with WhatsApp Business API, allowing applications to send and receive messages, handle media files, and verify webhook connections.

## 2. Authentication

Authentication is handled via environment variables:

- `WHATSAPP_API_TOKEN`: The token provided by WhatsApp/Meta
- `WHATSAPP_PHONE_NUMBER_ID`: Your WhatsApp phone number ID
- `WHATSAPP_VERIFY_TOKEN`: Your custom verification token for webhook registration

## 3. Endpoints

### 3.1 Webhook Verification

Verifies the webhook endpoint with WhatsApp's servers.

**Endpoint:** `GET /api/whatsapp/webhook`

**Query Parameters:**

- `hub.mode`: Must be set to "subscribe"
- `hub.verify_token`: Must match your WHATSAPP_VERIFY_TOKEN
- `hub.challenge`: Challenge string that must be echoed back

**Response:**

- `200 OK`: Challenge string if verification succeeds
- `403 Forbidden`: If verification fails

**cURL Example:**

```bash
curl -X GET "https://your-api.com/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=your_verify_token&hub.challenge=challenge_string"
```

**Postman Example:**

```
GET https://your-api.com/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=your_verify_token&hub.challenge=challenge_string
```

### 3.2 Receive Messages

Receives incoming messages from WhatsApp.

**Endpoint:** `POST /api/whatsapp/webhook`

**Request Body:**

```json
{
  "object": "whatsapp_business_account",
  "entry": [
    {
      "id": "WHATSAPP_BUSINESS_ACCOUNT_ID",
      "changes": [
        {
          "field": "messages",
          "value": {
            "messaging_product": "whatsapp",
            "metadata": {
              "display_phone_number": "PHONE_NUMBER",
              "phone_number_id": "PHONE_NUMBER_ID"
            },
            "contacts": [
              {
                "profile": {
                  "name": "USER_NAME"
                },
                "wa_id": "USER_PHONE_NUMBER"
              }
            ],
            "messages": [
              {
                "from": "USER_PHONE_NUMBER",
                "id": "MESSAGE_ID",
                "timestamp": "TIMESTAMP",
                "type": "text",
                "text": {
                  "body": "MESSAGE_CONTENT"
                }
              }
            ]
          }
        }
      ]
    }
  ]
}
```

**Response:**

- `200 OK`: Always returns "EVENT_RECEIVED" to acknowledge receipt

**Message Handling:**

- **Text Messages**: The system will respond with "Message received: [original message]"
- **PDF Documents**: The system will download the document and respond with "Received PDF: [filename]"
- **Other Types**: The system will receive the message but won't send a response

**cURL Example:**

```bash
curl -X POST "https://your-api.com/api/whatsapp/webhook" \
  -H "Content-Type: application/json" \
  -d '{
    "object": "whatsapp_business_account",
    "entry": [
      {
        "id": "123456789",
        "changes": [
          {
            "field": "messages",
            "value": {
              "messages": [
                {
                  "from": "1234567890",
                  "id": "wamid.123456789",
                  "timestamp": "1634800000",
                  "type": "text",
                  "text": {
                    "body": "Hello world"
                  }
                }
              ]
            }
          }
        ]
      }
    ]
  }'
```

**Postman Example:**

```
POST https://your-api.com/api/whatsapp/webhook
Content-Type: application/json

{
  "object": "whatsapp_business_account",
  "entry": [
    {
      "id": "123456789",
      "changes": [
        {
          "field": "messages",
          "value": {
            "messages": [
              {
                "from": "1234567890",
                "id": "wamid.123456789",
                "timestamp": "1634800000",
                "type": "text",
                "text": {
                  "body": "Hello world"
                }
              }
            ]
          }
        }
      ]
    }
  ]
}
```

### 3.3 Send Message

Sends a message to a WhatsApp number.

**Endpoint:** `POST /api/whatsapp/send`

**Request Body:**

```json
{
  "phoneNumber": "1234567890",
  "message": "Hello from API"
}
```

**Response:**

```json
{
  "messaging_product": "whatsapp",
  "contacts": [
    {
      "input": "1234567890",
      "wa_id": "1234567890"
    }
  ],
  "messages": [
    {
      "id": "wamid.123456789"
    }
  ]
}
```

**cURL Example:**

```bash
curl -X POST "https://your-api.com/api/whatsapp/send" \
  -H "Content-Type: application/json" \
  -d '{
    "phoneNumber": "1234567890",
    "message": "Hello from API"
  }'
```

**Postman Example:**

```
POST https://your-api.com/api/whatsapp/send
Content-Type: application/json

{
  "phoneNumber": "1234567890",
  "message": "Hello from API"
}
```

### 3.4 Download Media

Manually download media from WhatsApp by its ID.

**Endpoint:** `POST /api/whatsapp/media/download`

**Request Body:**

```json
{
  "mediaId": "123456789",
  "filename": "custom_filename.pdf"
}
```

**Response:**

```json
{
  "success": true,
  "filePath": "/path/to/downloads/custom_filename.pdf",
  "fileSize": 123456
}
```

**cURL Example:**

```bash
curl -X POST "https://your-api.com/api/whatsapp/media/download" \
  -H "Content-Type: application/json" \
  -d '{
    "mediaId": "123456789",
    "filename": "custom_filename.pdf"
  }'
```

**Postman Example:**

```
POST https://your-api.com/api/whatsapp/media/download
Content-Type: application/json

{
  "mediaId": "123456789",
  "filename": "custom_filename.pdf"
}
```

## 4. Message Types

### 4.1 Text Messages

Text messages are the simplest form of WhatsApp messages.

**Example Incoming Payload:**

```json
{
  "type": "text",
  "text": {
    "body": "Hello world"
  }
}
```

**Response Behavior:** The system will echo back the received message with a prefix.

### 4.2 PDF Documents

PDF documents sent through WhatsApp can be received and processed.

**Example Incoming Payload:**

```json
{
  "type": "document",
  "document": {
    "id": "123456789",
    "filename": "document.pdf",
    "mime_type": "application/pdf",
    "sha256": "hash_value",
    "caption": "Optional caption"
  }
}
```

**Response Behavior:**

1. The system downloads the PDF and saves it to the 'downloads' directory
2. Validates that the PDF is correctly formatted
3. Sends a confirmation message back to the sender

### 4.3 Other Media Types

The system can receive other media types (images, audio, video, etc.) but doesn't currently respond to them.

## 5. Error Handling

The API uses standard HTTP status codes:

- `200 OK`: Successful operation
- `403 Forbidden`: Authentication failure
- `500 Internal Server Error`: Server-side error

For webhook processing, errors are logged but a `200 OK` response is always returned to WhatsApp to prevent retries.

## 6. Implementation Notes

### WhatsApp Media Handling

When handling media from WhatsApp:

1. **Two-Step Process**: WhatsApp API requires a two-step process to download media:

   - First request: Get the media URL using the media ID
   - Second request: Download the actual media from the obtained URL

2. **Required Headers**:

   - The `User-Agent: WhatsApp/2.19.81 A` header is crucial for media downloads
   - Authorization must be included in both requests
   - Binary data should be handled using the `arraybuffer` response type

3. **PDF Validation**:
   - The system automatically validates PDF files by checking for the "%PDF-" header
   - Files are saved to the 'downloads' directory in your application root

### Environment Setup

Required environment variables:

```
WHATSAPP_PHONE_NUMBER_ID=your_whatsapp_phone_number_id
WHATSAPP_API_TOKEN=your_whatsapp_api_token
WHATSAPP_VERIFY_TOKEN=your_custom_webhook_verification_token
PORT=3000
```

## 7. Usage Guide

### Setting Up a WhatsApp Business API Integration

1. **Register for WhatsApp Business API**:

   - Visit the [Meta for Developers](https://developers.facebook.com/) portal
   - Create an app and configure WhatsApp Business API

2. **Configure Webhook**:

   - Set your webhook URL to `https://your-domain.com/api/whatsapp/webhook`
   - Use your custom verification token from the environment variables
   - Subscribe to message events

3. **Testing the Integration**:

   - Use the provided cURL or Postman examples to test each endpoint
   - Send a test message to your WhatsApp Business number
   - Check the server logs for message receipt and processing

4. **Common Issues**:
   - Make sure your server is publicly accessible for webhook verification
   - Ensure all required environment variables are set
   - Verify that the WhatsApp API token has the correct permissions
   - For media download issues, check that the User-Agent header is set correctly
