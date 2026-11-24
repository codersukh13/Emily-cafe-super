import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';

export const SYSTEM_PERMISSIONS = [
  // TABLES
  { code: 'tables.view', module: 'TABLES', name: 'View Tables', description: 'Can view dining tables, areas, and floor plan status' },
  { code: 'tables.manage', module: 'TABLES', name: 'Manage Tables', description: 'Can create, update, and configure dining tables and areas' },
  { code: 'tables.status', module: 'TABLES', name: 'Change Table Status', description: 'Can toggle table cleaning/available status' },

  // ORDERS
  { code: 'orders.view', module: 'ORDERS', name: 'View Orders', description: 'Can view running and completed orders' },
  { code: 'orders.create', module: 'ORDERS', name: 'Create Orders', description: 'Can take orders from POS and create new tickets' },
  { code: 'orders.manage', module: 'ORDERS', name: 'Manage Orders', description: 'Can modify orders, apply discounts, and collect payments' },

  // KITCHEN
  { code: 'kots.view', module: 'KITCHEN', name: 'View KDS Queue', description: 'Can view Kitchen Display System ticket queue' },
  { code: 'kots.send', module: 'KITCHEN', name: 'Send KOTs', description: 'Can dispatch new and add-on KOT tickets to kitchen' },
  { code: 'kots.manage', module: 'KITCHEN', name: 'Manage KOT Tickets', description: 'Can advance ticket items to preparing, ready, completed' },

  // TEAM
  { code: 'members.manage', module: 'TEAM', name: 'Manage Team Access', description: 'Can invite team members and assign branch roles' },

  // CUSTOMERS
  { code: 'customers.view', module: 'CUSTOMERS', name: 'View Customers', description: 'Can view customer directory, orders history, and loyalty' },
  { code: 'customers.manage', module: 'CUSTOMERS', name: 'Manage Customers', description: 'Can add, edit, and update customer profile details' },

  // RESERVATIONS
  { code: 'reservations.view', module: 'RESERVATIONS', name: 'View Reservations', description: 'Can view booking calendar and upcoming reservations' },
  { code: 'reservations.manage', module: 'RESERVATIONS', name: 'Manage Reservations', description: 'Can create, confirm, and seat table bookings' },

  // INVENTORY
  { code: 'inventory.view', module: 'INVENTORY', name: 'View Inventory', description: 'Can view branch raw materials and stock levels' },
  { code: 'inventory.manage', module: 'INVENTORY', name: 'Manage Stock & Adjustments', description: 'Can log stock movements, wastage, and manual count adjustments' },
  { code: 'purchases.manage', module: 'INVENTORY', name: 'Purchase Orders & Suppliers', description: 'Can create and receive purchase orders from suppliers' },
  { code: 'transfers.manage', module: 'INVENTORY', name: 'Inter-Branch Stock Transfers', description: 'Can initiate and accept inter-branch stock transfers' },

  // EXPENSES
  { code: 'expenses.view', module: 'EXPENSES', name: 'View Expenses', description: 'Can view petty cash, utility, and operating expense vouchers' },
  { code: 'expenses.manage', module: 'EXPENSES', name: 'Manage Expenses', description: 'Can create, edit, and attach receipts to expense entries' },

  // STAFF
  { code: 'staff.view', module: 'STAFF', name: 'View Staff Directory', description: 'Can view employee profiles, designation, and contact info' },
  { code: 'staff.manage', module: 'STAFF', name: 'Manage Staff Profiles', description: 'Can create, update, and manage employee records' },
  { code: 'staff.salary_view', module: 'STAFF', name: 'View Salaries & Payroll', description: 'Can view confidential employee salary and remuneration' },
  { code: 'attendance.manage', module: 'STAFF', name: 'Manage Attendance & Leave', description: 'Can record punch-in/out and review leave applications' },

  // REPORTS
  { code: 'reports.view', module: 'REPORTS', name: 'View Reports & Analytics', description: 'Can view branch sales, P&L, inventory, and customer reports' },

  // SETTINGS
  { code: 'settings.view', module: 'SETTINGS', name: 'View Branch Settings', description: 'Can view operational branch configurations' },
  { code: 'settings.manage', module: 'SETTINGS', name: 'Manage Branch Settings', description: 'Can configure tax rates, invoice prefixes, and operating modes' },

  // AUDIT
  { code: 'audit.view', module: 'AUDIT', name: 'View Audit Logs', description: 'Can inspect immutable security and change audit trail' },

  // INTEGRATIONS
  { code: 'integrations.view', module: 'INTEGRATIONS', name: 'View Platform Integrations', description: 'Can view Zomato and Swiggy webhook/integration health' },
  { code: 'integrations.manage', module: 'INTEGRATIONS', name: 'Manage Platform Integrations', description: 'Can connect, configure, and re-authenticate integrations' },
] as const;

