import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { TextToSqlController } from './text-to-sql/text-to-sql.controller';
import { TextToSqlService } from './text-to-sql/text-to-sql.service';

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
  controllers: [TextToSqlController],
  providers: [TextToSqlService],
})
export class AppModule {}
