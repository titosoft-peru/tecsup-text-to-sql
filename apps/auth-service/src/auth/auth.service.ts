import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import { Redis } from 'ioredis';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { User } from '../users/user.entity';
import { RefreshToken } from '../users/refresh-token.entity';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  private redis: Redis;

  constructor(
    @InjectRepository(User) private usersRepo: Repository<User>,
    @InjectRepository(RefreshToken) private tokensRepo: Repository<RefreshToken>,
    private jwtService: JwtService,
  ) {
    this.redis = new Redis({ host: process.env.REDIS_HOST, port: parseInt(process.env.REDIS_PORT ?? '6379') });
  }

  async register(dto: RegisterDto) {
    const exists = await this.usersRepo.findOne({ where: { email: dto.email } });
    if (exists) throw new ConflictException('El correo electrónico ya está registrado');

    const userCount = await this.usersRepo.count();
    const roles = userCount === 0 ? ['admin'] : [dto.role ?? 'vendedor'];

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const user = this.usersRepo.create({ email: dto.email, passwordHash, fullName: dto.fullName, roles });
    await this.usersRepo.save(user);
    const tokens = await this.issueTokens(user);
    return { ...tokens, roles };
  }

  async login(dto: LoginDto) {
    const user = await this.usersRepo.findOne({ where: { email: dto.email, isActive: true } });
    if (!user || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Credenciales inválidas');
    }
    return this.issueTokens(user);
  }

  async refresh(refreshToken: string) {
    const record = await this.tokensRepo.findOne({
      where: { tokenHash: refreshToken, revoked: false },
      relations: ['user'],
    });
    if (!record || record.expiresAt < new Date()) throw new UnauthorizedException('Token de refresco inválido o expirado');

    record.revoked = true;
    await this.tokensRepo.save(record);
    return this.issueTokens(record.user);
  }

  async logout(jti: string, exp: number) {
    const ttl = exp - Math.floor(Date.now() / 1000);
    if (ttl > 0) await this.redis.setex(`blacklist:${jti}`, ttl, '1');
    return { message: 'Sesión cerrada correctamente' };
  }

  private async issueTokens(user: User) {
    const jti = uuidv4();
    const payload = { sub: user.id, email: user.email, roles: user.roles, jti };
    const accessToken = this.jwtService.sign(payload);
    const { exp } = this.jwtService.decode(accessToken) as { exp: number };
    const tokenTtl = Math.max(exp - Math.floor(Date.now() / 1000), 1);

    // Invalidar el token de acceso anterior al emitir uno nuevo
    const prevJti = await this.redis.get(`current_jti:${user.id}`);
    if (prevJti) {
      await this.redis.setex(`blacklist:${prevJti}`, tokenTtl, '1');
    }

    // Registrar el nuevo JTI como el activo para este usuario
    await this.redis.setex(`current_jti:${user.id}`, tokenTtl + 60, jti);

    const refreshToken = uuidv4();
    const tokenHash = await bcrypt.hash(refreshToken, 10);
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    const record = this.tokensRepo.create({ user, tokenHash, expiresAt });
    await this.tokensRepo.save(record);

    return { access_token: accessToken, refresh_token: refreshToken, token_type: 'Bearer', expires_in: 3600 };
  }
}
