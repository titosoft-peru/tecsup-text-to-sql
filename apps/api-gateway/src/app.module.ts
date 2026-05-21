import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { GatewayModule } from './gateway/gateway.module';
import { AuthProxyModule } from './auth/auth-proxy.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([{
      ttl: parseInt(process.env.RATE_LIMIT_TTL ?? '60') * 1000,
      limit: parseInt(process.env.RATE_LIMIT_MAX ?? '30'),
    }]),
    GatewayModule,
    AuthProxyModule,
  ],
})
export class AppModule {}
