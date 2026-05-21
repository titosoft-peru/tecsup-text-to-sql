export class CmdSqlGenerateDto {
  correlation_id: string;
  request_id: string;
  user_id: string;
  user_role: string;
  question: string;
  embedding: number[];
  timestamp: string;
}
