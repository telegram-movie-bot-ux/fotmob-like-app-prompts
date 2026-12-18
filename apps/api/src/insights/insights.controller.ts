import { Body, Controller, Get, NotFoundException, Param, Post, Query, UseGuards } from '@nestjs/common';
import type { User } from '@prisma/client';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import { MatchCenterService } from '../fixtures/match-center.service';
import { AskService, type AskTurn } from './ask.service';
import { InsightsService } from './insights.service';
import { MatchFactsService } from './match-facts.service';

const lang = (l?: string) => (l === 'es' ? 'es' : 'en');

@Controller('v1')
export class InsightsController {
  constructor(private readonly insights: InsightsService, private readonly facts: MatchFactsService, private readonly mc: MatchCenterService, private readonly askSvc: AskService) {}

  /** AI (or template) preview before kick-off, live summary during, report after. */
  @Get('fixtures/:id/insight')
  async insight(@Param('id') id: string, @Query('lang') l?: string) {
    const { facts: _facts, ...rest } = await this.insights.forFixture(id, lang(l));
    return rest;
  }

  /** Win/draw/loss probability over the match, plus the xG "deserved result" when xG exists. */
  @Get('fixtures/:id/win-probability')
  async winProbability(@Param('id') id: string) {
    const m = await this.mc.detail(id).catch(() => null);
    if (!m) throw new NotFoundException();
    const w = await this.facts.winProbability(m);
    // One point every 3 minutes plus every minute with a goal or red card keeps the payload small.
    const keep = w.series.filter((p, i, a) => i === 0 || i === a.length - 1 || p.minute % 3 === 0 || p.homeGoals !== a[i - 1].homeGoals || p.awayGoals !== a[i - 1].awayGoals);
    const r = (x: number) => Math.round(x * 1000) / 1000;
    return {
      now: w.now, prematch: w.prematch, deserved: w.deserved,
      series: keep.map((p) => ({ m: p.minute, h: r(p.home), d: r(p.draw), a: r(p.away), sh: p.homeGoals, sa: p.awayGoals })),
    };
  }

  @Post('ask')
  @UseGuards(AuthGuard)
  ask(@CurrentUser() user: User, @Body() body: { question?: unknown; history?: unknown; lang?: unknown }) {
    const history = Array.isArray(body?.history) ? (body.history as AskTurn[]).filter((t) => t && typeof t.text === 'string') : [];
    return this.askSvc.ask(user, String(body?.question ?? ''), history, lang(typeof body?.lang === 'string' ? body.lang : undefined));
  }
}
