import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { logAudit } from '../audit/audit.service';

export type ScopeType = 'SYSTEM' | 'RESTAURANT' | 'BRANCH';

export const SYSTEM_DEFAULTS: Record<string, any> = {
  taxRate: 5,
  currency: 'INR',
  orderPrefix: 'ORD',
  invoicePrefix: 'INV',
  kotPrintCopies: 1,
  roundOff: true,
  autoAcceptOnlineOrders: true,
  defaultOrderType: 'DINE_IN',
  soundAlerts: true,
  lowStockAlerts: true,
  onlineDeliveryEnabled: true,
  storeOpenTime: '09:00',
  storeCloseTime: '23:00',
  serviceChargePercent: 0,
  enableSplitPayments: true,
};

function parseSettingValue(val: any): any {
  if (val === null || val === undefined) return val;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch {
      return val;
    }
  }
  return val;
}

/**
 * Fetch raw settings for a single scope
 */
export async function getScopedSettings(scopeType: ScopeType, scopeId: string): Promise<Record<string, any>> {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT setting_key, setting_value FROM settings WHERE scope_type = ? AND scope_id = ?',
    [scopeType, scopeId],
  );

  const result: Record<string, any> = {};
  for (const row of rows) {
    result[row.setting_key] = parseSettingValue(row.setting_value);
  }
  return result;
}

/**
 * Cascade-merge settings: SYSTEM defaults -> System custom -> Restaurant custom -> Branch custom
 */
export async function getEffectiveSettings(restaurantId: string, branchId?: string): Promise<Record<string, any>> {
  // 1. Start with system defaults
  let merged: Record<string, any> = { ...SYSTEM_DEFAULTS };

  // 2. Load system overrides
  const [systemRows] = await pool.query<RowDataPacket[]>(
    "SELECT setting_key, setting_value FROM settings WHERE scope_type = 'SYSTEM' AND scope_id = 'SYSTEM'",
  );
  for (const r of systemRows) {
    merged[r.setting_key] = parseSettingValue(r.setting_value);
  }

  // 3. Load restaurant overrides
  if (restaurantId) {
    const [restRows] = await pool.query<RowDataPacket[]>(
      "SELECT setting_key, setting_value FROM settings WHERE scope_type = 'RESTAURANT' AND scope_id = ?",
      [restaurantId],
    );
    for (const r of restRows) {
      merged[r.setting_key] = parseSettingValue(r.setting_value);
    }
  }

  // 4. Load branch overrides
  if (branchId) {
    const [branchRows] = await pool.query<RowDataPacket[]>(
      "SELECT setting_key, setting_value FROM settings WHERE scope_type = 'BRANCH' AND scope_id = ?",
      [branchId],
    );
    for (const r of branchRows) {
      merged[r.setting_key] = parseSettingValue(r.setting_value);
    }
  }

  return merged;
}

/**
 * Upsert settings for a specific scope
 */
export async function saveScopedSettings(params: {
  scopeType: ScopeType;
  scopeId: string;
  restaurantId?: string;
  branchId?: string;
  settings: Record<string, any>;
  userId?: string;
  ipAddress?: string;
}) {
  const { scopeType, scopeId, restaurantId, branchId, settings, userId, ipAddress } = params;

  // Fetch old settings for audit log
  const oldSettings = await getScopedSettings(scopeType, scopeId);

  for (const [key, value] of Object.entries(settings)) {
    const id = crypto.randomUUID();
    const valJson = JSON.stringify(value);

    await pool.query(
      `INSERT INTO settings (id, scope_type, scope_id, restaurant_id, branch_id, setting_key, setting_value, updated_by_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         setting_value = VALUES(setting_value),
         updated_by_id = VALUES(updated_by_id),
         updated_at = CURRENT_TIMESTAMP`,
      [
        id,
        scopeType,
        scopeId,
        restaurantId ?? null,
        branchId ?? null,
        key,
        valJson,
        userId ?? null,
      ],
    );
  }

  // Log audit entry
  await logAudit({
    actorUserId: userId,
    restaurantId: restaurantId ?? (scopeType === 'RESTAURANT' ? scopeId : null),
    branchId: branchId ?? (scopeType === 'BRANCH' ? scopeId : null),
    module: 'SETTINGS',
    action: `UPDATE_${scopeType}_SETTINGS`,
    recordId: scopeId,
    oldValue: oldSettings,
    newValue: settings,
    ipAddress,
  });

  return await getScopedSettings(scopeType, scopeId);
}
