export class EvtResponseHumanizedDto {
  correlation_id: string;
  request_id: string;
  user_id: string;
  question: string;
  sql_query: string;
  source: 'cache' | 'modified' | 'generated';
  embedding: number[];
  columns: string[];
  rows: any[][];
  row_count: number;
  execution_time_ms: number;
  natural_language_response: string;
  timestamp: string;
}
