import argon2 from 'argon2';
import crypto from 'crypto';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { env } from '../../config/env';
import { AppError } from '../../middleware/errorhandler';
import { createAndSendEmailOtp } from '../auth/auth.service';
import { branchRoles, getAccessibleBranches, requireBranchPermission, type BranchRole } from './branch-access';
import { checkBranchLimit, checkUserLimit } from '../../middleware/subscription';

interface UserRow extends RowDataPacket {
  id: string;
}

interface RestaurantRow extends RowDataPacket {
  id: string;
  name: string;
  owner_user_id: string;
  address: string | null;
  status: string;
  created_at: Date;
}

export async function registerRestaurantOnboarding(input: {
  restaurantName: string;
  fullName: string;
  email: string;
  phone?: string;
  password: string;
}) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [existing] = await connection.query<UserRow[]>(
      'SELECT id FROM users WHERE email = ?',
      [input.email],
    );
    if (existing.length > 0) {
      throw new AppError(409, 'This email is already registered');
    }

    const userId = crypto.randomUUID();
    const passwordHash = await argon2.hash(input.password);

    await connection.query(
      'INSERT INTO users (id, name, email, mobile_number, password_hash, role) VALUES (?, ?, ?, ?, ?, ?)',
      [userId, input.fullName, input.email, input.phone ?? null, passwordHash, 'OWNER'],
    );

    const restaurantId = crypto.randomUUID();
    await connection.query(
      'INSERT INTO restaurants (id, name, owner_user_id, status) VALUES (?, ?, ?, ?)',
      [restaurantId, input.restaurantName, userId, 'pending_approval'],
    );

    const subId = crypto.randomUUID();
    await connection.query(
      `INSERT INTO subscriptions (id, restaurant_id, plan_id, starts_at, expires_at, grace_days, status, payment_status)
       VALUES (?, ?, 'plan-basic-default', NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY), 3, 'ACTIVE', 'PAID')`,
      [subId, restaurantId],
    );

    await connection.commit();

    const otpChallenge = await createAndSendEmailOtp(
      { id: userId, name: input.fullName, email: input.email, role: 'OWNER' },
      'REGISTER',
    );

    return {
      ...otpChallenge,
      restaurant: {
        id: restaurantId,
        name: input.restaurantName,
        status: 'pending_approval' as const,
      },
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function getUserRestaurants(userId: string) {
  const [rows] = await pool.query<RestaurantRow[]>(
    'SELECT id, name, owner_user_id AS ownerUserId, address, status, created_at AS createdAt FROM restaurants WHERE owner_user_id = ? ORDER BY created_at DESC',
    [userId],
  );
  return rows;
}

export async function createBranch(userId: string, input: { restaurantId: string; code: string; name: string; address?: string }) {
  const [owned] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM restaurants WHERE id = ? AND owner_user_id = ? AND status IN ('active', 'pending_approval') LIMIT 1",
    [input.restaurantId, userId],
  );
  if (owned.length === 0) throw new AppError(404, 'Restaurant not found');

  // Enforce subscription branch limit
  await checkBranchLimit(input.restaurantId);

  const branchId = crypto.randomUUID();
  await pool.query(
    'INSERT INTO branches (id, restaurant_id, code, name, address, status) VALUES (?, ?, ?, ?, ?, ?)',
    [branchId, input.restaurantId, input.code, input.name, input.address ?? null, 'active'],
  );
  return { id: branchId, ...input, status: 'active' };
}

export const listAccessibleBranches = getAccessibleBranches;

export async function updateBranchUpi(userId: string, branchId: string, upiVpa: string | null) {
  await requireBranchPermission(userId, branchId, 'settings.manage');
  const clean = upiVpa?.trim() || null;
  await pool.query('UPDATE branches SET upi_vpa = ? WHERE id = ?', [clean, branchId]);
  return { branchId, upiVpa: clean };
}

