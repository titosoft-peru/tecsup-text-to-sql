import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Redis } from 'ioredis';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  private redis: Redis;

  constructor() {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET,
      passReqToCallback: true,
    });
    this.redis = new Redis({ host: process.env.REDIS_HOST, port: parseInt(process.env.REDIS_PORT ?? '6379') });
  }

  async validate(_req: any, payload: any) {
    const blacklisted = await this.redis.get(`blacklist:${payload.jti}`);
    if (blacklisted) throw new UnauthorizedException('El token ha sido revocado');
    return { userId: payload.sub, email: payload.email, roles: payload.roles };
  }
}
