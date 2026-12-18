import { Body, Controller, Get, Header, Param, Post, Put, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import type { User } from '@prisma/client';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import { FantasyService } from './fantasy.service';
import { StatsService } from './stats.service';

@Controller('v1')
export class PlayController {
  constructor(private readonly fantasy: FantasyService, private readonly stats: StatsService) {}

  @Get('fantasy/players')
  @Header('Cache-Control', 'public, max-age=300')
  players() { return this.fantasy.pool(); }

  @Get('me/fantasy') @UseGuards(AuthGuard)
  mine(@CurrentUser() u: User) { return this.fantasy.mine(u); }

  @Put('me/fantasy') @UseGuards(AuthGuard)
  save(@CurrentUser() u: User, @Body() b: { playerIds?: unknown; captainId?: unknown }) { return this.fantasy.save(u, b); }

  @Get('fantasy/leaderboard') @UseGuards(AuthGuard)
  leaderboard(@CurrentUser() u: User, @Query('gameweek') gw?: string) { return this.fantasy.leaderboard(u, gw || undefined); }

  @Post('me/watched/:fixtureId') @UseGuards(AuthGuard)
  watched(@CurrentUser() u: User, @Param('fixtureId') id: string) { return this.stats.watched(u, id); }

  @Get('me/stats') @UseGuards(AuthGuard)
  async me(@CurrentUser() u: User) { return { ...(await this.stats.stats(u)), recapPath: `/v1/recap/${u.recapToken}.svg` }; }

  /** New secret link for the recap card; the old one stops working. */
  @Post('me/recap/rotate') @UseGuards(AuthGuard)
  async rotate(@CurrentUser() u: User) { return { recapPath: `/v1/recap/${await this.stats.rotate(u)}.svg` }; }

  /** Public share card; the token is unguessable and can be reset from the account screen. */
  @Get('recap/:file')
  async recap(@Param('file') file: string, @Res() res: Response) {
    const svg = await this.stats.recapByToken(file.replace(/\.svg$/, ''));
    res.set({ 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=600', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" }).send(svg);
  }
}
