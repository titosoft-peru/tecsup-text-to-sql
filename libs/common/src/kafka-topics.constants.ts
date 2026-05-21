export const KAFKA_TOPICS = {
  // Comandos (orquestador → servicios)
  CMD_QUESTION_RECEIVED: 'cmd.question.received',
  CMD_EMBEDDING_COMPUTE: 'cmd.embedding.compute',
  CMD_CACHE_SEARCH: 'cmd.cache.search',
  CMD_SEMANTIC_VALIDATE: 'cmd.semantic.validate',
  CMD_SQL_MODIFY: 'cmd.sql.modify',
  CMD_SQL_GENERATE: 'cmd.sql.generate',
  CMD_SQL_EXECUTE: 'cmd.sql.execute',
  CMD_CACHE_STORE: 'cmd.cache.store',
  CMD_RESPONSE_HUMANIZE: 'cmd.response.humanize',

  // Eventos (servicios → orquestador)
  EVT_EMBEDDING_COMPUTED: 'evt.embedding.computed',
  EVT_CACHE_SEARCHED: 'evt.cache.searched',
  EVT_SEMANTIC_VALIDATED: 'evt.semantic.validated',
  EVT_SQL_MODIFIED: 'evt.sql.modified',
  EVT_SQL_GENERATED: 'evt.sql.generated',
  EVT_SQL_EXECUTED: 'evt.sql.executed',
  EVT_RESPONSE_HUMANIZED: 'evt.response.humanized',

  EVT_SQL_EXECUTE_FAILED: 'evt.sql.execute.failed',

  // Colas de mensajes fallidos (DLQ)
  DLQ_EMBEDDING: 'dlq.cmd.embedding.compute',
  DLQ_SEMANTIC_VALIDATE: 'dlq.cmd.semantic.validate',
  DLQ_SQL_GENERATE: 'dlq.cmd.sql.generate',
  DLQ_SQL_EXECUTE: 'dlq.cmd.sql.execute',
} as const;
