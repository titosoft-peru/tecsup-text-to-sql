import { Inject, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { ClientKafka } from '@nestjs/microservices';
import { Redis } from 'ioredis';
import { v4 as uuidv4 } from 'uuid';
import { KAFKA_TOPICS } from '@app/common';
import { CmdQuestionReceivedDto } from '@app/kafka-events';

@Injectable()
export class GatewayService implements OnModuleInit {
  private redis: Redis;

  constructor(@Inject('KAFKA_CLIENT') private readonly kafka: ClientKafka) {
    this.redis = new Redis({
      host: process.env.REDIS_HOST ?? 'redis',
      port: parseInt(process.env.REDIS_PORT ?? '6379'),
    });
  }

  async onModuleInit() {
    await this.kafka.connect();
  }

  async submitQuestion(question: string, userId: string, userRole: string) {
    const correlationId = uuidv4();
    const requestId     = uuidv4();

    const cmd: CmdQuestionReceivedDto = {
      correlation_id: correlationId,
      request_id: requestId,
      user_id: userId,
      user_role: userRole,
      question,
      timestamp: new Date().toISOString(),
    };

    await this.redis.setex(
      `saga:${correlationId}`,
      parseInt(process.env.SAGA_TTL_SECONDS ?? '600'),
      JSON.stringify({ state: 'RECEIVED', request_id: requestId, user_id: userId }),
    );

    this.kafka.emit(KAFKA_TOPICS.CMD_QUESTION_RECEIVED, cmd);

    // Responde inmediatamente — Flutter guarda el request_id y hace polling a GET /result/:id
    return {
      request_id: requestId,
      status: 'processing',
    };
  }

  async getResult(requestId: string, userId: string) {
    const raw = await this.redis.get(`result:${requestId}`);
    if (!raw) {
      return { request_id: requestId, status: 'processing' };
    }

    const result = JSON.parse(raw);
    if (result.user_id !== userId) throw new NotFoundException();

    if (result.error) {
      return {
        request_id: requestId,
        status: 'failed',
        message: result.user_message,
      };
    }

    return {
      request_id: requestId,
      status: 'completed',
      data: {
        question: result.question,
        natural_language_response: result.natural_language_response,
        source: result.source,
        row_count: result.row_count,
        execution_time_ms: result.execution_time_ms,
        columns: result.columns,
        rows: result.rows,
      },
    };
  }
}
