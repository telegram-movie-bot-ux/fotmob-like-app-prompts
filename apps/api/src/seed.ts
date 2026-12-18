import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { IngestService } from './ingest/ingest.service';

/** One-off full sync: fixtures for the whole window + standings + live state. */
async function main() {
  process.env.INGEST_ENABLED = 'false'; // don't start the loops; run each step once
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['log', 'warn', 'error'] });
  const ingest = app.get(IngestService);
  await ingest.syncSchedule(true);
  await ingest.pollLive();
  await app.close();
  console.log('Seed complete');
}
main().catch((e) => { console.error(e); process.exit(1); });
