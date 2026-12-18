import { Body, Controller, Delete, Get, HttpCode, Ip, Post, UseGuards } from '@nestjs/common';
import type { User } from '@prisma/client';
import { AuthService } from './auth.service';
import { AuthGuard, CurrentToken, CurrentUser, OptionalAuthGuard } from './auth.guard';

@Controller('v1/auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Which sign-in methods this server has configured. */
  @Get('providers') providers() { return this.auth.providers; }

  /** First launch: a guest account so follows and push work before sign-up. */
  @Post('anonymous') anonymous(@Body() body: Record<string, unknown>) { return this.auth.anonymous(body ?? {}); }

  @Post('register') @UseGuards(OptionalAuthGuard)
  register(@Body() body: Record<string, unknown>, @CurrentUser() user: User | null, @Ip() ip: string) { return this.auth.register(body ?? {}, user, ip); }

  @Post('login') @HttpCode(200) @UseGuards(OptionalAuthGuard)
  login(@Body() body: Record<string, unknown>, @CurrentUser() user: User | null, @Ip() ip: string) { return this.auth.login(body ?? {}, user, ip); }

  @Post('apple') @HttpCode(200) @UseGuards(OptionalAuthGuard)
  apple(@Body() body: Record<string, unknown>, @CurrentUser() user: User | null) { return this.auth.withApple(body ?? {}, user); }

  @Post('google') @HttpCode(200) @UseGuards(OptionalAuthGuard)
  google(@Body() body: Record<string, unknown>, @CurrentUser() user: User | null) { return this.auth.withGoogle(body ?? {}, user); }

  @Post('logout') @HttpCode(204) @UseGuards(AuthGuard)
  async logout(@CurrentToken() token: string) { await this.auth.logout(token); }

  @Post('password') @HttpCode(204) @UseGuards(AuthGuard)
  async password(@CurrentUser() user: User, @Body() body: Record<string, unknown>) { await this.auth.changePassword(user, body ?? {}); }

  @Delete('account') @HttpCode(204) @UseGuards(AuthGuard)
  async remove(@CurrentUser() user: User) { await this.auth.deleteAccount(user); }
}
