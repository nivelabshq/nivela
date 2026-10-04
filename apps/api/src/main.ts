import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ADMIN_HEADER, TOKEN_HEADER } from '@nivela/shared';
import { AppModule } from './app.module.js';
import { ENV, type Env } from './config.js';

/** Loads `apps/api/.env` in development. In Railway there is no file and the process environment is used as is. */
function loadLocalEnv() {
  try {
    process.loadEnvFile();
  } catch {
    // No .env file: nothing to load.
  }
}

async function bootstrap() {
  loadLocalEnv();
  const app = await NestFactory.create(AppModule);
  const env = app.get<Env>(ENV);

  app.enableCors({
    origin: env.WEB_ORIGIN.split(',').map((o) => o.trim()),
    methods: ['GET', 'POST', 'PATCH'],
    allowedHeaders: ['Content-Type', TOKEN_HEADER, ADMIN_HEADER],
  });
  app.enableShutdownHooks();

  await app.listen(env.PORT, '0.0.0.0');
}
await bootstrap();
