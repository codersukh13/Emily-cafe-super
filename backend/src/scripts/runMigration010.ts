import fs from 'fs';
import path from 'path';
import { pool } from '../config/db';

async function run() {
  console.log('Starting Migration 010...');
  const sqlFile = path.join(__dirname, '../../migrations/010_settings_notifications_audit_integrations.sql');
  const sql = fs.readFileSync(sqlFile, 'utf8');

  // Strip single-line comments
  const cleanSql = sql.replace(/--.*$/gm, '');

  const statements = cleanSql
    .split(/;\s*[\r\n]+/)
    .map(s => s.trim())
    .filter(s => s.length > 0);

  for (const statement of statements) {
    console.log('Executing statement:\n', statement.slice(0, 80) + '...');
    await pool.query(statement);
  }

  console.log('Migration 010 applied successfully!');
  await pool.end();
  process.exit(0);
}

run().catch(err => {
  console.error('Migration 010 failed:', err);
  process.exit(1);
});
