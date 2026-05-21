import { Body, Controller, Headers, HttpCode, HttpException, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';
import { Roles } from './roles.decorator';
import { Role } from '@app/common';

@Controller('auth')
export class AuthProxyController {
  private readonly authUrl = process.env.AUTH_SERVICE_URL ?? 'http://auth-service:8010';

  private async forward(path: string, body?: object, extraHeaders?: Record<string, string>) {
    const res = await fetch(`${this.authUrl}/auth/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...extraHeaders },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    if (!res.ok) throw new HttpException(data, res.status);
    return data;
  }

  @Post('register')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  register(@Body() body: any) {
    return this.forward('register', body);
  }

  @Post('login')
  @HttpCode(200)
  login(@Body() body: any) {
    return this.forward('login', body);
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() body: any) {
    return this.forward('refresh', body);
  }

  @Post('logout')
  @HttpCode(200)
  logout(@Body() body: any, @Headers('authorization') authorization: string) {
    return this.forward('logout', body, authorization ? { authorization } : {});
  }
}
