import { Controller, Inject } from '@nestjs/common';
import { OnModuleInit } from '@nestjs/common';
import { ClientKafka, EventPattern, Payload } from '@nestjs/microservices';
import { KAFKA_TOPICS } from '@app/common';
import { CmdSqlModifyDto } from '@app/kafka-events';
import { SqlModService } from './sql-mod.service';

@Controller()
export class SqlModController implements OnModuleInit {
  constructor(
    private readonly sqlModService: SqlModService,
    @Inject('KAFKA_CLIENT') private readonly kafka: ClientKafka,
  ) {}

  async onModuleInit() { await this.kafka.connect(); }

  @EventPattern(KAFKA_TOPICS.CMD_SQL_MODIFY)
  async handle(@Payload() cmd: CmdSqlModifyDto) {
    const result = await this.sqlModService.modify(cmd);
    this.kafka.emit(KAFKA_TOPICS.EVT_SQL_MODIFIED, {
      ...cmd,
      sql_query: result.sql_query,
      explanation: result.explanation,
      timestamp: new Date().toISOString(),
    });
  }
}
