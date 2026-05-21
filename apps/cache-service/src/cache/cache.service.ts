import { Injectable, OnModuleInit } from '@nestjs/common';
import { QdrantClient } from '@qdrant/js-client-rest';
import { CmdCacheSearchDto, CmdCacheStoreDto, CacheHit } from '@app/kafka-events';

@Injectable()
export class CacheService implements OnModuleInit {
  private qdrant: QdrantClient;
  private collection: string;

  constructor() {
    this.qdrant = new QdrantClient({
      host: process.env.QDRANT_HOST ?? 'vector-db',
      port: parseInt(process.env.QDRANT_PORT ?? '6333'),
    });
    this.collection = process.env.QDRANT_COLLECTION ?? 'semantic_cache';
  }

  async onModuleInit() {
    const collections = await this.qdrant.getCollections();
    const exists = collections.collections.some(c => c.name === this.collection);
    if (!exists) {
      await this.qdrant.createCollection(this.collection, {
        vectors: { size: 768, distance: 'Cosine' },
      });
    }
  }

  async search(cmd: CmdCacheSearchDto): Promise<CacheHit | null> {
    const results = await this.qdrant.search(this.collection, {
      vector: cmd.embedding,
      limit: 1,
      score_threshold: 0.7,
      with_payload: true,
    });

    if (!results.length) return null;

    const top = results[0];
    return {
      question: top.payload.question as string,
      sql_query: top.payload.sql_query as string,
      score: top.score,
    };
  }

  async store(cmd: CmdCacheStoreDto): Promise<void> {
    await this.qdrant.upsert(this.collection, {
      wait: false,
      points: [{
        id: Date.now(),
        vector: cmd.embedding,
        payload: { question: cmd.question, sql_query: cmd.sql_query },
      }],
    });
  }
}
