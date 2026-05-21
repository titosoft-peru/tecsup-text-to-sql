export class CmdSemanticValidateDto {
  correlation_id: string;
  request_id: string;
  user_id: string;
  question: string;
  cached_question: string;
  cached_sql: string;
  similarity_score: number;
  embedding: number[];
  timestamp: string;
}
