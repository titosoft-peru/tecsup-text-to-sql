import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ClientKafka } from '@nestjs/microservices';
import { Redis } from 'ioredis';
import { KAFKA_TOPICS, SagaState } from '@app/common';
import {
  CmdQuestionReceivedDto, CmdSqlExecuteDto, CmdCacheStoreDto,
  EvtEmbeddingComputedDto, EvtCacheSearchedDto, EvtSemanticValidatedDto,
  EvtSqlModifiedDto, EvtSqlGeneratedDto, EvtSqlExecutedDto, EvtResponseHumanizedDto,
} from '@app/kafka-events';
import { SagaDecisionEngine } from './saga-decision.engine';

@Injectable()
export class SagaService implements OnModuleInit {
  private redis: Redis;

  constructor(
    @Inject('KAFKA_CLIENT') private readonly kafka: ClientKafka,
    private readonly decisionEngine: SagaDecisionEngine,
  ) {
    this.redis = new Redis({ host: process.env.REDIS_HOST, port: parseInt(process.env.REDIS_PORT ?? '6379') });
  }

  async onModuleInit() {
    await this.kafka.connect();
  }

  private async updateSagaState(correlationId: string, state: SagaState, extra: object = {}) {
    const key = `saga:${correlationId}`;
    const current = JSON.parse(await this.redis.get(key) ?? '{}');
    await this.redis.setex(key, parseInt(process.env.SAGA_TTL_SECONDS ?? '600'), JSON.stringify({ ...current, ...extra, state }));
  }

  async onQuestionReceived(evt: CmdQuestionReceivedDto) {
    await this.updateSagaState(evt.correlation_id, SagaState.COMPUTING_EMBEDDING, { request_id: evt.request_id, user_id: evt.user_id });
    this.kafka.emit(KAFKA_TOPICS.CMD_EMBEDDING_COMPUTE, evt);
  }

  async onEmbeddingComputed(evt: EvtEmbeddingComputedDto) {
    if (evt.user_role === 'vendedor') {
      await this.updateSagaState(evt.correlation_id, SagaState.GENERATING_SQL);
      this.kafka.emit(KAFKA_TOPICS.CMD_SQL_GENERATE, evt);
    } else {
      await this.updateSagaState(evt.correlation_id, SagaState.SEARCHING_CACHE);
      this.kafka.emit(KAFKA_TOPICS.CMD_CACHE_SEARCH, evt);
    }
  }

  async onCacheSearched(evt: EvtCacheSearchedDto) {
    const decision = this.decisionEngine.decideCacheResult(evt);

    if (decision === 'VALIDATE_SEMANTIC') {
      await this.updateSagaState(evt.correlation_id, SagaState.VALIDATING_SEMANTIC);
      this.kafka.emit(KAFKA_TOPICS.CMD_SEMANTIC_VALIDATE, {
        ...evt,
        cached_question: evt.hit.question,
        cached_sql: evt.hit.sql_query,
        similarity_score: evt.hit.score,
      });
    } else {
      await this.updateSagaState(evt.correlation_id, SagaState.GENERATING_SQL);
      this.kafka.emit(KAFKA_TOPICS.CMD_SQL_GENERATE, evt);
    }
  }

  async onSemanticValidated(evt: EvtSemanticValidatedDto) {
    if (evt.is_similar) {
      await this.updateSagaState(evt.correlation_id, SagaState.MODIFYING_SQL);
      this.kafka.emit(KAFKA_TOPICS.CMD_SQL_MODIFY, evt);
    } else {
      await this.updateSagaState(evt.correlation_id, SagaState.GENERATING_SQL);
      this.kafka.emit(KAFKA_TOPICS.CMD_SQL_GENERATE, evt);
    }
  }

  async onSqlReady(evt: EvtSqlModifiedDto | EvtSqlGeneratedDto, source: 'modified' | 'generated') {
    await this.updateSagaState(evt.correlation_id, SagaState.EXECUTING_SQL);
    const cmd: CmdSqlExecuteDto = {
      correlation_id: evt.correlation_id,
      request_id: evt.request_id,
      user_id: evt.user_id,
      user_role: evt.user_role,
      question: evt.question,
      sql_query: evt.sql_query,
      source,
      embedding: evt.embedding,
      timestamp: new Date().toISOString(),
    };
    this.kafka.emit(KAFKA_TOPICS.CMD_SQL_EXECUTE, cmd);
  }

  async onSqlExecuted(evt: EvtSqlExecutedDto) {
    await this.updateSagaState(evt.correlation_id, SagaState.HUMANIZING);
    this.kafka.emit(KAFKA_TOPICS.CMD_RESPONSE_HUMANIZE, evt);
  }

  async onResponseHumanized(evt: EvtResponseHumanizedDto) {
    await this.updateSagaState(evt.correlation_id, SagaState.COMPLETED);

    const resultTtl = parseInt(process.env.RESULT_TTL_SECONDS ?? '300');
    await this.redis.setex(`result:${evt.request_id}`, resultTtl, JSON.stringify({
      user_id: evt.user_id,
      question: evt.question,
      sql_query: evt.sql_query,
      source: evt.source,
      columns: evt.columns,
      rows: evt.rows,
      row_count: evt.row_count,
      execution_time_ms: evt.execution_time_ms,
      natural_language_response: evt.natural_language_response,
      completed_at: new Date().toISOString(),
    }));

    const storeCmd: CmdCacheStoreDto = {
      correlation_id: evt.correlation_id,
      question: evt.question,
      sql_query: evt.sql_query,
      embedding: evt.embedding,
      timestamp: new Date().toISOString(),
    };
    this.kafka.emit(KAFKA_TOPICS.CMD_CACHE_STORE, storeCmd);
  }

  async failSaga(correlationId: string, requestId: string, userId: string, error: string, userMessage?: string) {
    await this.updateSagaState(correlationId, SagaState.FAILED, { error });
    const resultTtl = parseInt(process.env.RESULT_TTL_SECONDS ?? '300');
    await this.redis.setex(`result:${requestId}`, resultTtl, JSON.stringify({
      user_id: userId,
      error,
      user_message: userMessage ?? 'No se pudo procesar tu consulta. Por favor intenta de nuevo.',
      failed_at: new Date().toISOString(),
    }));
  }
}
