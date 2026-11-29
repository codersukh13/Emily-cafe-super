import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { AppError } from '../../middleware/errorhandler';

export const branchRoles = [
  'BRANCH_MANAGER',
  'CASHIER',
  'WAITER',
  'KITCHEN_STAFF',
  'INVENTORY_MANAGER',
  'ACCOUNTANT',
] as const;

export type BranchRole = typeof branchRoles[number] | 'OWNER';
export type BranchPermission =
  | 'tables.view'
  | 'tables.manage'
  | 'tables.status'
  | 'orders.view'
  | 'orders.create'
  | 'orders.manage'
  | 'kots.view'
  | 'kots.send'
  | 'kots.manage'
  | 'members.manage'
  | 'customers.view'
  | 'customers.manage'
  | 'reservations.view'
  | 'reservations.manage'
  | 'inventory.view'
  | 'inventory.manage'
  | 'purchases.manage'
  | 'transfers.manage'
  | 'expenses.view'
  | 'expenses.manage'
  | 'staff.view'
  | 'staff.manage'
  | 'staff.salary_view'
  | 'attendance.manage'
  | 'reports.view'
  | 'settings.view'
  | 'settings.manage'
  | 'audit.view'
  | 'integrations.view'
  | 'integrations.manage';

export const permissionsByRole: Record<BranchRole, readonly BranchPermission[]> = {
  OWNER: [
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
    'settings.view',
    'settings.manage',
    'audit.view',
    'integrations.view',
    'integrations.manage',
  ],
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
    'settings.view',
    'settings.manage',
    'audit.view',
    'integrations.view',
    'integrations.manage',
  ],
  CASHIER: [
    'tables.view',
    'orders.view', 'orders.create', 'orders.manage',
    'kots.view', 'kots.send',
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
  KITCHEN_STAFF: ['kots.view', 'kots.manage', 'staff.view'],
  INVENTORY_MANAGER: [
    'inventory.view',
    'inventory.manage',
    'purchases.manage',
    'transfers.manage',
    'staff.view',
  ],
  ACCOUNTANT: [
    'orders.view',
    'customers.view',
    'inventory.view',
    'expenses.view',
    'expenses.manage',
    'staff.view',
    'staff.salary_view',
    'reports.view',
  ],
};

export interface BranchAccessRow extends RowDataPacket {
  branchId: string;
  restaurantId: string;
  restaurantStatus: string;
  role: BranchRole;
  customRoleId: string | null;
  customRoleName: string | null;
  customRoleCode: string | null;
}

export function roleHasPermission(role: BranchRole, permission: BranchPermission) {
  return permissionsByRole[role].includes(permission);
}

const selectBranchAccessSql = [
  'SELECT b.id AS branchId, b.restaurant_id AS restaurantId, r.status AS restaurantStatus,',
  "       CASE WHEN r.owner_user_id = ? THEN 'OWNER' ELSE bu.role END AS role,",
  '       CASE WHEN r.owner_user_id = ? THEN NULL ELSE bu.custom_role_id END AS customRoleId,',
  '       cr.name AS customRoleName,',
  '       cr.code AS customRoleCode',
  '  FROM branches b',
  '  JOIN restaurants r ON r.id = b.restaurant_id',
  '  LEFT JOIN branch_users bu ON bu.branch_id = b.id AND bu.user_id = ?',
  '  LEFT JOIN roles cr ON cr.id = bu.custom_role_id',
  " WHERE b.id = ? AND b.status = 'active'",
  '   AND (r.owner_user_id = ? OR bu.user_id = ?)',
  ' LIMIT 1',
].join(String.fromCharCode(10));

const branchAccessCache = new Map<string, { access: BranchAccessRow; expiresAt: number }>();
const customPermCache = new Map<string, { allowed: boolean; expiresAt: number }>();
const ACCESS_CACHE_TTL_MS = 10_000;

export function invalidateBranchAccessCache() {
  branchAccessCache.clear();
  customPermCache.clear();
}

