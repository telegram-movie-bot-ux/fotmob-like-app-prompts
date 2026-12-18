import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import type { User } from '@prisma/client';
import { AuthGuard, CurrentUser, OptionalAuthGuard } from '../auth/auth.guard';
import { SocialService } from './social.service';

@Controller('v1')
export class SocialController {
  constructor(private readonly social: SocialService) {}

  @Get('fixtures/:id/chat')
  chat(@Param('id') id: string, @Query('before') before?: string) { return this.social.chat(id, before && !Number.isNaN(Date.parse(before)) ? before : undefined); }

  @Post('fixtures/:id/chat') @UseGuards(AuthGuard)
  post(@CurrentUser() u: User, @Param('id') id: string, @Body() b: { text?: unknown }) { return this.social.post(u, id, b?.text); }

  @Post('chat/:messageId/report') @UseGuards(AuthGuard)
  report(@CurrentUser() u: User, @Param('messageId') id: string) { return this.social.report(u, id); }

  @Get('fixtures/:id/ratings') @UseGuards(OptionalAuthGuard)
  ratings(@CurrentUser() u: User | null, @Param('id') id: string) { return this.social.ratings(id, u?.id); }

  @Put('fixtures/:id/ratings') @UseGuards(AuthGuard)
  rate(@CurrentUser() u: User, @Param('id') id: string, @Body() b: { ratings?: unknown }) { return this.social.rate(u, id, b); }

  @Get('fixtures/:id/prediction') @UseGuards(OptionalAuthGuard)
  prediction(@CurrentUser() u: User | null, @Param('id') id: string) { return this.social.prediction(id, u?.id); }

  @Put('fixtures/:id/prediction') @UseGuards(AuthGuard)
  predict(@CurrentUser() u: User, @Param('id') id: string, @Body() b: unknown) { return this.social.predict(u, id, b); }

  @Get('me/predictions/upcoming') @UseGuards(AuthGuard)
  upcoming(@CurrentUser() u: User) { return this.social.upcomingToPredict(u); }

  @Get('me/leagues') @UseGuards(AuthGuard)
  leagues(@CurrentUser() u: User) { return this.social.myLeagues(u); }

  @Post('leagues') @UseGuards(AuthGuard)
  createLeague(@CurrentUser() u: User, @Body() b: { name?: unknown }) { return this.social.createLeague(u, b?.name); }

  @Post('leagues/join') @UseGuards(AuthGuard)
  join(@CurrentUser() u: User, @Body() b: { code?: unknown }) { return this.social.joinLeague(u, b?.code); }

  @Delete('leagues/:id/membership') @UseGuards(AuthGuard)
  leave(@CurrentUser() u: User, @Param('id') id: string) { return this.social.leaveLeague(u, id); }

  /** Global leaderboard, or one league's (members only). */
  @Get('leaderboard') @UseGuards(AuthGuard)
  leaderboard(@CurrentUser() u: User, @Query('league') league?: string) { return this.social.leaderboard(u, league); }
}
