import { Module } from '@nestjs/common';
import { CONFIG, loadConfig, type AppConfig } from './config';
import { PrismaService } from './common/prisma.service';
import { createRedis, REDIS, REDIS_SUB, RedisLifecycle } from './common/redis';
import { MetaController } from './common/meta.controller';
import { FixturesController } from './fixtures/fixtures.controller';
import { MatchCenterService } from './fixtures/match-center.service';
import { PeopleSyncService } from './people/people-sync.service';
import { TeamsController } from './people/teams.controller';
import { PlayersController } from './people/players.controller';
import { SearchController } from './people/search.controller';
import { CompetitionsController } from './competitions/competitions.controller';
import { IngestService } from './ingest/ingest.service';
import { IngestStore } from './ingest/store';
import { LiveGateway } from './live/live.gateway';
import { FOOTBALL_PROVIDER } from './providers/football-provider';
import { ApiFootballProvider } from './providers/api-football/api-football.provider';
import { MockProvider } from './providers/mock/mock.provider';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { AuthGuard, OptionalAuthGuard } from './auth/auth.guard';
import { ID_TOKEN_VERIFIER, IdTokenVerifier } from './auth/id-token';
import { MeController, PublicCalendarController } from './me/me.controller';
import { MeService } from './me/me.service';
import { NewsController } from './news/news.controller';
import { NewsService } from './news/news.service';
import { NotifierService } from './notify/notifier.service';
import { PushService } from './notify/push.service';
import { AI_MESSAGES, createMessagesApi } from './insights/ai';
import { InsightsController } from './insights/insights.controller';
import { InsightsService } from './insights/insights.service';
import { AskService } from './insights/ask.service';
import { MatchFactsService } from './insights/match-facts.service';
import { SocialController } from './social/social.controller';
import { SocialService } from './social/social.service';
import { PlayController } from './play/play.controller';
import { FantasyService } from './play/fantasy.service';
import { StatsService } from './play/stats.service';
import { BillingController } from './billing/billing.controller';
import { BillingService } from './billing/billing.service';
import { LiveActivityService } from './liveactivity/live-activity.service';

export function createProvider(cfg: AppConfig) {
  if (cfg.provider === 'api-football') {
    const a = cfg.apiFootball;
    return new ApiFootballProvider({ apiKey: a.key, baseUrl: a.baseUrl, maxPerMinute: a.maxPerMinute, maxPerDay: a.maxPerDay, leagues: a.leagues });
  }
  return new MockProvider(cfg.mockSpeed);
}

@Module({
  controllers: [MetaController, FixturesController, CompetitionsController, TeamsController, PlayersController, SearchController, AuthController, MeController, PublicCalendarController, NewsController,
    InsightsController, SocialController, PlayController, BillingController],
  providers: [
    { provide: CONFIG, useFactory: () => loadConfig() },
    { provide: FOOTBALL_PROVIDER, inject: [CONFIG], useFactory: createProvider },
    { provide: REDIS, inject: [CONFIG], useFactory: (c: AppConfig) => createRedis(c.redisUrl) },
    { provide: REDIS_SUB, inject: [CONFIG], useFactory: (c: AppConfig) => createRedis(c.redisUrl) },
    PrismaService,
    IngestStore,
    IngestService,
    LiveGateway,
    MatchCenterService,
    PeopleSyncService,
    RedisLifecycle,
    { provide: ID_TOKEN_VERIFIER, inject: [CONFIG], useFactory: (c: AppConfig) => new IdTokenVerifier({ appleAudiences: c.auth.appleAudiences, googleAudiences: c.auth.googleAudiences }) },
    AuthService, AuthGuard, OptionalAuthGuard, MeService, NewsService, PushService, NotifierService,
    { provide: AI_MESSAGES, inject: [CONFIG], useFactory: (c: AppConfig) => createMessagesApi(c.ai.enabled) },
    MatchFactsService, InsightsService, AskService, SocialService, FantasyService, StatsService, BillingService, LiveActivityService,
  ],
})
export class AppModule {}
