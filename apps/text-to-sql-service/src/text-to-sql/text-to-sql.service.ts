import { Injectable } from '@nestjs/common';
import Groq from 'groq-sdk';
import { CmdSqlGenerateDto, CmdResponseHumanizeDto } from '@app/kafka-events';

const DB_SCHEMA = `
Tables:
  customers(id UUID, first_name, last_name, email, state VARCHAR, status VARCHAR['active','inactive'], created_at TIMESTAMP)
  products(id UUID, name, description, category VARCHAR['Electronics','Furniture','Stationery','Appliances'], price NUMERIC, stock_quantity INT, created_at TIMESTAMP)
  orders(id UUID, customer_id UUID FK customers, vendedor_id UUID, order_date TIMESTAMP, status VARCHAR['pending','processing','completed'], total_amount NUMERIC)
  order_items(id UUID, order_id UUID FK orders, product_id UUID FK products, quantity INT, unit_price NUMERIC)

Aliases: customers→c, products→p, orders→o, order_items→oi`;

const FEW_SHOT_EXAMPLES = `
Ejemplos de preguntas y sus consultas SQL:

P: "¿Qué clientes activos hay en California?"
SQL: SELECT c.first_name, c.last_name, c.email FROM customers c WHERE c.state = 'California' AND c.status = 'active' ORDER BY c.last_name

P: "¿Cuántos pedidos ha realizado cada cliente?"
SQL: SELECT c.first_name, c.last_name, COUNT(o.id) AS total_pedidos, SUM(o.total_amount) AS total_gastado FROM customers c LEFT JOIN orders o ON o.customer_id = c.id GROUP BY c.id, c.first_name, c.last_name ORDER BY total_pedidos DESC

P: "¿Cuáles son los 3 productos más vendidos por cantidad?"
SQL: SELECT p.name, p.category, SUM(oi.quantity) AS total_vendido FROM order_items oi JOIN products p ON oi.product_id = p.id GROUP BY p.id, p.name, p.category ORDER BY total_vendido DESC LIMIT 3

P: "¿Cuáles son las órdenes pendientes con nombre del cliente y monto?"
SQL: SELECT o.id, c.first_name, c.last_name, o.order_date, o.total_amount FROM orders o JOIN customers c ON o.customer_id = c.id WHERE o.status = 'pending' ORDER BY o.order_date DESC

P: "¿Cuánto se ha vendido en total por categoría de producto?"
SQL: SELECT p.category, SUM(oi.quantity * oi.unit_price) AS total_ingresos, COUNT(DISTINCT o.id) AS total_ordenes FROM order_items oi JOIN products p ON oi.product_id = p.id JOIN orders o ON oi.order_id = o.id GROUP BY p.category ORDER BY total_ingresos DESC

P: "¿Qué productos compró cada cliente en sus órdenes completadas?"
SQL: SELECT c.first_name, c.last_name, p.name AS producto, oi.quantity, oi.unit_price FROM order_items oi JOIN orders o ON oi.order_id = o.id JOIN customers c ON o.customer_id = c.id JOIN products p ON oi.product_id = p.id WHERE o.status = 'completed' ORDER BY c.last_name, o.order_date`;

@Injectable()
export class TextToSqlService {
  private groq: Groq;
  private model: string;

  constructor() {
    this.groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
    this.model = process.env.GROQ_MODEL ?? 'meta-llama/llama-4-scout-17b-16e-instruct';
  }

  async humanize(cmd: CmdResponseHumanizeDto): Promise<string> {
    const preview = cmd.rows.slice(0, 20);
    const table = [cmd.columns.join(', '), ...preview.map(r => r.join(', '))].join('\n');
    const prompt = `El usuario hizo la siguiente pregunta en lenguaje natural: "${cmd.question}"
Se ejecutó la consulta SQL: ${cmd.sql_query}
El resultado fue (${cmd.row_count} filas):
${table}

Redacta una respuesta en español, clara y concisa, dirigida al usuario, explicando qué información se encontró. No menciones SQL, tablas ni tecnicismos. Si no hay resultados, indícalo amablemente.
Responde ÚNICAMENTE con el texto de la respuesta, sin comillas ni formato adicional.`;

    const response = await this.groq.chat.completions.create({
      model: this.model,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.4,
    });

    return response.choices[0].message.content?.trim() ?? 'No se pudo generar una respuesta en lenguaje natural.';
  }

  async generate(cmd: CmdSqlGenerateDto): Promise<{ sql_query: string; explanation: string; confidence: number }> {
    const vendedorFilter = cmd.user_role === 'vendedor'
      ? `- El usuario es un VENDEDOR. DEBES agregar obligatoriamente la condición "o.vendedor_id = '${cmd.user_id}'" en el WHERE de TODAS las consultas que involucren la tabla orders. Sin excepción.`
      : '';

    const prompt = `Eres un experto en PostgreSQL. Genera una consulta SQL de SOLO LECTURA para la pregunta indicada.

Reglas OBLIGATORIAS:
- SOLO puedes generar sentencias SELECT. Está terminantemente prohibido generar DELETE, UPDATE, INSERT, DROP, TRUNCATE, ALTER ni ninguna otra sentencia que modifique datos.
- Si la pregunta solicita modificar, eliminar o insertar datos, responde con confidence 0 y sql_query "SELECT 1".
- Usa siempre los alias de tabla definidos en el esquema (c, p, o, oi).
- Usa JOINs explícitos (JOIN ... ON ...) para relacionar tablas.
- Incluye GROUP BY en todas las columnas no agregadas cuando uses funciones de agregación.
- Ordena los resultados de forma relevante (ORDER BY).
${vendedorFilter}

Esquema:
${DB_SCHEMA}

${FEW_SHOT_EXAMPLES}

Ahora genera el SQL para esta pregunta: "${cmd.question}"

Responde ÚNICAMENTE con JSON válido: {"sql_query": "SELECT ...", "explanation": "string", "confidence": 0.0-1.0}`;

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
      return { sql_query: 'SELECT 1', explanation: 'No se pudo generar la consulta SQL', confidence: 0 };
    }
  }
}
