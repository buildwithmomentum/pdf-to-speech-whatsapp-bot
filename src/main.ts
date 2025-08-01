import { config as dotenvConfig } from 'dotenv';
dotenvConfig();

import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';

async function bootstrap() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (apiKey) {
    console.log(`OpenAI API key loaded: ${apiKey.substring(0, 5)}...`);
  } else {
    console.warn('WARNING: No OpenAI API key found in environment variables');
  }

  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'debug'],
  });
  const config = new DocumentBuilder()
    .setTitle('WhatsApp API')
    .setDescription('API for interacting with WhatsApp Business API')
    .setVersion('1.0')
    .addTag('whatsapp')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, document);

  const configService = app.get(ConfigService);
  const port = process.env.PORT || configService.get<number>('PORT', 3000);

  await app.listen(port);
  console.log(`Application is running on: ${await app.getUrl()}`);
}
bootstrap();