export const DEFAULT_ROLE_PERMISSIONS: Record<string, string[]> = {
  BRANCH_MANAGER: [
    'tables.view', 'tables.manage', 'tables.status',
    'orders.view', 'orders.create', 'orders.manage',
    'kots.view', 'kots.send', 'kots.manage',
    'members.manage',
    'customers.view', 'customers.manage',
    'reservations.view', 'reservations.manage',
    'inventory.view', 'inventory.manage',
    'purchases.manage', 'transfers.manage',
    'expenses.view', 'expenses.manage',
    'staff.view', 'staff.manage', 'staff.salary_view',
    'attendance.manage',
    'reports.view',
    'settings.view', 'settings.manage',
    'audit.view',
    'integrations.view', 'integrations.manage',
  ],
  CASHIER: [
    'tables.view',
    'orders.view', 'orders.create', 'orders.manage',
    'customers.view', 'customers.manage',
    'reservations.view', 'reservations.manage',
    'staff.view',
  ],
  WAITER: [
    'tables.view',
    'orders.view', 'orders.create', 'orders.manage',
    'kots.view', 'kots.send',
    'customers.view',
    'reservations.view',
    'staff.view',
  ],
  KITCHEN_STAFF: [
    'kots.view', 'kots.manage', 'staff.view',
  ],
  INVENTORY_MANAGER: [
    'inventory.view', 'inventory.manage',
    'purchases.manage', 'transfers.manage',
    'staff.view',
  ],
  ACCOUNTANT: [
    'orders.view',
    'customers.view',
    'inventory.view',
    'expenses.view', 'expenses.manage',
    'staff.view', 'staff.salary_view',
    'reports.view',
  ],
};

async function run() {
  console.log('Starting Migration 012: Dynamic RBAC & Secure Uploads...');

  const sqlFile = path.join(__dirname, '../../migrations/012_dynamic_rbac_uploads.sql');
  const sql = fs.readFileSync(sqlFile, 'utf8');
  const cleanSql = sql.replace(/--.*$/gm, '');
  const statements = cleanSql
    .split(/;\s*[\r\n]+/)
    .map(s => s.trim())
    .filter(s => s.length > 0);

  const conn = await pool.getConnection();
  try {
    // 1. Run DDL statements
    for (const statement of statements) {
      console.log('Executing DDL statement:\n', statement.slice(0, 80) + '...');
      await conn.query(statement);
    }

    // 2. Seed Permissions
    console.log(`Seeding ${SYSTEM_PERMISSIONS.length} system permissions...`);
    for (const p of SYSTEM_PERMISSIONS) {
      const id = crypto.randomUUID();
      await conn.query(
        `INSERT INTO permissions (id, code, module, name, description)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE module=VALUES(module), name=VALUES(name), description=VALUES(description)`,
        [id, p.code, p.module, p.name, p.description],
      );
    }

    // 3. Query all permissions with id
    const [permRows] = await conn.query<Array<RowDataPacket & { id: string; code: string }>>(
      'SELECT id, code FROM permissions',
    );
    const permMap = new Map<string, string>(permRows.map(p => [p.code, p.id]));

    // 4. Query all active restaurants
    const [restaurants] = await conn.query<Array<RowDataPacket & { id: string; name: string }>>(
      'SELECT id, name FROM restaurants',
    );
    console.log(`Found ${restaurants.length} restaurant(s) to seed system roles for.`);

    for (const rest of restaurants) {
      for (const [roleCode, permCodes] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
        const roleName = roleCode.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
        const roleId = crypto.randomUUID();

        // Insert or get role
        await conn.query(
          `INSERT INTO roles (id, restaurant_id, name, code, description, is_system)
           VALUES (?, ?, ?, ?, ?, TRUE)
           ON DUPLICATE KEY UPDATE is_system = TRUE`,
          [roleId, rest.id, roleName, roleCode, `Standard system role for ${roleName}`],
        );

        const [existing] = await conn.query<Array<RowDataPacket & { id: string }>>(
          'SELECT id FROM roles WHERE restaurant_id = ? AND code = ? LIMIT 1',
          [rest.id, roleCode],
        );
        const resolvedRoleId = existing[0]?.id;
        if (!resolvedRoleId) continue;

        // Map permissions
        for (const pCode of permCodes) {
          const permId = permMap.get(pCode);
          if (permId) {
            await conn.query(
              `INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)`,
              [resolvedRoleId, permId],
            );
          }
        }
      }
    }

    console.log('Migration 012 applied successfully!');
  } finally {
    conn.release();
    await pool.end();
  }
  process.exit(0);
}

run().catch(err => {
  console.error('Migration 012 failed:', err);
  process.exit(1);
});

