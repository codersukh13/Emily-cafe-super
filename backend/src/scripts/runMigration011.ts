import fs from 'fs';
import path from 'path';
import { pool } from '../config/db';

async function run() {
  console.log('Starting Migration 011...');
  const sqlFile = path.join(__dirname, '../../migrations/011_multi_kot_kitchen_stations.sql');
  const sql = fs.readFileSync(sqlFile, 'utf8');

  // Strip single-line comments
  const cleanSql = sql.replace(/--.*$/gm, '');

  const statements = cleanSql
    .split(/;\s*[\r\n]+/)
    .map(s => s.trim())
    .filter(s => s.length > 0);

  const conn = await pool.getConnection();
  try {
    for (const statement of statements) {
      console.log('Executing statement:\n', statement.slice(0, 80) + '...');
      await conn.query(statement);
    }
    console.log('Migration 011 applied successfully!');
  } finally {
    conn.release();
    await pool.end();
  }
  process.exit(0);
}

run().catch(err => {
  console.error('Migration 011 failed:', err);
  process.exit(1);
});

