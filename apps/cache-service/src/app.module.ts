import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { CacheController } from './cache/cache.controller';
import { CacheService } from './cache/cache.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ClientsModule.register([{
      name: 'KAFKA_CLIENT',
      transport: Transport.KAFKA,
      options: {
        client: { brokers: [process.env.KAFKA_BROKER ?? 'kafka:9092'] },
        producer: { allowAutoTopicCreation: true },
      },
    }]),
  ],
  controllers: [CacheController],
  providers: [CacheService],
})
export class AppModule {}
