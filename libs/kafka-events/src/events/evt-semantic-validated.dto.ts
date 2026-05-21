export class EvtSemanticValidatedDto {
  correlation_id: string;
  request_id: string;
  user_id: string;
  question: string;
  cached_question: string;
  cached_sql: string;
  embedding: number[];
  is_similar: boolean;
  confidence: number;
  explanation: string;
  timestamp: string;
}
