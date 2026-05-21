import { Injectable } from '@nestjs/common';
import Groq from 'groq-sdk';
import { CmdSqlModifyDto } from '@app/kafka-events';

const DB_SCHEMA = `
customers(id UUID, first_name, last_name, email, state VARCHAR, status VARCHAR['active','inactive'], created_at TIMESTAMP) alias: c
products(id UUID, name, description, category VARCHAR['Electronics','Furniture','Stationery','Appliances'], price NUMERIC, stock_quantity INT) alias: p
orders(id UUID, customer_id UUID FK customers, vendedor_id UUID, order_date TIMESTAMP, status VARCHAR['pending','processing','completed'], total_amount NUMERIC) alias: o
order_items(id UUID, order_id UUID FK orders, product_id UUID FK products, quantity INT, unit_price NUMERIC) alias: oi`;

const FEW_SHOT_MOD_EXAMPLES = `
Ejemplos de modificación de consultas:

Pregunta original: "¿Cuántos pedidos ha realizado cada cliente?"
SQL original: SELECT c.first_name, c.last_name, COUNT(o.id) AS total_pedidos FROM customers c LEFT JOIN orders o ON o.customer_id = c.id GROUP BY c.id, c.first_name, c.last_name ORDER BY total_pedidos DESC
Nueva pregunta: "¿Cuántos pedidos completados ha realizado cada cliente?"
SQL modificado: SELECT c.first_name, c.last_name, COUNT(o.id) AS total_pedidos FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.status = 'completed' GROUP BY c.id, c.first_name, c.last_name ORDER BY total_pedidos DESC

Pregunta original: "¿Cuáles son los 3 productos más vendidos por cantidad?"
SQL original: SELECT p.name, p.category, SUM(oi.quantity) AS total_vendido FROM order_items oi JOIN products p ON oi.product_id = p.id GROUP BY p.id, p.name, p.category ORDER BY total_vendido DESC LIMIT 3
Nueva pregunta: "¿Cuáles son los 5 productos más vendidos por ingresos?"
SQL modificado: SELECT p.name, p.category, SUM(oi.quantity * oi.unit_price) AS total_ingresos FROM order_items oi JOIN products p ON oi.product_id = p.id GROUP BY p.id, p.name, p.category ORDER BY total_ingresos DESC LIMIT 5`;

@Injectable()
export class SqlModService {
  private groq: Groq;
  private model: string;

  constructor() {
    this.groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
    this.model = process.env.GROQ_MODEL ?? 'meta-llama/llama-4-scout-17b-16e-instruct';
  }

  async modify(cmd: CmdSqlModifyDto): Promise<{ sql_query: string; explanation: string }> {
    const prompt = `Eres un experto en PostgreSQL. Modifica la consulta SQL para responder la nueva pregunta.

Reglas OBLIGATORIAS:
- SOLO puedes generar sentencias SELECT. Está terminantemente prohibido generar DELETE, UPDATE, INSERT, DROP, TRUNCATE, ALTER ni ninguna otra sentencia que modifique datos.
- Si la nueva pregunta solicita modificar, eliminar o insertar datos, devuelve el SQL original sin cambios.
- Mantén siempre los alias de tabla (c, p, o, oi) y los JOINs del SQL original.
- Si la nueva pregunta requiere una tabla adicional, agrégala con JOIN.

Esquema:
${DB_SCHEMA}

${FEW_SHOT_MOD_EXAMPLES}

Ahora modifica el siguiente SQL:
Pregunta original: "${cmd.cached_question}"
SQL original: ${cmd.cached_sql}
Nueva pregunta: "${cmd.question}"

Responde ÚNICAMENTE con JSON válido: {"sql_query": "SELECT ...", "explanation": "string"}`;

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
      return { sql_query: cmd.cached_sql, explanation: 'Se usó el SQL original (falló el parseo)' };
    }
  }
}
