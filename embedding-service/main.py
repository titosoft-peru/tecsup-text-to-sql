import json
import os
import logging
from confluent_kafka import Consumer, Producer, KafkaError
from sentence_transformers import SentenceTransformer
from qdrant_client import QdrantClient
from qdrant_client.models import PointStruct
from dotenv import load_dotenv

load_dotenv()
logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(message)s')
log = logging.getLogger(__name__)

KAFKA_BROKER     = os.getenv('KAFKA_BROKER', 'kafka:9092')
QDRANT_HOST      = os.getenv('QDRANT_HOST', 'vector-db')
QDRANT_PORT      = int(os.getenv('QDRANT_PORT', '6333'))
QDRANT_COLLECTION = os.getenv('QDRANT_COLLECTION', 'semantic_cache')

CMD_EMBEDDING_COMPUTE = 'cmd.embedding.compute'
EVT_EMBEDDING_COMPUTED = 'evt.embedding.computed'

model = SentenceTransformer('all-mpnet-base-v2')
qdrant = QdrantClient(host=QDRANT_HOST, port=QDRANT_PORT)

consumer = Consumer({
    'bootstrap.servers': KAFKA_BROKER,
    'group.id': 'embedding-service-group',
    'auto.offset.reset': 'earliest',
    'enable.auto.commit': True,
    'allow.auto.create.topics': True,
})

producer = Producer({'bootstrap.servers': KAFKA_BROKER})

def delivery_report(err, msg):
    if err:
        log.error(f'Error al entregar mensaje: {err}')

def compute_embedding(text: str) -> list:
    return model.encode(text).tolist()

def process_message(data: dict):
    correlation_id = data.get('correlation_id')
    question = data.get('question', '')

    log.info(f'Calculando embedding para correlation_id={correlation_id}')
    embedding = compute_embedding(question)

    event = {**data, 'embedding': embedding, 'timestamp': __import__('datetime').datetime.utcnow().isoformat()}
    producer.produce(
        EVT_EMBEDDING_COMPUTED,
        key=correlation_id,
        value=json.dumps(event),
        callback=delivery_report,
    )
    producer.flush()
    log.info(f'Publicado evt.embedding.computed para correlation_id={correlation_id}')

def main():
    consumer.subscribe([CMD_EMBEDDING_COMPUTE])
    log.info(f'Servicio de Embeddings escuchando en {CMD_EMBEDDING_COMPUTE}')

    try:
        while True:
            msg = consumer.poll(timeout=1.0)
            if msg is None:
                continue
            if msg.error():
                if msg.error().code() != KafkaError._PARTITION_EOF:
                    log.error(f'Error en el consumidor Kafka: {msg.error()}')
                continue
            try:
                data = json.loads(msg.value().decode('utf-8'))
                process_message(data)
            except Exception as e:
                log.error(f'Error al procesar mensaje: {e}')
    except KeyboardInterrupt:
        log.info('Cerrando el servicio de embeddings...')
    finally:
        consumer.close()

if __name__ == '__main__':
    main()
