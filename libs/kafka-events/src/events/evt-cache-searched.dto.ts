export class CacheHit {
  question: string;
  sql_query: string;
  score: number;
}

export class EvtCacheSearchedDto {
  correlation_id: string;
  request_id: string;
  user_id: string;
  question: string;
  embedding: number[];
  hit: CacheHit | null;
  timestamp: string;
}
