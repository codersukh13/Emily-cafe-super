import fs from 'fs';
import path from 'path';
import { pool } from '../config/db';

async function restore() {
  const args = process.argv.slice(2);
  let backupFile = args[0];

  if (!backupFile) {
    const backupsDir = path.resolve(__dirname, '../../backups');
    if (!fs.existsSync(backupsDir)) {
      throw new Error(`No backup directory found at ${backupsDir}`);
    }
    const files = fs.readdirSync(backupsDir).filter((f) => f.endsWith('.sql')).sort().reverse();
    if (files.length === 0) {
      throw new Error(`No .sql backup files found in ${backupsDir}`);
    }
    backupFile = path.join(backupsDir, files[0]);
    console.log(`No file argument specified. Defaulting to most recent backup:\n${backupFile}`);
  } else if (!path.isAbsolute(backupFile)) {
    backupFile = path.resolve(process.cwd(), backupFile);
  }

  if (!fs.existsSync(backupFile)) {
    throw new Error(`Backup file not found at: ${backupFile}`);
  }

  console.log(`Starting database restoration from: ${backupFile}...`);
  const sqlContent = fs.readFileSync(backupFile, 'utf8');

  // Strip single-line comments
  const cleanSql = sqlContent.replace(/^--.*$/gm, '');

  const statements = cleanSql
    .split(/;\s*[\r\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  console.log(`Executing ${statements.length} SQL statements...`);

  const conn = await pool.getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    let count = 0;
    for (const stmt of statements) {
      if (!stmt.trim()) continue;
      await conn.query(stmt);
      count++;
      if (count % 20 === 0 || count === statements.length) {
        console.log(`Executed ${count}/${statements.length} statements...`);
      }
    }
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    console.log(`\nRestore completed successfully! Executed ${count} statements.`);
  } finally {
    conn.release();
    await pool.end();
  }
}

restore()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Database restore failed:', err.message);
    process.exit(1);
  });

