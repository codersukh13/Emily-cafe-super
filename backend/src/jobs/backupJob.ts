import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { exec } from 'child_process';
import util from 'util';
import cron from 'node-cron';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';
import { env } from '../config/env';

const execPromise = util.promisify(exec);
const BACKUPS_DIR = path.resolve(__dirname, '../../backups');

export interface BackupResult {
  id: string;
  filename: string;
  filePath: string;
  fileSizeBytes: number;
  status: 'COMPLETED' | 'FAILED';
  createdAt: string;
  errorMessage?: string | null;
}

/**
 * Ensures the backup directory exists.
 */
function ensureBackupDir() {
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
}

/**
 * Node-based fallback dumper that generates a complete SQL dump of schema and data.
 */
async function generateNodeSqlDump(targetPath: string): Promise<number> {
  const writeStream = fs.createWriteStream(targetPath, { encoding: 'utf8' });

  writeStream.write(`-- Emily Cafe Database Backup\n`);
  writeStream.write(`-- Generated at: ${new Date().toISOString()}\n`);
  writeStream.write(`SET FOREIGN_KEY_CHECKS = 0;\n\n`);

  const [tables] = await pool.query<RowDataPacket[]>("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'");

  for (const tableRow of tables) {
    const tableName = Object.values(tableRow)[0] as string;

    // Get Create Table statement
    const [createResult] = await pool.query<RowDataPacket[]>(`SHOW CREATE TABLE \`${tableName}\``);
    const createSql = createResult[0]?.['Create Table'] || '';

    writeStream.write(`-- Table structure for table \`${tableName}\`\n`);
    writeStream.write(`DROP TABLE IF EXISTS \`${tableName}\`;\n`);
    writeStream.write(`${createSql};\n\n`);

    // Dump Data
    const [rows] = await pool.query<RowDataPacket[]>(`SELECT * FROM \`${tableName}\``);
    if (rows.length > 0) {
      writeStream.write(`-- Dumping data for table \`${tableName}\` (${rows.length} rows)\n`);
      const chunkSize = 200;
      for (let i = 0; i < rows.length; i += chunkSize) {
        const chunk = rows.slice(i, i + chunkSize);
        const columns = Object.keys(chunk[0]).map((col) => `\`${col}\``).join(', ');
        const valuesList = chunk
          .map((row) => {
            const values = Object.values(row).map((val) => {
              if (val === null || val === undefined) return 'NULL';
              if (typeof val === 'number' || typeof val === 'boolean') return String(val);
              if (val instanceof Date) return `'${val.toISOString().slice(0, 19).replace('T', ' ')}'`;
              if (typeof val === 'object') return `'${JSON.stringify(val).replace(/'/g, "\\'")}'`;
              return `'${String(val).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r')}'`;
            });
            return `(${values.join(', ')})`;
          })
          .join(',\n  ');

        writeStream.write(`INSERT INTO \`${tableName}\` (${columns}) VALUES\n  ${valuesList};\n`);
      }
      writeStream.write('\n');
    }
  }

  writeStream.write(`SET FOREIGN_KEY_CHECKS = 1;\n`);
  writeStream.write(`-- Backup Completed Successfully\n`);

  await new Promise<void>((resolve, reject) => {
    writeStream.end((err?: Error | null) => {
      if (err) reject(err);
      else resolve();
    });
  });

  const stats = fs.statSync(targetPath);
  return stats.size;
}

/**
 * Executes a full database backup and logs the record.
 */
