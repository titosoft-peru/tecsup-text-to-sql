export class EvtSqlGeneratedDto {
  correlation_id: string;
  request_id: string;
  user_id: string;
  user_role: string;
  question: string;
  sql_query: string;
  explanation: string;
  confidence: number;
  embedding: number[];
  timestamp: string;
}
