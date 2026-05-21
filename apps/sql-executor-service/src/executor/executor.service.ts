import { Injectable, OnModuleDestroy, OnModuleInit, ForbiddenException } from '@nestjs/common';
import { Pool } from 'pg';
import { CmdSqlExecuteDto } from '@app/kafka-events';

const FORBIDDEN_PATTERN = /^\s*(delete|update|insert|drop|truncate|alter|create|replace|merge|grant|revoke|call|exec|execute)\b/i;

@Injectable()
export class ExecutorService implements OnModuleInit, OnModuleDestroy {
  private pool: Pool;

  onModuleInit() {
    this.pool = new Pool({
      host: process.env.POSTGRES_HOST,
      port: parseInt(process.env.POSTGRES_PORT ?? '5432'),
      user: process.env.POSTGRES_USER,
      password: process.env.POSTGRES_PASSWORD,
      database: process.env.POSTGRES_DB,
      max: 10,
    });
  }

  async onModuleDestroy() { await this.pool.end(); }

  async execute(cmd: CmdSqlExecuteDto) {
    if (FORBIDDEN_PATTERN.test(cmd.sql_query)) {
      throw new ForbiddenException('Solo se permiten consultas SELECT. La operación fue rechazada por seguridad.');
    }

    if (cmd.user_role === 'vendedor' && !cmd.sql_query.includes(`vendedor_id = '${cmd.user_id}'`)) {
      throw new ForbiddenException('Como vendedor, solo puedes consultar tus propias ventas.');
    }

    const start = Date.now();
    const client = await this.pool.connect();
    try {
      const result = await client.query(cmd.sql_query);
      const columns = result.fields.map(f => f.name);
      const rows = result.rows.map(row => columns.map(col => row[col]));
      return {
        columns,
        rows,
        row_count: result.rowCount ?? rows.length,
        execution_time_ms: Date.now() - start,
      };
    } finally {
      client.release();
    }
  }
}
