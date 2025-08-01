/**
 * OpenAI TTS API voice options
 */
export enum TtsVoice {
  ALLOY = 'alloy',
  ASH = 'ash',
  BALLAD = 'ballad',
  CORAL = 'coral',
  ECHO = 'echo',
  FABLE = 'fable',
  NOVA = 'nova',
  ONYX = 'onyx',
  SAGE = 'sage',
  SHIMMER = 'shimmer',
}

/**
 * OpenAI TTS API model options
 */
export enum TtsModel {
  TTS_1 = 'tts-1',
  TTS_1_HD = 'tts-1-hd',
  GPT_4O_MINI_TTS = 'gpt-4o-mini-tts',
}

/**
 * OpenAI TTS API audio output format
 */
export enum TtsOutputFormat {
  MP3 = 'mp3',
  OPUS = 'opus',
  AAC = 'aac',
  FLAC = 'flac',
  WAV = 'wav',
  PCM = 'pcm',
}

/**
 * Options for text-to-speech conversion
 */
export interface TtsOptions {
  model?: TtsModel;
  voice?: TtsVoice;
  outputFormat?: TtsOutputFormat;
  speed?: number; // 0.25 to 4.0
}

/**
 * Response from text-to-speech conversion
 */
export interface TtsResponse {
  success: boolean;
  audioFilePath?: string;
  durationInSeconds?: number;
  error?: {
    code: string;
    message: string;
  };
}

/**
 * Configuration for TTS module
 */
export interface TtsConfig {
  apiKey: string;
  defaultVoice: TtsVoice;
  defaultModel: TtsModel;
  defaultFormat: TtsOutputFormat;
  defaultSpeed: number;
}
