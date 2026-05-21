export class CmdSqlExecuteDto {
  correlation_id: string;
  request_id: string;
  user_id: string;
  user_role: string;
  question: string;
  sql_query: string;
  source: 'cache' | 'modified' | 'generated';
  embedding: number[];
  timestamp: string;
}