export async function listBranchMembers(userId: string, branchId: string) {
  await requireBranchPermission(userId, branchId, 'members.manage');
  const [rows] = await pool.query<Array<RowDataPacket & {
    id: string;
    name: string;
    email: string;
    role: BranchRole;
    customRoleId: string | null;
    customRoleName: string | null;
    customRoleCode: string | null;
    createdAt: Date;
  }>>(
    `SELECT u.id, u.name, u.email, bu.role, bu.custom_role_id AS customRoleId,
            cr.name AS customRoleName, cr.code AS customRoleCode, bu.created_at AS createdAt
       FROM branch_users bu
       JOIN users u ON u.id = bu.user_id
       LEFT JOIN roles cr ON cr.id = bu.custom_role_id
      WHERE bu.branch_id = ?
      ORDER BY u.name, u.email`,
    [branchId],
  );
  return rows;
}

export async function addBranchMember(
  actorId: string,
  branchId: string,
  input: { email: string; role: BranchRole; customRoleId?: string | null },
) {
  const access = await requireBranchPermission(actorId, branchId, 'members.manage');
  if (access.role !== 'OWNER' && input.role === 'BRANCH_MANAGER') {
    throw new AppError(403, 'Only a restaurant owner can assign a branch manager');
  }
  if (!branchRoles.includes(input.role as typeof branchRoles[number])) throw new AppError(400, 'Invalid branch role');

  const [bRows] = await pool.query<RowDataPacket[]>('SELECT restaurant_id FROM branches WHERE id = ?', [branchId]);
  const restaurantId = bRows[0]?.restaurant_id;
  if (!restaurantId) throw new AppError(404, 'Branch not found');
  await checkUserLimit(restaurantId);

  // Validate customRoleId if provided
  if (input.customRoleId) {
    const [cRoles] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM roles WHERE id = ? AND restaurant_id = ? LIMIT 1',
      [input.customRoleId, restaurantId],
    );
    if (!cRoles.length) throw new AppError(400, 'Custom role does not exist for this restaurant');
  }

  const [users] = await pool.query<UserRow[]>('SELECT id FROM users WHERE email = ? AND is_active = TRUE LIMIT 1', [input.email]);
  const memberId = users[0]?.id;
  if (!memberId) throw new AppError(404, 'Ask this team member to create an account first');
  const [ownerRows] = await pool.query<Array<RowDataPacket & { ownerUserId: string }>>(
    'SELECT r.owner_user_id AS ownerUserId FROM branches b JOIN restaurants r ON r.id = b.restaurant_id WHERE b.id = ?',
    [branchId],
  );
  if (ownerRows[0]?.ownerUserId === memberId) throw new AppError(409, 'The restaurant owner already has access to this branch');

  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO branch_users (id, user_id, branch_id, role, custom_role_id, assigned_by_id)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE role = VALUES(role), custom_role_id = VALUES(custom_role_id), assigned_by_id = VALUES(assigned_by_id)`,
    [id, memberId, branchId, input.role, input.customRoleId || null, actorId],
  );
  return { id: memberId, email: input.email, role: input.role, customRoleId: input.customRoleId || null };
}

export async function updateBranchMemberRole(
  actorId: string,
  branchId: string,
  memberId: string,
  role: BranchRole,
  customRoleId?: string | null,
) {
  const access = await requireBranchPermission(actorId, branchId, 'members.manage');
  if (access.role !== 'OWNER' && role === 'BRANCH_MANAGER') throw new AppError(403, 'Only a restaurant owner can assign a branch manager');
  if (!branchRoles.includes(role as typeof branchRoles[number])) throw new AppError(400, 'Invalid branch role');

  if (customRoleId) {
    const [cRoles] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM roles WHERE id = ? AND restaurant_id = ? LIMIT 1',
      [customRoleId, access.restaurantId],
    );
    if (!cRoles.length) throw new AppError(400, 'Custom role does not exist for this restaurant');
  }

  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE branch_users bu
       JOIN branches b ON b.id = bu.branch_id
       JOIN restaurants r ON r.id = b.restaurant_id
        SET bu.role = ?, bu.custom_role_id = ?, bu.assigned_by_id = ?
      WHERE bu.user_id = ? AND bu.branch_id = ? AND r.owner_user_id <> ?`,
    [role, customRoleId !== undefined ? customRoleId : null, actorId, memberId, branchId, memberId],
  );
  if (result.affectedRows === 0) throw new AppError(404, 'Branch team member not found');
  return { id: memberId, role, customRoleId };
}

