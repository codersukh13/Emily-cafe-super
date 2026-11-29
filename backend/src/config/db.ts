import fs from 'fs';
import mysql from 'mysql2/promise';
import { env } from './env';

const caInput = env.DB_SSL_CA ?? env.DB_CA_CERT;
const caCert = caInput
  ? caInput.includes('BEGIN CERTIFICATE')
    ? caInput.replace(/\\n/g, '\n')
    : fs.readFileSync(caInput)
  : undefined;

export const pool = mysql.createPool({
  host: env.DB_HOST,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  port: env.DB_PORT,
  ...(env.DB_SSL ? {
    ssl: {
      rejectUnauthorized: Boolean(caCert),
      ...(caCert ? { ca: caCert } : {}),
    },
  } : {}),
  waitForConnections: true,     // Wait for connections instead of throwing an error
  connectionLimit: 15,          // Maximum number of connections in the pool
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  connectTimeout: 20000,
});