export async function requireBranchPermission(
  userId: string,
  branchId: string,
  permission: BranchPermission,
) {
  const accessKey = `${userId}:${branchId}`;
  const now = Date.now();
  let access = branchAccessCache.get(accessKey)?.expiresAt! > now
    ? branchAccessCache.get(accessKey)!.access
    : undefined;

  if (!access) {
    const [rows] = await pool.query<BranchAccessRow[]>(
      selectBranchAccessSql,
      [userId, userId, userId, branchId, userId, userId],
    );
    access = rows[0];
    if (!access) throw new AppError(404, 'Branch not found');
    branchAccessCache.set(accessKey, { access, expiresAt: now + ACCESS_CACHE_TTL_MS });
  }

  if (access.restaurantStatus !== 'active') {
    throw new AppError(403, 'Account pending Super Admin activation', 'ACCOUNT_PENDING_ACTIVATION');
  }
  if (access.role === 'OWNER') return access;

  // If user has a custom role assigned, evaluate dynamic permissions from role_permissions
  if (access.customRoleId) {
    const permKey = `${access.customRoleId}:${permission}`;
    const cachedPerm = customPermCache.get(permKey);
    let allowed = cachedPerm && cachedPerm.expiresAt > now ? cachedPerm.allowed : undefined;

    if (allowed === undefined) {
      const [permRows] = await pool.query<RowDataPacket[]>(
        `SELECT 1 FROM role_permissions rp
           JOIN permissions p ON p.id = rp.permission_id
          WHERE rp.role_id = ? AND p.code = ?
          LIMIT 1`,
        [access.customRoleId, permission],
      );
      allowed = permRows.length > 0;
      customPermCache.set(permKey, { allowed, expiresAt: now + ACCESS_CACHE_TTL_MS });
    }

    if (!allowed) {
      throw new AppError(403, `Forbidden: custom role "${access.customRoleName || access.customRoleCode}" lacks permission "${permission}"`);
    }
    return access;
  }

  // Fallback to static role-based check
  if (!roleHasPermission(access.role, permission)) throw new AppError(403, 'Forbidden');
  return access;
}

const listBranchesSql = [
  'SELECT b.id, b.restaurant_id AS restaurantId, r.name AS restaurantName, b.code, b.name, b.upi_vpa AS upiVpa,',
  '       b.max_cashier_discount_pct AS maxCashierDiscountPct,',
  "       'OWNER' AS role, NULL AS customRoleId, NULL AS customRoleName, NULL AS customRoleCode",
  '  FROM branches b JOIN restaurants r ON r.id = b.restaurant_id',
  " WHERE r.owner_user_id = ? AND r.status = 'active' AND b.status = 'active'",
  'UNION ALL',
  'SELECT b.id, b.restaurant_id AS restaurantId, r.name AS restaurantName, b.code, b.name, b.upi_vpa AS upiVpa,',
  '       b.max_cashier_discount_pct AS maxCashierDiscountPct, bu.role,',
  '       bu.custom_role_id AS customRoleId, cr.name AS customRoleName, cr.code AS customRoleCode',
  '  FROM branch_users bu',
  "  JOIN branches b ON b.id = bu.branch_id AND b.status = 'active'",
  "  JOIN restaurants r ON r.id = b.restaurant_id AND r.status = 'active'",
  '  LEFT JOIN roles cr ON cr.id = bu.custom_role_id',
  ' WHERE bu.user_id = ? AND r.owner_user_id <> ?',
  'ORDER BY restaurantName, name',
].join(String.fromCharCode(10));

export async function getAccessibleBranches(userId: string) {
  const [rows] = await pool.query<Array<RowDataPacket & {
    id: string;
    restaurantId: string;
    restaurantName: string;
    code: string;
    name: string;
    upiVpa: string | null;
    maxCashierDiscountPct: number | string;
    role: BranchRole;
    customRoleId: string | null;
    customRoleName: string | null;
    customRoleCode: string | null;
  }>>(listBranchesSql, [userId, userId, userId]);
  return rows;
}