export async function removeBranchMember(actorId: string, branchId: string, memberId: string) {
  const access = await requireBranchPermission(actorId, branchId, 'members.manage');
  if (actorId === memberId) throw new AppError(400, 'You cannot remove your own branch access');
  if (access.role !== 'OWNER') {
    const [targetRows] = await pool.query<Array<RowDataPacket & { role: string }>>(
      'SELECT role FROM branch_users WHERE user_id = ? AND branch_id = ? LIMIT 1',
      [memberId, branchId],
    );
    if (targetRows[0]?.role === 'BRANCH_MANAGER') {
      throw new AppError(403, 'Only a restaurant owner can remove a branch manager');
    }
  }
  const [result] = await pool.query<ResultSetHeader>(
    'DELETE bu FROM branch_users bu JOIN branches b ON b.id = bu.branch_id JOIN restaurants r ON r.id = b.restaurant_id WHERE bu.user_id = ? AND bu.branch_id = ? AND r.owner_user_id <> ?',
    [memberId, branchId, memberId],
  );
  if (result.affectedRows === 0) throw new AppError(404, 'Branch team member not found');
}

export async function listSystemPermissions() {
  const [rows] = await pool.query<Array<RowDataPacket & {
    id: string;
    code: string;
    module: string;
    name: string;
    description: string | null;
  }>>(
    'SELECT id, code, module, name, description FROM permissions ORDER BY module, name',
  );
  return rows;
}

export async function assertRestaurantAdmin(userId: string, restaurantId: string) {
  const [rows] = await pool.query<Array<RowDataPacket & { id: string }>>(
    `SELECT r.id FROM restaurants r
      WHERE r.id = ? AND (r.owner_user_id = ? OR EXISTS(
        SELECT 1 FROM users u WHERE u.id = ? AND u.role = 'SUPER_ADMIN'
      ))`,
    [restaurantId, userId, userId],
  );
  if (!rows.length) throw new AppError(403, 'Forbidden: Restaurant admin access required');
}

