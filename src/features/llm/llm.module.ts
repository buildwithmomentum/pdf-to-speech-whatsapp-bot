import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LlmService } from './llm.service';

/**
 * Module for Large Language Model integration
 * Provides services to interact with LLM providers like OpenAI for text summarization
 */
@Module({
  imports: [ConfigModule],
  providers: [LlmService],
  exports: [LlmService],
})
export class LlmModule {}
