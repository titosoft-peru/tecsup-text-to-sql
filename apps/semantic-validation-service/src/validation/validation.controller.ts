import { Controller, Inject } from '@nestjs/common';
import { OnModuleInit } from '@nestjs/common';
import { ClientKafka, EventPattern, Payload } from '@nestjs/microservices';
import { KAFKA_TOPICS } from '@app/common';
import { CmdSemanticValidateDto } from '@app/kafka-events';
import { ValidationService } from './validation.service';

@Controller()
export class ValidationController implements OnModuleInit {
  constructor(
    private readonly validationService: ValidationService,
    @Inject('KAFKA_CLIENT') private readonly kafka: ClientKafka,
  ) {}

  async onModuleInit() { await this.kafka.connect(); }

  @EventPattern(KAFKA_TOPICS.CMD_SEMANTIC_VALIDATE)
  async handle(@Payload() cmd: CmdSemanticValidateDto) {
    const result = await this.validationService.validate(cmd);
    this.kafka.emit(KAFKA_TOPICS.EVT_SEMANTIC_VALIDATED, {
      ...cmd,
      ...result,
      timestamp: new Date().toISOString(),
    });
  }
}
