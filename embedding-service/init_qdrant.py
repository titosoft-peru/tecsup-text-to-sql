import os
from qdrant_client import QdrantClient
from qdrant_client.models import VectorParams, Distance

QDRANT_HOST = os.getenv('QDRANT_HOST', 'vector-db')
QDRANT_PORT = int(os.getenv('QDRANT_PORT', '6333'))
COLLECTION  = os.getenv('QDRANT_COLLECTION', 'semantic_cache')

client = QdrantClient(host=QDRANT_HOST, port=QDRANT_PORT)
collections = [c.name for c in client.get_collections().collections]

if COLLECTION not in collections:
    client.create_collection(
        collection_name=COLLECTION,
        vectors_config=VectorParams(size=768, distance=Distance.COSINE),
    )
    print(f'Colección "{COLLECTION}" creada exitosamente.')
else:
    print(f'La colección "{COLLECTION}" ya existe.')
