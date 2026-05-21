import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { SagaController } from './saga.controller';
import { SagaService } from './saga.service';
import { SagaDecisionEngine } from './saga-decision.engine';

@Module({
  imports: [
    ClientsModule.register([{
      name: 'KAFKA_CLIENT',
      transport: Transport.KAFKA,
      options: {
        client: { brokers: [process.env.KAFKA_BROKER ?? 'kafka:9092'] },
        producer: { allowAutoTopicCreation: true },
      },
    }]),
  ],
  controllers: [SagaController],
  providers: [SagaService, SagaDecisionEngine],
})
export class SagaModule {}
