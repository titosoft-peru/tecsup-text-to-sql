import { Controller, Inject } from '@nestjs/common';
import { OnModuleInit } from '@nestjs/common';
import { ClientKafka, EventPattern, Payload } from '@nestjs/microservices';
import { KAFKA_TOPICS } from '@app/common';
import { CmdCacheSearchDto, CmdCacheStoreDto } from '@app/kafka-events';
import { CacheService } from './cache.service';

@Controller()
export class CacheController implements OnModuleInit {
  constructor(
    private readonly cacheService: CacheService,
    @Inject('KAFKA_CLIENT') private readonly kafka: ClientKafka,
  ) {}

  async onModuleInit() { await this.kafka.connect(); }

  @EventPattern(KAFKA_TOPICS.CMD_CACHE_SEARCH)
  async handleSearch(@Payload() cmd: CmdCacheSearchDto) {
    const hit = await this.cacheService.search(cmd);
    this.kafka.emit(KAFKA_TOPICS.EVT_CACHE_SEARCHED, {
      ...cmd,
      hit,
      timestamp: new Date().toISOString(),
    });
  }

  @EventPattern(KAFKA_TOPICS.CMD_CACHE_STORE)
  async handleStore(@Payload() cmd: CmdCacheStoreDto) {
    await this.cacheService.store(cmd);
  }
}
