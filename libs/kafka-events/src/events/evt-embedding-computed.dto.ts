export class EvtEmbeddingComputedDto {
  correlation_id: string;
  request_id: string;
  user_id: string;
  user_role: string;
  question: string;
  embedding: number[];
  timestamp: string;
}
