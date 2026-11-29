import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import { env } from '../config/env';

async function run() {
  const caPath = env.DB_SSL_CA ?? env.DB_CA_CERT;
  const conn = await mysql.createConnection({
    host: env.DB_HOST,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    port: env.DB_PORT,
    multipleStatements: true,
    ...(env.DB_SSL
      ? {
          ssl: {
            rejectUnauthorized: true,
            ...(caPath ? { ca: fs.readFileSync(caPath) } : {}),
          },
        }
      : {}),
  });

  try {
    await conn.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    const [appliedRows] = await conn.query<Array<{ filename: string } & mysql.RowDataPacket>>(
      'SELECT filename FROM schema_migrations',
    );
    const applied = new Set(appliedRows.map((r) => r.filename));

    const migrationsDir = path.resolve(__dirname, '../../migrations');
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    for (const file of files) {
      if (applied.has(file)) {
        console.log(`SKIP: ${file} (already applied)`);
        continue;
      }
      const raw = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      if (raw.trim()) {
        await conn.query(raw);
      }
      await conn.query('INSERT INTO schema_migrations (filename) VALUES (?)', [file]);
      console.log(`APPLIED: ${file}`);
    }
  } finally {
    await conn.end();
  }
}

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
