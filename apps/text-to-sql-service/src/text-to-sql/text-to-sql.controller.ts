import { Controller, Inject } from '@nestjs/common';
import { OnModuleInit } from '@nestjs/common';
import { ClientKafka, EventPattern, Payload } from '@nestjs/microservices';
import { KAFKA_TOPICS } from '@app/common';
import { CmdSqlGenerateDto, CmdResponseHumanizeDto } from '@app/kafka-events';
import { TextToSqlService } from './text-to-sql.service';

@Controller()
export class TextToSqlController implements OnModuleInit {
  constructor(
    private readonly textToSqlService: TextToSqlService,
    @Inject('KAFKA_CLIENT') private readonly kafka: ClientKafka,
  ) {}

  async onModuleInit() { await this.kafka.connect(); }

  @EventPattern(KAFKA_TOPICS.CMD_SQL_GENERATE)
  async onGenerate(@Payload() cmd: CmdSqlGenerateDto) {
    const result = await this.textToSqlService.generate(cmd);
    this.kafka.emit(KAFKA_TOPICS.EVT_SQL_GENERATED, {
      ...cmd,
      sql_query: result.sql_query,
      explanation: result.explanation,
      confidence: result.confidence,
      timestamp: new Date().toISOString(),
    });
  }

  @EventPattern(KAFKA_TOPICS.CMD_RESPONSE_HUMANIZE)
  async onHumanize(@Payload() cmd: CmdResponseHumanizeDto) {
    const natural_language_response = await this.textToSqlService.humanize(cmd);
    this.kafka.emit(KAFKA_TOPICS.EVT_RESPONSE_HUMANIZED, {
      ...cmd,
      natural_language_response,
      timestamp: new Date().toISOString(),
    });
  }
}
