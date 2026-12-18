import { Body, Controller, Delete, Get, Header, HttpCode, NotFoundException, Param, Patch, Post, Put, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import type { User } from '@prisma/client';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import { MeService } from './me.service';

@Controller('v1/me')
@UseGuards(AuthGuard)
export class MeController {
  constructor(private readonly me: MeService) {}

  @Get() get(@CurrentUser() u: User) { return this.me.me(u); }
  /** displayName, country, lang, timeZone, prefs (notification settings), onboarded. */
  @Patch() update(@CurrentUser() u: User, @Body() body: Record<string, unknown>) { return this.me.update(u, body ?? {}); }

  @Get('follows') follows(@CurrentUser() u: User) { return this.me.follows(u); }
  @Post('follows') followMany(@CurrentUser() u: User, @Body() body: { items?: unknown }) { return this.me.followMany(u, body?.items); }
  /** Follow (or change the alerts of) a team, competition, player or fixture. */
  @Put('follows/:kind/:id') follow(@CurrentUser() u: User, @Param('kind') kind: string, @Param('id') id: string, @Body() body: { alerts?: unknown }) { return this.me.follow(u, kind, id, body ?? {}); }
  @Delete('follows/:kind/:id') @HttpCode(204) async unfollow(@CurrentUser() u: User, @Param('kind') kind: string, @Param('id') id: string) { await this.me.unfollow(u, kind, id); }

  @Post('devices') device(@CurrentUser() u: User, @Body() body: Record<string, unknown>) { return this.me.addDevice(u, body ?? {}); }
  @Delete('devices/:token') @HttpCode(204) async removeDevice(@CurrentUser() u: User, @Param('token') token: string) { await this.me.removeDevice(u, token); }

  @Get('notifications') inbox(@CurrentUser() u: User, @Query('limit') limit?: string) { return this.me.notifications(u, Number(limit) || 50); }
  @Post('notifications/read') @HttpCode(200) read(@CurrentUser() u: User, @Body() body: { ids?: unknown }) { return this.me.markRead(u, body?.ids); }

  @Get('feed') feed(@CurrentUser() u: User) { return this.me.feed(u); }

  @Get('calendar') calendar(@CurrentUser() u: User) { return this.me.calendarLinks(u); }
  /** New secret link; the old one stops working. */
  @Post('calendar/rotate') @HttpCode(200) rotate(@CurrentUser() u: User) { return this.me.rotateCalendar(u); }
}

@Controller('v1')
export class PublicCalendarController {
  constructor(private readonly me: MeService) {}

  @Get('calendar/:file')
  @Header('Cache-Control', 'private, max-age=900')
  async userCalendar(@Param('file') file: string, @Res() res: Response) {
    const ics = file.endsWith('.ics') ? await this.me.calendarFor(file.slice(0, -4)) : null;
    if (!ics) throw new NotFoundException();
    res.type('text/calendar; charset=utf-8').setHeader('Content-Disposition', 'inline; filename="pitchside.ics"');
    res.send(ics);
  }

  @Get('teams/:id/calendar.ics')
  @Header('Cache-Control', 'public, max-age=900')
  async teamCalendar(@Param('id') id: string, @Res() res: Response) {
    const ics = await this.me.teamCalendar(id);
    if (!ics) throw new NotFoundException();
    res.type('text/calendar; charset=utf-8').setHeader('Content-Disposition', 'inline; filename="fixtures.ics"');
    res.send(ics);
  }

  @Get('onboarding')
  onboarding(@Query('country') country?: string) { return this.me.onboarding(country && /^[A-Za-z]{2}$/.test(country) ? country : null); }
}
