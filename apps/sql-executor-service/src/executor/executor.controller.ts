import { Controller, Inject } from '@nestjs/common';
import { OnModuleInit } from '@nestjs/common';
import { ClientKafka, EventPattern, Payload } from '@nestjs/microservices';
import { KAFKA_TOPICS } from '@app/common';
import { CmdSqlExecuteDto } from '@app/kafka-events';
import { ExecutorService } from './executor.service';

@Controller()
export class ExecutorController implements OnModuleInit {
  constructor(
    private readonly executorService: ExecutorService,
    @Inject('KAFKA_CLIENT') private readonly kafka: ClientKafka,
  ) {}

  async onModuleInit() { await this.kafka.connect(); }

  @EventPattern(KAFKA_TOPICS.CMD_SQL_EXECUTE)
  async handle(@Payload() cmd: CmdSqlExecuteDto) {
    try {
      const result = await this.executorService.execute(cmd);
      this.kafka.emit(KAFKA_TOPICS.EVT_SQL_EXECUTED, {
        ...cmd,
        ...result,
        timestamp: new Date().toISOString(),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      const isForbidden = message.toLowerCase().includes('select');
      this.kafka.emit(KAFKA_TOPICS.EVT_SQL_EXECUTE_FAILED, {
        correlation_id: cmd.correlation_id,
        request_id: cmd.request_id,
        user_id: cmd.user_id,
        error: message,
        user_message: isForbidden
          ? 'Solo puedo responder preguntas sobre información existente. No es posible modificar ni eliminar datos.'
          : 'Ocurrió un error al consultar la información. Por favor intenta de nuevo.',
        timestamp: new Date().toISOString(),
      });
    }
  }
}