export async function runDatabaseBackup(triggeredById?: string): Promise<BackupResult> {
  ensureBackupDir();
  const backupId = crypto.randomUUID();
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `backup_emily_cafe_${timestamp}.sql`;
  const filePath = path.join(BACKUPS_DIR, filename);

  console.log(`[Backup Job] Starting database backup: ${filename}...`);

  try {
    let sizeBytes = 0;

    // Try mysqldump command first if credentials available
    const hasDumpCli = false; // We use node dump by default for 100% portable reliability without mysqldump binary dependency
    if (hasDumpCli) {
      const dumpCmd = `mysqldump -h ${env.DB_HOST} -P ${env.DB_PORT} -u ${env.DB_USER} ${env.DB_PASSWORD ? `-p${env.DB_PASSWORD}` : ''} ${env.DB_NAME} > "${filePath}"`;
      await execPromise(dumpCmd);
      sizeBytes = fs.statSync(filePath).size;
    } else {
      sizeBytes = await generateNodeSqlDump(filePath);
    }

    // Insert completed log
    await pool.query(
      `INSERT INTO backup_logs (id, filename, file_size_bytes, status, error_message, triggered_by_id)
       VALUES (?, ?, ?, 'COMPLETED', NULL, ?)`,
      [backupId, filename, sizeBytes, triggeredById || null]
    );

    console.log(`[Backup Job] Backup created successfully: ${filename} (${(sizeBytes / 1024).toFixed(1)} KB)`);

    // Clean up old backups (> 14 days)
    cleanupOldBackups(14);

    return {
      id: backupId,
      filename,
      filePath,
      fileSizeBytes: sizeBytes,
      status: 'COMPLETED',
      createdAt: new Date().toISOString(),
    };
  } catch (err: any) {
    console.error(`[Backup Job] Backup failed:`, err.message);

    await pool.query(
      `INSERT INTO backup_logs (id, filename, file_size_bytes, status, error_message, triggered_by_id)
       VALUES (?, ?, 0, 'FAILED', ?, ?)`,
      [backupId, filename, err.message, triggeredById || null]
    );

    return {
      id: backupId,
      filename,
      filePath,
      fileSizeBytes: 0,
      status: 'FAILED',
      errorMessage: err.message,
      createdAt: new Date().toISOString(),
    };
  }
}

/**
 * Removes backups older than retentionDays.
 */
function cleanupOldBackups(retentionDays = 14) {
  try {
    if (!fs.existsSync(BACKUPS_DIR)) return;
    const now = Date.now();
    const maxAgeMs = retentionDays * 24 * 60 * 60 * 1000;

    const files = fs.readdirSync(BACKUPS_DIR);
    for (const file of files) {
      if (!file.endsWith('.sql')) continue;
      const fPath = path.join(BACKUPS_DIR, file);
      const stat = fs.statSync(fPath);
      if (now - stat.mtimeMs > maxAgeMs) {
        fs.unlinkSync(fPath);
        console.log(`[Backup Retention] Purged old backup file: ${file}`);
      }
    }
  } catch (err: any) {
    console.error('[Backup Retention Error]:', err.message);
  }
}

/**
 * Lists recorded backups from the database.
 */
export async function listBackups(): Promise<Array<{
  id: string;
  filename: string;
  fileSizeBytes: number;
  status: string;
  errorMessage: string | null;
  triggeredByName: string | null;
  createdAt: string;
  fileExists: boolean;
}>> {
  ensureBackupDir();
  const [rows] = await pool.query<RowDataPacket[]>(`
    SELECT bl.id, bl.filename, bl.file_size_bytes, bl.status, bl.error_message, bl.created_at,
           u.name AS triggered_by_name
      FROM backup_logs bl
      LEFT JOIN users u ON u.id COLLATE utf8mb4_0900_ai_ci = bl.triggered_by_id COLLATE utf8mb4_0900_ai_ci
     ORDER BY bl.created_at DESC
     LIMIT 50
  `);

  return rows.map((r) => {
    const fPath = path.join(BACKUPS_DIR, r.filename);
    return {
      id: r.id,
      filename: r.filename,
      fileSizeBytes: Number(r.file_size_bytes) || 0,
      status: r.status,
      errorMessage: r.error_message,
      triggeredByName: r.triggered_by_name || 'System Scheduler',
      createdAt: r.created_at,
      fileExists: fs.existsSync(fPath),
    };
  });
}

/**
 * Initializes the daily backup cron job (runs every day at 02:00 AM).
 */
export function initBackupCron() {
  cron.schedule('0 2 * * *', async () => {
    try {
      await runDatabaseBackup();
    } catch (err: any) {
      console.error('[Backup Cron Error]:', err.message);
    }
  });
  console.log('[Cron Job] Automated Database Backup scheduled (daily at 02:00 AM).');
}

