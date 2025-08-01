import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosRequestConfig, AxiosResponse, AxiosError } from 'axios';
import {
  LlmConfig,
  LlmProviderType,
  LlmRequest,
  LlmResponse,
  OpenAiConfig,
  RateLimitInfo,
  SummarizationOptions,
} from './interfaces/llm.interface';

/**
 * Service for interacting with Large Language Models
 * Primarily used for text summarization tasks
 */
@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);
  private config: LlmConfig;
  private rateLimitInfo: RateLimitInfo | null = null;

  constructor(private configService: ConfigService) {
    // Default to OpenAI configuration
    this.config = this.loadDefaultConfig();
    this.logger.log(
      `LLM service initialized with provider: ${this.config.type}`,
    );
  }

  /**
   * Load default LLM provider configuration from environment variables
   */
  private loadDefaultConfig(): LlmConfig {
    // Access environment variables directly using process.env
    const providerType = process.env.LLM_PROVIDER_TYPE || 'openai';
    const apiKey = process.env.OPENAI_API_KEY;

    if (!apiKey) {
      this.logger.warn(
        'No OpenAI API key provided. Please set OPENAI_API_KEY in your .env file. Service will not function properly.',
      );
    } else {
      this.logger.log('OpenAI API key loaded from environment variables');
    }

    switch (providerType.toLowerCase()) {
      case LlmProviderType.OPENAI:
      default:
        return {
          type: LlmProviderType.OPENAI,
          apiKey,
          model: process.env.LLM_MODEL || 'gpt-4.1-nano',
          baseUrl: process.env.LLM_BASE_URL || 'https://api.openai.com/v1',
          organizationId: process.env.OPENAI_ORGANIZATION_ID,
          maxRetries: process.env.LLM_MAX_RETRIES
            ? parseInt(process.env.LLM_MAX_RETRIES, 10)
            : 3,
          timeout: process.env.LLM_TIMEOUT
            ? parseInt(process.env.LLM_TIMEOUT, 10)
            : 60000,
        };
    }
  }

  /**
   * Update the LLM provider configuration
   *
   * @param config - New configuration
   */
  setConfig(config: LlmConfig): void {
    this.config = config;
    this.logger.log(`LLM provider configuration updated to: ${config.type}`);
  }

  /**
   * Get the current LLM provider configuration
   */
  getConfig(): LlmConfig {
    return { ...this.config }; // Return copy to prevent modification
  }

  /**
   * Process a PDF page with minimal formatting changes
   * This method uses appropriate settings and prompts specifically for PDF pages
   *
   * @param pageContent - Text content of the PDF page
   * @param pageNumber - Page number for context in the prompt
   * @param options - Optional processing options
   * @returns Processed text with minimal formatting changes
   */
  async processPdfPageContent(
    pageContent: string,
    pageNumber: number,
    options?: SummarizationOptions,
  ): Promise<LlmResponse> {
    // Define the specific prompt for PDF page processing based on options
    let prompt = `This is page ${pageNumber} of a PDF document. Fix ONLY formatting issues like extra spaces or line breaks. Do not change any words or content.`;

    // If target language is specified and different from source language, add translation instructions
    if (options?.targetLanguage && options.targetLanguage !== 'en') {
      const languageName = this.getLanguageName(options.targetLanguage);
      prompt = `This is page ${pageNumber} of a PDF document. Translate the content to ${languageName} (${options.targetLanguage}). Maintain the original formatting structure and paragraph organization, but translate all text completely to ${languageName}.`;
    }

    // Use fixed settings appropriate for PDF processing
    return this.summarizeText(pageContent, {
      temperature: 0,
      prompt: prompt,
      ...options,
    });
  }

  /**
   * Get full language name from language code
   *
   * @param languageCode - ISO language code (e.g., 'en', 'hi')
   * @returns Full language name (e.g., 'English', 'Hindi')
   */
  private getLanguageName(languageCode: string): string {
    const languageMap = {
      en: 'English',
      hi: 'Hindi',
      ur: 'Urdu',
      es: 'Spanish',
      fr: 'French',
      de: 'German',
      zh: 'Chinese',
      ja: 'Japanese',
      ar: 'Arabic',
    };

    return languageMap[languageCode] || languageCode;
  }

  /**
   * Summarize a text chunk using the configured LLM provider
   *
   * @param text - Text to summarize
   * @param options - Summarization options (optional)
   * @returns Summary response
   * @throws Error if summarization fails
   */
  async summarizeText(
    text: string,
    options?: SummarizationOptions,
  ): Promise<LlmResponse> {
    const request: LlmRequest = {
      text,
      options: {
        temperature: 0, // Default to 0 for deterministic summarization
        style: 'concise',
        ...options,
      },
    };

    try {
      this.logger.log(
        `Summarizing text chunk (${text.length} characters) using ${this.config.type}`,
      );

      // Check if we're rate limited before proceeding
      if (this.isRateLimited()) {
        throw new Error(
          `Rate limit exceeded. Try again after ${this.rateLimitInfo.resetAt.toISOString()}`,
        );
      }

      switch (this.config.type) {
        case LlmProviderType.OPENAI:
          return await this.summarizeWithOpenAI(request);
        case LlmProviderType.ANTHROPIC:
          throw new Error('Anthropic provider not yet implemented');
        case LlmProviderType.AZURE_OPENAI:
          throw new Error('Azure OpenAI provider not yet implemented');
        case LlmProviderType.CUSTOM:
          throw new Error('Custom provider not yet implemented');
        default:
          throw new Error(
            `Unsupported LLM provider type: ${(this.config as LlmConfig).type}`,
          );
      }
    } catch (error) {
      this.logger.error(`Summarization failed: ${error.message}`, error.stack);

      // Update rate limit info if that's the issue
      const axiosError = error as AxiosError;
      if (axiosError.response?.status === 429) {
        this.updateRateLimitInfo(axiosError.response);
      }

      // Return error response
      return {
        summary: '',
        error: {
          code: axiosError.response?.status?.toString() || 'UNKNOWN_ERROR',
          message: error.message,
        },
      };
    }
  }

  /**
   * Summarize text using OpenAI API
   */
  private async summarizeWithOpenAI(request: LlmRequest): Promise<LlmResponse> {
    const config = this.config as OpenAiConfig;
    const options = request.options || {};

    // Craft the prompt for minimal text cleanup with no content changes
    const prompt =
      options.prompt ||
      `Clean up the following text by ONLY removing extra spaces, fixing obvious formatting issues, and preserving paragraph breaks. ` +
        `DO NOT change any words, rephrase anything, or add/remove any content. ` +
        `Maintain the EXACT same information, terminology, and structure. ` +
        `This is critical: make absolutely minimal changes to the text.`;

    const requestData = {
      model: config.model,
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: request.text },
      ],
      temperature: options.temperature ?? 0,
      // No max_tokens limit to allow the model to generate as much text as needed
    };

    const requestConfig: AxiosRequestConfig = {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
        ...(config.organizationId
          ? { 'OpenAI-Organization': config.organizationId }
          : {}),
      },
      timeout: config.timeout,
    };

    const response = await axios.post(
      `${config.baseUrl}/chat/completions`,
      requestData,
      requestConfig,
    );

    // Update rate limit information
    this.updateRateLimitInfo(response);

    // Extract and return the summary
    const result = response.data;
    return {
      summary: result.choices[0].message.content.trim(),
      tokenUsage: result.usage
        ? {
            promptTokens: result.usage.prompt_tokens,
            completionTokens: result.usage.completion_tokens,
            totalTokens: result.usage.total_tokens,
          }
        : undefined,
      metadata: {
        model: result.model,
        provider: LlmProviderType.OPENAI,
        finishReason: result.choices[0].finish_reason,
      },
    };
  }

  /**
   * Update rate limit information based on API response headers
   */
  private updateRateLimitInfo(response: AxiosResponse): void {
    // Check for rate limit headers (OpenAI-specific, will need to be updated for other providers)
    const limit = response.headers['x-ratelimit-limit-requests'];
    const remaining = response.headers['x-ratelimit-remaining-requests'];
    const reset = response.headers['x-ratelimit-reset-requests'];

    if (limit && remaining && reset) {
      this.rateLimitInfo = {
        requestsLimit: parseInt(limit, 10),
        requestsRemaining: parseInt(remaining, 10),
        resetAt: new Date(parseInt(reset, 10) * 1000),
      };

      if (this.rateLimitInfo.requestsRemaining < 10) {
        this.logger.warn(
          `LLM API rate limit is low: ${this.rateLimitInfo.requestsRemaining}/${this.rateLimitInfo.requestsLimit} ` +
            `requests remaining. Resets at ${this.rateLimitInfo.resetAt.toISOString()}`,
        );
      }
    }
  }

  /**
   * Check if we're currently rate limited
   */
  private isRateLimited(): boolean {
    if (!this.rateLimitInfo) {
      return false;
    }

    if (this.rateLimitInfo.requestsRemaining <= 0) {
      const now = new Date();
      if (now < this.rateLimitInfo.resetAt) {
        return true;
      }
    }

    return false;
  }

  /**
   * Get the current rate limit information
   */
  getRateLimitInfo(): RateLimitInfo | null {
    return this.rateLimitInfo;
  }
}
