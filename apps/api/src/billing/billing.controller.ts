import { Body, Controller, Delete, Get, Headers, HttpCode, Param, Post, Put, UseGuards } from '@nestjs/common';
import type { User } from '@prisma/client';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import { LiveActivityService } from '../liveactivity/live-activity.service';
import { BillingService, type RevenueCatEvent } from './billing.service';

@Controller('v1')
export class BillingController {
  constructor(private readonly billing: BillingService, private readonly la: LiveActivityService) {}

  @Get('me/entitlements') @UseGuards(AuthGuard)
  entitlements(@CurrentUser() u: User) { return this.billing.entitlements(u); }

  /** RevenueCat → Pitchside. Set the same secret as the webhook's Authorization header in RevenueCat. */
  @Post('billing/revenuecat') @HttpCode(200)
  revenuecat(@Headers('authorization') auth: string | undefined, @Body() body: { event?: RevenueCatEvent }) { return this.billing.webhook(auth, body); }

  @Post('me/dev/pro') @UseGuards(AuthGuard)
  devPro(@CurrentUser() u: User) { return this.billing.devGrant(u); }

  @Post('me/live-activities') @UseGuards(AuthGuard)
  registerActivity(@CurrentUser() u: User, @Body() b: { token?: unknown; kind?: unknown; fixtureId?: unknown }) { return this.la.register(u, b); }

  @Delete('me/live-activities/:token') @UseGuards(AuthGuard)
  endActivity(@CurrentUser() u: User, @Param('token') token: string) { return this.la.end(u, token); }

  @Put('fixtures/:id/live-card') @UseGuards(AuthGuard)
  pin(@CurrentUser() u: User, @Param('id') id: string, @Body() b: { on?: unknown }) { return this.la.pin(u, id, b?.on !== false); }
}