export async function listRestaurantRoles(userId: string, restaurantId: string) {
  await assertRestaurantAdmin(userId, restaurantId);

  const [roleRows] = await pool.query<Array<RowDataPacket & {
    id: string;
    restaurantId: string;
    name: string;
    code: string;
    description: string | null;
    isSystem: number;
    memberCount: number;
    createdAt: Date;
    updatedAt: Date;
  }>>(
    `SELECT r.id, r.restaurant_id AS restaurantId, r.name, r.code, r.description,
            r.is_system AS isSystem, r.created_at AS createdAt, r.updated_at AS updatedAt,
            COUNT(DISTINCT bu.id) AS memberCount
       FROM roles r
       LEFT JOIN branch_users bu ON bu.custom_role_id = r.id
      WHERE r.restaurant_id = ?
      GROUP BY r.id
      ORDER BY r.is_system DESC, r.name ASC`,
    [restaurantId],
  );

  const roleIds = roleRows.map((r) => r.id);
  const permissionsByRole = new Map<string, Array<{ id: string; code: string; module: string; name: string }>>();

  if (roleIds.length > 0) {
    const placeholders = roleIds.map(() => '?').join(',');
    const [permRows] = await pool.query<Array<RowDataPacket & {
      roleId: string;
      permissionId: string;
      code: string;
      module: string;
      name: string;
    }>>(
      `SELECT rp.role_id AS roleId, p.id AS permissionId, p.code, p.module, p.name
         FROM role_permissions rp
         JOIN permissions p ON p.id = rp.permission_id
        WHERE rp.role_id IN (${placeholders})`,
      roleIds,
    );
    for (const p of permRows) {
      const list = permissionsByRole.get(p.roleId) ?? [];
      list.push({ id: p.permissionId, code: p.code, module: p.module, name: p.name });
      permissionsByRole.set(p.roleId, list);
    }
  }

  return roleRows.map((r) => ({
    id: r.id,
    restaurantId: r.restaurantId,
    name: r.name,
    code: r.code,
    description: r.description,
    isSystem: Boolean(r.isSystem),
    memberCount: Number(r.memberCount),
    permissions: permissionsByRole.get(r.id) ?? [],
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));
}

export async function createCustomRole(
  userId: string,
  restaurantId: string,
  input: {
    name: string;
    code: string;
    description?: string | null;
    permissions: string[];
  },
) {
  await assertRestaurantAdmin(userId, restaurantId);

  const normalizedCode = input.code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  const roleId = crypto.randomUUID();

  // Validate permission codes
  const [existingPerms] = await pool.query<Array<RowDataPacket & { id: string; code: string }>>(
    `SELECT id, code FROM permissions WHERE code IN (${input.permissions.map(() => '?').join(',')})`,
    input.permissions,
  );
  if (existingPerms.length !== input.permissions.length) {
    throw new AppError(400, 'One or more invalid permission codes provided');
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    await conn.query(
      `INSERT INTO roles (id, restaurant_id, name, code, description, is_system)
       VALUES (?, ?, ?, ?, ?, FALSE)`,
      [roleId, restaurantId, input.name.trim(), normalizedCode, input.description?.trim() || null],
    );

    for (const p of existingPerms) {
      await conn.query(
        'INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)',
        [roleId, p.id],
      );
    }

    await conn.commit();
    return {
      id: roleId,
      restaurantId,
      name: input.name.trim(),
      code: normalizedCode,
      description: input.description?.trim() || null,
      isSystem: false,
      permissions: existingPerms.map((p) => p.code),
    };
  } catch (err: unknown) {
    await conn.rollback();
    if (err && typeof err === 'object' && 'code' in err && (err as { code: string }).code === 'ER_DUP_ENTRY') {
      throw new AppError(409, `A role with code "${normalizedCode}" already exists for this restaurant`);
    }
    throw err;
  } finally {
    conn.release();
  }
}

export async function updateCustomRole(
  userId: string,
  restaurantId: string,
  roleId: string,
  input: {
    name?: string;
    description?: string | null;
    permissions?: string[];
  },
) {
  await assertRestaurantAdmin(userId, restaurantId);

  const [roles] = await pool.query<Array<RowDataPacket & { id: string; isSystem: number }>>(
    'SELECT id, is_system AS isSystem FROM roles WHERE id = ? AND restaurant_id = ?',
    [roleId, restaurantId],
  );
  if (!roles.length) throw new AppError(404, 'Role not found');
  if (roles[0].isSystem) {
    throw new AppError(400, 'Cannot modify system default roles');
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const updates: string[] = [];
    const values: (string | null)[] = [];

    if (input.name !== undefined) {
      updates.push('name = ?');
      values.push(input.name.trim());
    }
    if (input.description !== undefined) {
      updates.push('description = ?');
      values.push(input.description?.trim() || null);
    }

    if (updates.length > 0) {
      values.push(roleId);
      await conn.query(`UPDATE roles SET ${updates.join(', ')} WHERE id = ?`, values);
    }

    if (input.permissions !== undefined) {
      await conn.query('DELETE FROM role_permissions WHERE role_id = ?', [roleId]);
      if (input.permissions.length > 0) {
        const [existingPerms] = await conn.query<Array<RowDataPacket & { id: string; code: string }>>(
          `SELECT id, code FROM permissions WHERE code IN (${input.permissions.map(() => '?').join(',')})`,
          input.permissions,
        );
        for (const p of existingPerms) {
          await conn.query(
            'INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)',
            [roleId, p.id],
          );
        }
      }
    }

    await conn.commit();
    return { id: roleId, ...input };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function deleteCustomRole(userId: string, restaurantId: string, roleId: string) {
  await assertRestaurantAdmin(userId, restaurantId);

  const [roles] = await pool.query<Array<RowDataPacket & { id: string; isSystem: number }>>(
    'SELECT id, is_system AS isSystem FROM roles WHERE id = ? AND restaurant_id = ?',
    [roleId, restaurantId],
  );
  if (!roles.length) throw new AppError(404, 'Role not found');
  if (roles[0].isSystem) {
    throw new AppError(400, 'Cannot delete system default roles');
  }

  // Check if role is currently assigned to any members
  const [assigned] = await pool.query<Array<RowDataPacket & { cnt: number }>>(
    'SELECT COUNT(*) AS cnt FROM branch_users WHERE custom_role_id = ?',
    [roleId],
  );
  if (assigned[0]?.cnt > 0) {
    throw new AppError(409, `Cannot delete role: It is currently assigned to ${assigned[0].cnt} team member(s)`);
  }

  await pool.query('DELETE FROM roles WHERE id = ?', [roleId]);
  return { success: true };
}

export async function setBranchManagerPin(userId: string, branchId: string, pin: string) {
  const access = await requireBranchPermission(userId, branchId, 'orders.manage');
  if (!['OWNER', 'BRANCH_MANAGER'].includes(access.role)) {
    throw new AppError(403, 'Only Owner or Branch Manager can set a Manager PIN');
  }
  const cleanPin = pin.trim();
  if (!/^\d{4,12}$/.test(cleanPin)) {
    throw new AppError(400, 'Manager PIN must be 4 to 12 digits');
  }

  const hash = await argon2.hash(cleanPin);
  if (access.role === 'OWNER') {
    await pool.query('UPDATE users SET manager_pin_hash = ? WHERE id = ?', [hash, userId]);
  }
  await pool.query(
    'UPDATE branch_users SET manager_pin_hash = ? WHERE branch_id = ? AND user_id = ?',
    [hash, branchId, userId],
  );
  return { ok: true };
}

export async function verifyBranchManagerPin(branchId: string, pin?: string | null): Promise<string | null> {
  const cleanPin = pin?.trim();
  if (!cleanPin) return null;

  const [candidates] = await pool.query<Array<RowDataPacket & { userId: string; pinHash: string }>>(
    `SELECT u.id AS userId, u.manager_pin_hash AS pinHash
       FROM branches b
       JOIN restaurants r ON r.id = b.restaurant_id
       JOIN users u ON u.id = r.owner_user_id
      WHERE b.id = ? AND u.manager_pin_hash IS NOT NULL
     UNION ALL
     SELECT bu.user_id AS userId, bu.manager_pin_hash AS pinHash
       FROM branch_users bu
      WHERE bu.branch_id = ? AND bu.role = 'BRANCH_MANAGER' AND bu.manager_pin_hash IS NOT NULL`,
    [branchId, branchId],
  );

  for (const c of candidates) {
    try {
      if (await argon2.verify(c.pinHash, cleanPin)) {
        return c.userId;
      }
    } catch {
      // ignore malformed hash and continue checking candidates
    }
  }
  return null;
}

export async function updateBranchCounterSettings(
  userId: string,
  branchId: string,
  input: { upiVpa?: string | null; maxCashierDiscountPct?: number },
) {
  const access = await requireBranchPermission(userId, branchId, 'orders.manage');
  if (!['OWNER', 'BRANCH_MANAGER'].includes(access.role)) {
    throw new AppError(403, 'Only Owner or Branch Manager can update branch counter settings');
  }

  const updates: string[] = [];
  const params: Array<string | number | null> = [];

  if (input.upiVpa !== undefined) {
    updates.push('upi_vpa = ?');
    params.push(input.upiVpa?.trim() || null);
  }
  if (input.maxCashierDiscountPct !== undefined) {
    const clamped = Math.max(0, Math.min(100, Number(input.maxCashierDiscountPct)));
    updates.push('max_cashier_discount_pct = ?');
    params.push(clamped);
  }

  if (updates.length > 0) {
    params.push(branchId);
    await pool.query(`UPDATE branches SET ${updates.join(', ')} WHERE id = ?`, params);
  }

  const [rows] = await pool.query<Array<RowDataPacket & { id: string; upiVpa: string | null; maxCashierDiscountPct: number | string }>>(
    'SELECT id, upi_vpa AS upiVpa, max_cashier_discount_pct AS maxCashierDiscountPct FROM branches WHERE id = ? LIMIT 1',
    [branchId],
  );
  return {
    id: rows[0]?.id ?? branchId,
    upiVpa: rows[0]?.upiVpa ?? null,
    maxCashierDiscountPct: Number(rows[0]?.maxCashierDiscountPct ?? 10),
  };
}
