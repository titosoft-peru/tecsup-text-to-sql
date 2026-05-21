import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Role } from '@app/common';
import { GatewayService } from './gateway.service';
import { ProcessQuestionDto } from './dto/process-question.dto';

@Controller()
export class GatewayController {
  constructor(private readonly gatewayService: GatewayService) {}

  @Post('process')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.GERENTE, Role.VENDEDOR)
  @Throttle({ default: { ttl: 60000, limit: 30 } })
  async submitQuestion(@Body() dto: ProcessQuestionDto, @Req() req: any) {
    return this.gatewayService.submitQuestion(dto.question, req.user.userId, req.user.roles[0]);
  }

  @Get('result/:requestId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.GERENTE, Role.VENDEDOR)
  async getResult(@Param('requestId') requestId: string, @Req() req: any) {
    return this.gatewayService.getResult(requestId, req.user.userId);
  }

  @Get('health')
  health() {
    return { status: 'ok', service: 'api-gateway', timestamp: new Date().toISOString() };
  }
}
