import { Injectable } from '@nestjs/common';
import Groq from 'groq-sdk';
import { CmdSemanticValidateDto } from '@app/kafka-events';

@Injectable()
export class ValidationService {
  private groq: Groq;
  private model: string;

  constructor() {
    this.groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
    this.model = process.env.GROQ_MODEL ?? 'meta-llama/llama-4-scout-17b-16e-instruct';
  }

  async validate(cmd: CmdSemanticValidateDto): Promise<{ is_similar: boolean; confidence: number; explanation: string }> {
    const prompt = `Eres un experto en similitud semántica. Analiza si estas dos preguntas solicitan los mismos datos.

Pregunta 1 (en caché): "${cmd.cached_question}"
Pregunta 2 (nueva): "${cmd.question}"

Responde ÚNICAMENTE con JSON válido: {"is_similar": boolean, "confidence": 0.0-1.0, "explanation": "string"}`;

    const response = await this.groq.chat.completions.create({
      model: this.model,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.1,
    });

    try {
      const text = response.choices[0].message.content.trim();
      const match = text.match(/\{[\s\S]*\}/);
      return JSON.parse(match ? match[0] : text);
    } catch {
      return { is_similar: false, confidence: 0, explanation: 'No se pudo interpretar la respuesta del modelo' };
    }
  }
}
