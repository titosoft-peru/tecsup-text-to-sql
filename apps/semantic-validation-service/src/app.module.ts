import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { ValidationController } from './validation/validation.controller';
import { ValidationService } from './validation/validation.service';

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
  controllers: [ValidationController],
  providers: [ValidationService],
})
export class AppModule {}
