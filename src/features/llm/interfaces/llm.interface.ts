/**
 * LLM Provider types supported by the application
 */
export enum LlmProviderType {
  OPENAI = 'openai',
  ANTHROPIC = 'anthropic',
  AZURE_OPENAI = 'azure_openai',
  CUSTOM = 'custom',
}

/**
 * Base configuration for LLM providers
 */
export interface LlmProviderConfig {
  type: LlmProviderType;
  apiKey: string;
  baseUrl?: string;
  organizationId?: string;
  maxRetries?: number;
  timeout?: number;
}

/**
 * Configuration specific to OpenAI
 */
export interface OpenAiConfig extends LlmProviderConfig {
  type: LlmProviderType.OPENAI;
  model: string; // e.g., 'gpt-4-1106-preview', 'gpt-4.1-nano'
}

/**
 * Configuration specific to Anthropic
 */
export interface AnthropicConfig extends LlmProviderConfig {
  type: LlmProviderType.ANTHROPIC;
  model: string; // e.g., 'claude-3-opus-20240229'
}

/**
 * Configuration specific to Azure OpenAI
 */
export interface AzureOpenAiConfig extends LlmProviderConfig {
  type: LlmProviderType.AZURE_OPENAI;
  model: string;
  deploymentName: string;
  apiVersion?: string;
}

/**
 * Configuration for custom LLM providers
 */
export interface CustomLlmConfig extends LlmProviderConfig {
  type: LlmProviderType.CUSTOM;
  model: string;
  headers?: Record<string, string>;
  requestTransformer?: (request: LlmRequest) => any;
  responseTransformer?: (response: any) => LlmResponse;
}

/**
 * Union type of all LLM provider configurations
 */
export type LlmConfig =
  | OpenAiConfig
  | AnthropicConfig
  | AzureOpenAiConfig
  | CustomLlmConfig;

/**
 * Options for text summarization
 */
export interface SummarizationOptions {
  temperature?: number; // 0-1, lower is more deterministic
  language?: string; // Language of the input text
  targetLanguage?: string; // Target language for translation (e.g., 'en', 'hi', 'ur')
  style?: 'concise' | 'detailed' | 'bullet-points'; // Summary style
  prompt?: string; // Custom prompt template (optional)
  // We don't set maxTokens as our model doesn't need token limits
}

/**
 * Request to the LLM API
 */
export interface LlmRequest {
  text: string;
  options?: SummarizationOptions;
}

/**
 * Response from the LLM API
 */
export interface LlmResponse {
  summary: string;
  tokenUsage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  metadata?: {
    model: string;
    provider: LlmProviderType;
    finishReason?: string;
  };
  error?: {
    code: string;
    message: string;
  };
}

/**
 * Rate limit information
 */
export interface RateLimitInfo {
  requestsLimit: number;
  requestsRemaining: number;
  resetAt: Date;
}
