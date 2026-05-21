import { Controller } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import { KAFKA_TOPICS } from '@app/common';
import {
  CmdQuestionReceivedDto, EvtEmbeddingComputedDto, EvtCacheSearchedDto,
  EvtSemanticValidatedDto, EvtSqlModifiedDto, EvtSqlGeneratedDto, EvtSqlExecutedDto,
  EvtResponseHumanizedDto,
} from '@app/kafka-events';
import { SagaService } from './saga.service';

@Controller()
export class SagaController {
  constructor(private readonly sagaService: SagaService) {}

  @EventPattern(KAFKA_TOPICS.CMD_QUESTION_RECEIVED)
  async onQuestionReceived(@Payload() data: CmdQuestionReceivedDto) {
    await this.sagaService.onQuestionReceived(data);
  }

  @EventPattern(KAFKA_TOPICS.EVT_EMBEDDING_COMPUTED)
  async onEmbeddingComputed(@Payload() data: EvtEmbeddingComputedDto) {
    await this.sagaService.onEmbeddingComputed(data);
  }

  @EventPattern(KAFKA_TOPICS.EVT_CACHE_SEARCHED)
  async onCacheSearched(@Payload() data: EvtCacheSearchedDto) {
    await this.sagaService.onCacheSearched(data);
  }

  @EventPattern(KAFKA_TOPICS.EVT_SEMANTIC_VALIDATED)
  async onSemanticValidated(@Payload() data: EvtSemanticValidatedDto) {
    await this.sagaService.onSemanticValidated(data);
  }

  @EventPattern(KAFKA_TOPICS.EVT_SQL_MODIFIED)
  async onSqlModified(@Payload() data: EvtSqlModifiedDto) {
    await this.sagaService.onSqlReady(data, 'modified');
  }

  @EventPattern(KAFKA_TOPICS.EVT_SQL_GENERATED)
  async onSqlGenerated(@Payload() data: EvtSqlGeneratedDto) {
    await this.sagaService.onSqlReady(data, 'generated');
  }

  @EventPattern(KAFKA_TOPICS.EVT_SQL_EXECUTED)
  async onSqlExecuted(@Payload() data: EvtSqlExecutedDto) {
    await this.sagaService.onSqlExecuted(data);
  }

  @EventPattern(KAFKA_TOPICS.EVT_RESPONSE_HUMANIZED)
  async onResponseHumanized(@Payload() data: EvtResponseHumanizedDto) {
    await this.sagaService.onResponseHumanized(data);
  }

  @EventPattern(KAFKA_TOPICS.EVT_SQL_EXECUTE_FAILED)
  async onSqlExecuteFailed(@Payload() data: { correlation_id: string; request_id: string; user_id: string; error: string; user_message?: string }) {
    await this.sagaService.failSaga(data.correlation_id, data.request_id, data.user_id, data.error, data.user_message);
  }
}
