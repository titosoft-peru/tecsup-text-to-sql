export class CmdSqlModifyDto {
  correlation_id: string;
  request_id: string;
  user_id: string;
  user_role: string;
  question: string;
  cached_question: string;
  cached_sql: string;
  embedding: number[];
  timestamp: string;
}
