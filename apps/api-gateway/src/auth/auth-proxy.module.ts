import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { AuthProxyController } from './auth-proxy.controller';
import { JwtStrategy } from './jwt.strategy';

@Module({
  imports: [PassportModule],
  controllers: [AuthProxyController],
  providers: [JwtStrategy],
})
export class AuthProxyModule {}
