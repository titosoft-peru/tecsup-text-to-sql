import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
    transport: Transport.KAFKA,
    options: {
      client: { brokers: [process.env.KAFKA_BROKER ?? 'kafka:9092'] },
      consumer: { groupId: 'semantic-validation-group' },
    },
  });
  await app.listen();
  console.log('Servicio de Validación Semántica escuchando en Kafka');
}
bootstrap();
