export class CmdCacheStoreDto {
  correlation_id: string;
  question: string;
  sql_query: string;
  embedding: number[];
  timestamp: string;
}
