import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import compression from 'compression';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { loadConfig } from './config';

async function bootstrap() {
  const cfg = loadConfig();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['log', 'warn', 'error'] });
  // Sign-in limits count per client IP; only these hops may forward one (see TRUST_PROXY in .env.example).
  app.set('trust proxy', cfg.trustProxy.split(',').map((x) => x.trim()));
  app.enableCors({ origin: true });
  // Gzip JSON larger than 1 KB (tables, squads, stats); the SVG recap card too.
  app.use(compression({ threshold: 1024 }));
  app.enableShutdownHooks();
  await app.listen(cfg.port, '0.0.0.0');
  new Logger('Pitchside').log(`API on http://localhost:${cfg.port} (provider: ${cfg.provider})`);
}
bootstrap();
