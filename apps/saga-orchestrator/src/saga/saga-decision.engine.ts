import { Injectable } from '@nestjs/common';
import { EvtCacheSearchedDto } from '@app/kafka-events';

export type CacheDecision = 'VALIDATE_SEMANTIC' | 'GENERATE_SQL';

@Injectable()
export class SagaDecisionEngine {
  private readonly threshold: number;

  constructor() {
    this.threshold = parseFloat(process.env.SIMILARITY_THRESHOLD ?? '0.85');
  }

  decideCacheResult(evt: EvtCacheSearchedDto): CacheDecision {
    if (evt.hit && evt.hit.score >= this.threshold) {
      return 'VALIDATE_SEMANTIC';
    }
    return 'GENERATE_SQL';
  }
}
