import argon2 from 'argon2';
import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';
import { env } from '../config/env';

export async function seedSuperAdmin() {
  const email = process.env.SUPER_ADMIN_EMAIL?.trim();
  const password = process.env.SUPER_ADMIN_PASSWORD;
  const name = process.env.SUPER_ADMIN_NAME?.trim() || 'Emily Super Admin';

  if (!email || !password) {
    throw new Error('SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD environment variables are required.');
  }

  console.log(`Checking Super Admin user: ${email}...`);

  const [existing] = await pool.query<RowDataPacket[]>('SELECT id, role FROM users WHERE email = ?', [email]);
  const passwordHash = await argon2.hash(password);

  if (existing.length > 0) {
    const userId = existing[0].id;
    await pool.query(
      'UPDATE users SET role = \'SUPER_ADMIN\', password_hash = ?, is_active = TRUE WHERE id = ?',
      [passwordHash, userId],
    );
    console.log(`Updated existing user (${email}) to SUPER_ADMIN role with new credentials.`);
    return { id: userId, email, role: 'SUPER_ADMIN' };
  } else {
    const userId = crypto.randomUUID();
    await pool.query(
      'INSERT INTO users (id, name, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, \'SUPER_ADMIN\', TRUE)',
      [userId, name, email, passwordHash],
    );
    console.log(`Created new SUPER_ADMIN user (${email}) with id: ${userId}`);
    return { id: userId, email, role: 'SUPER_ADMIN' };
  }
}

// Allow direct CLI execution: tsx src/scripts/seedSuperAdmin.ts
if (require.main === module) {
  seedSuperAdmin()
    .then((user) => {
      console.log('Super Admin seeding complete:', user);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Super Admin seeding failed:', err);
      process.exit(1);
    });
}

