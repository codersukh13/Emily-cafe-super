import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { AppError } from '../../middleware/errorhandler';
import { encrypt, decrypt, maskCredentials } from '../../utils/crypto';
import { logAudit } from '../audit/audit.service';
import { createNotification } from '../notifications/notifications.service';
import { deductInventoryForOrder } from '../recipes/recipes.service';
import { ZomatoAdapter } from './platforms/zomato.adapter';
import { SwiggyAdapter } from './platforms/swiggy.adapter';
import { PlatformAdapter } from './platforms/adapter.interface';

const adapters: Record<string, PlatformAdapter> = {
  ZOMATO: new ZomatoAdapter(),
  SWIGGY: new SwiggyAdapter(),
};

/**
 * Configure or update a platform integration
 */
export async function savePlatformConfig(params: {
  restaurantId: string;
  branchId: string;
  platform: 'ZOMATO' | 'SWIGGY';
  outletId: string;
  credentials: Record<string, any>;
  syncSettings?: Record<string, any>;
  userId?: string;
  ipAddress?: string;
}) {
  const { restaurantId, branchId, platform, outletId, credentials, syncSettings, userId, ipAddress } = params;

  const encryptedCreds = encrypt(JSON.stringify(credentials));
  const id = crypto.randomUUID();

  // Check if exists
  const [existing] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM platform_integrations WHERE branch_id = ? AND platform = ?',
    [branchId, platform],
  );

  let integrationId: string;
  if (existing.length > 0) {
    integrationId = existing[0].id;
    await pool.query(
      `UPDATE platform_integrations
          SET outlet_id = ?,
              encrypted_credentials = ?,
              status = 'CONNECTED',
              sync_settings_json = ?,
              updated_at = CURRENT_TIMESTAMP
        WHERE id = ?`,
      [outletId, encryptedCreds, JSON.stringify(syncSettings || {}), integrationId],
    );
  } else {
    integrationId = id;
    await pool.query(
      `INSERT INTO platform_integrations
        (id, restaurant_id, branch_id, platform, outlet_id, encrypted_credentials, status, sync_settings_json)
       VALUES (?, ?, ?, ?, ?, ?, 'CONNECTED', ?)`,
      [integrationId, restaurantId, branchId, platform, outletId, encryptedCreds, JSON.stringify(syncSettings || {})],
    );
  }

  // Record integration log
  await pool.query(
    `INSERT INTO integration_logs (id, integration_id, event_type, status, error_code, error_message)
     VALUES (?, ?, 'CONFIG_UPDATED', 'SUCCESS', NULL, 'Outlet connected & credentials saved')`,
    [crypto.randomUUID(), integrationId],
  );

  await logAudit({
    actorUserId: userId,
    restaurantId,
    branchId,
    module: 'INTEGRATIONS',
    action: `CONNECT_${platform}`,
    recordId: integrationId,
    newValue: { outletId, syncSettings, maskedCreds: maskCredentials(credentials) },
    ipAddress,
  });

  return {
    id: integrationId,
    platform,
    outletId,
    status: 'CONNECTED',
    maskedCredentials: maskCredentials(credentials),
  };
}

/**
 * Get integrations for a branch with masked credentials
 */
export async function getBranchIntegrations(branchId: string) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, restaurant_id, branch_id, platform, outlet_id, encrypted_credentials, status,
            sync_settings_json, last_synced_at, created_at, updated_at
       FROM platform_integrations
      WHERE branch_id = ?`,
    [branchId],
  );

  return rows.map((r) => {
    let rawCreds: any = {};
    if (r.encrypted_credentials) {
      try {
        const decrypted = decrypt(r.encrypted_credentials);
        rawCreds = JSON.parse(decrypted);
      } catch (e) {
        rawCreds = {};
      }
    }

    return {
      id: r.id,
      restaurantId: r.restaurant_id,
      branchId: r.branch_id,
      platform: r.platform,
      outletId: r.outlet_id,
      status: r.status,
      credentials: maskCredentials(rawCreds),
      syncSettings: r.sync_settings_json ? (typeof r.sync_settings_json === 'string' ? JSON.parse(r.sync_settings_json) : r.sync_settings_json) : {},
      lastSyncedAt: r.last_synced_at,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  });
}

/**
 * Ingest incoming online order webhook with strictly idempotent duplicate handling
 */
export async function processWebhookOrder(
  platform: 'ZOMATO' | 'SWIGGY',
  branchId: string,
  rawPayload: any,
) {
  const adapter = adapters[platform];
  if (!adapter) {
    throw new AppError(400, `Unsupported platform: ${platform}`);
  }

  const normalized = adapter.parseOrder(branchId, rawPayload);

  // 1. IDEMPOTENCY CHECK
  const [existingOrder] = await pool.query<RowDataPacket[]>(
    'SELECT id, internal_order_id, sync_status, created_at FROM external_orders WHERE platform = ? AND external_order_id = ?',
    [platform, normalized.externalOrderId],
  );

  if (existingOrder.length > 0) {
    console.log(`[Webhook] Duplicate ${platform} order ${normalized.externalOrderId} ignored (idempotent response).`);
    return {
      status: 'ALREADY_PROCESSED',
      idempotent: true,
      platform,
      externalOrderId: normalized.externalOrderId,
      internalOrderId: existingOrder[0].internal_order_id,
      message: 'Order was already received and processed idempotently.',
    };
  }

  // Verify branch & get restaurantId
  const [branchRows] = await pool.query<RowDataPacket[]>(
    'SELECT b.id, b.restaurant_id, b.invoice_prefix, b.currency, r.owner_user_id FROM branches b JOIN restaurants r ON r.id = b.restaurant_id WHERE b.id = ?',
    [branchId],
  );
  if (!branchRows[0]) {
    throw new AppError(404, 'Branch not found');
  }
  const branch = branchRows[0];
  const restaurantId = branch.restaurant_id;
  const ownerUserId = branch.owner_user_id;

  // Find or link platform integration
  const [integrationRows] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM platform_integrations WHERE branch_id = ? AND platform = ?',
    [branchId, platform],
  );
  let integrationId = integrationRows[0]?.id;
  if (!integrationId) {
    integrationId = crypto.randomUUID();
    await pool.query(
      `INSERT INTO platform_integrations (id, restaurant_id, branch_id, platform, outlet_id, status)
       VALUES (?, ?, ?, ?, 'AUTO', 'CONNECTED')`,
      [integrationId, restaurantId, branchId, platform],
    );
  }

  // 2. Transactional Ingestion
  const connection = await pool.getConnection();
  const internalOrderId = crypto.randomUUID();
  const kotId = crypto.randomUUID();
  const orderNumber = `${platform.slice(0, 3)}-${Date.now().toString().slice(-6)}`;
  const invoiceNumber = `${branch.invoice_prefix || 'INV'}-${Date.now().toString().slice(-6)}`;

  try {
    await connection.beginTransaction();

    // Find or create customer
    let customerId: string | null = null;
    if (normalized.customer.phone) {
      const [custRows] = await connection.query<RowDataPacket[]>(
        'SELECT id FROM customers WHERE restaurant_id = ? AND mobile = ? LIMIT 1',
        [restaurantId, normalized.customer.phone],
      );
      if (custRows.length > 0) {
        customerId = custRows[0].id;
      } else {
        customerId = crypto.randomUUID();
        await connection.query(
          `INSERT INTO customers (id, restaurant_id, branch_id, name, mobile, address)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            customerId,
            restaurantId,
            branchId,
            normalized.customer.name,
            normalized.customer.phone,
            normalized.customer.address,
          ],
        );
      }
    }

    // Insert native Order
    await connection.query(
      `INSERT INTO orders 
        (id, restaurant_id, branch_id, customer_id, order_number, invoice_number, order_type,
         status, payment_status, subtotal, tax_total, discount_total,
         service_charge, grand_total, notes)
       VALUES (?, ?, ?, ?, ?, ?, 'ONLINE', 'CONFIRMED', 'PAID', ?, ?, ?, ?, ?, ?)`,
      [
        internalOrderId,
        restaurantId,
        branchId,
        customerId,
        orderNumber,
        invoiceNumber,
        normalized.itemTotal,
        normalized.taxes,
        normalized.discount,
        normalized.packagingCharge,
        normalized.grandTotal,
        `Online Order #${normalized.externalOrderId} via ${platform}`,
      ],
    );

    // Insert Order Items
    const insertedOrderItems: Array<{ id: string; quantity: number; instructions?: string }> = [];
    for (const item of normalized.items) {
      const orderItemId = crypto.randomUUID();
      let menuItemId = item.menuItemId || null;
      if (!menuItemId) {
        const [matchItem] = await connection.query<RowDataPacket[]>(
          'SELECT id FROM menu_items WHERE restaurant_id = ? AND name LIKE ? LIMIT 1',
          [restaurantId, `%${item.name}%`],
        );
        if (matchItem.length > 0) {
          menuItemId = matchItem[0].id;
        }
      }

      await connection.query(
        `INSERT INTO order_items (id, order_id, menu_item_id, item_name_snapshot, unit_price, quantity, line_total, instructions)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderItemId,
          internalOrderId,
          menuItemId,
          item.name,
          item.price,
          item.quantity,
          item.quantity * item.price,
          item.instructions || null,
        ],
      );

      insertedOrderItems.push({
        id: orderItemId,
        quantity: item.quantity,
        instructions: item.instructions,
      });
    }

    // Insert Payment record
    const paymentId = crypto.randomUUID();
    await connection.query(
      `INSERT INTO order_payments (id, order_id, branch_id, method, amount, status, provider_ref, recorded_by_id)
       VALUES (?, ?, ?, 'OTHER', ?, 'COMPLETED', ?, ?)`,
      [paymentId, internalOrderId, branchId, normalized.grandTotal, normalized.externalOrderId, ownerUserId],
    );

    // Insert Kitchen Order Ticket (KOT)
    const kotNumber = `KOT-${Date.now().toString().slice(-4)}`;
    await connection.query(
      `INSERT INTO kots (id, branch_id, order_id, kot_number, status, sent_by_id)
       VALUES (?, ?, ?, ?, 'New', ?)`,
      [kotId, branchId, internalOrderId, kotNumber, ownerUserId],
    );

    for (const item of insertedOrderItems) {
      await connection.query(
        `INSERT INTO kot_items (id, kot_id, order_item_id, quantity, status, instructions)
         VALUES (?, ?, ?, ?, 'New', ?)`,
        [crypto.randomUUID(), kotId, item.id, item.quantity, item.instructions || null],
      );
    }

    // Insert external_orders tracking record
    await connection.query(
      `INSERT INTO external_orders 
        (id, platform, external_order_id, internal_order_id, branch_id, sync_status, packaging_charge, delivery_charge, platform_commission, raw_payload_json)
       VALUES (?, ?, ?, ?, ?, 'SYNCED', ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        platform,
        normalized.externalOrderId,
        internalOrderId,
        branchId,
        normalized.packagingCharge,
        normalized.deliveryCharge,
        normalized.platformCommission,
        JSON.stringify(normalized.rawPayload),
      ],
    );

    // Insert integration log
    await connection.query(
      `INSERT INTO integration_logs (id, integration_id, event_type, status, error_code, error_message)
       VALUES (?, ?, 'ORDER_RECEIVED', 'SUCCESS', NULL, ?)`,
      [
        crypto.randomUUID(),
        integrationId,
        `Ingested Order ${normalized.externalOrderId} -> Internal #${orderNumber}`,
      ],
    );

    // Deduct raw material stock for order items via recipes
    try {
      await deductInventoryForOrder(connection, internalOrderId);
    } catch (recipeErr) {
      console.warn('Inventory recipe deduction skipped/warning:', recipeErr);
    }

    await connection.commit();
  } catch (err) {
    await connection.rollback();
    // Log failure
    try {
      await pool.query(
        `INSERT INTO integration_logs (id, integration_id, event_type, status, error_code, error_message)
         VALUES (?, ?, 'ORDER_ERROR', 'FAILED', 'INGEST_EXCEPTION', ?)`,
        [crypto.randomUUID(), integrationId, (err as Error).message],
      );
    } catch (_) {}
    throw err;
  } finally {
    connection.release();
  }

  // 3. Post-transaction hooks (notifications, audit)
  try {
    // Notify staff
    await createNotification({
      restaurantId,
      branchId,
      type: 'NEW_ORDER',
      title: `New ${platform} Order #${normalized.externalOrderId}`,
      message: `${normalized.items.length} items • ₹${normalized.grandTotal} • ${normalized.customer.name}`,
      payload: {
        platform,
        externalOrderId: normalized.externalOrderId,
        internalOrderId,
        orderNumber,
        grandTotal: normalized.grandTotal,
      },
    });
  } catch (err) {
    console.error('Failed to emit notification:', err);
  }

  await logAudit({
    restaurantId,
    branchId,
    module: 'INTEGRATIONS',
    action: `INGEST_${platform}_ORDER`,
    recordId: internalOrderId,
    newValue: {
      platform,
      externalOrderId: normalized.externalOrderId,
      orderNumber,
      grandTotal: normalized.grandTotal,
    },
  });

  return {
    status: 'SUCCESS',
    idempotent: false,
    platform,
    externalOrderId: normalized.externalOrderId,
    internalOrderId,
    orderNumber,
    grandTotal: normalized.grandTotal,
    kotId,
  };
}

/**
 * Push branch menu catalog to partner platform
 */
export async function syncBranchMenu(platform: 'ZOMATO' | 'SWIGGY', branchId: string) {
  const adapter = adapters[platform];
  if (!adapter) throw new AppError(400, 'Unsupported platform');

  // Fetch branch and items
  const [branchRows] = await pool.query<RowDataPacket[]>(
    'SELECT restaurant_id FROM branches WHERE id = ?',
    [branchId],
  );
  if (!branchRows[0]) throw new AppError(404, 'Branch not found');
  const restaurantId = branchRows[0].restaurant_id;

  const [items] = await pool.query<RowDataPacket[]>(
    `SELECT mi.id, mi.name, mi.base_price, mi.food_type, mi.status AS itemStatus,
            bmi.price_override AS priceOverride, bmi.is_available AS branchIsAvailable,
            c.name AS categoryName
       FROM menu_items mi
       JOIN categories c ON c.id = mi.category_id
       LEFT JOIN branch_menu_items bmi ON bmi.menu_item_id = mi.id AND bmi.branch_id = ?
      WHERE mi.restaurant_id = ? AND mi.status = 'active'`,
    [branchId, restaurantId],
  );

  const catalogPayload = adapter.formatMenuForSync(items);

  // Update last synced at
  await pool.query(
    `UPDATE platform_integrations
        SET last_synced_at = CURRENT_TIMESTAMP
      WHERE branch_id = ? AND platform = ?`,
    [branchId, platform],
  );

  // Log sync event
  const [integration] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM platform_integrations WHERE branch_id = ? AND platform = ?',
    [branchId, platform],
  );
  if (integration.length > 0) {
    await pool.query(
      `INSERT INTO integration_logs (id, integration_id, event_type, status, error_code, error_message)
       VALUES (?, ?, 'CATALOG_SYNC', 'SUCCESS', NULL, ?)`,
      [crypto.randomUUID(), integration[0].id, `Synced ${items.length} menu items to ${platform}`],
    );
  }

  return {
    platform,
    branchId,
    itemCount: items.length,
    syncedAt: new Date(),
    payloadPreview: catalogPayload,
  };
}

/**
 * Fetch logs for an integration or branch
 */
export async function getIntegrationLogs(branchId: string, limit = 50) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT il.id, il.integration_id, il.event_type, il.status, il.error_code, il.error_message,
            il.retry_count, il.created_at, pi.platform, pi.outlet_id
       FROM integration_logs il
       JOIN platform_integrations pi ON pi.id = il.integration_id
      WHERE pi.branch_id = ?
      ORDER BY il.created_at DESC
      LIMIT ?`,
    [branchId, limit],
  );

  return rows.map((r) => ({
    id: r.id,
    integrationId: r.integration_id,
    platform: r.platform,
    outletId: r.outlet_id,
    eventType: r.event_type,
    status: r.status,
    errorCode: r.error_code,
    errorMessage: r.error_message,
    retryCount: r.retry_count,
    createdAt: r.created_at,
  }));
}

/**
 * Fetch settlements for a branch
 */
export async function getSettlements(branchId: string) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT s.id, s.integration_id, s.period_start, s.period_end, s.gross_amount,
            s.discounts, s.platform_fees, s.other_charges, s.net_settlement, s.status,
            s.settled_at, s.created_at, pi.platform
       FROM settlements s
       JOIN platform_integrations pi ON pi.id = s.integration_id
      WHERE pi.branch_id = ?
      ORDER BY s.period_end DESC`,
    [branchId],
  );

  return rows.map((r) => ({
    id: r.id,
    integrationId: r.integration_id,
    platform: r.platform,
    periodStart: r.period_start,
    periodEnd: r.period_end,
    grossAmount: Number(r.gross_amount),
    discounts: Number(r.discounts),
    platformFees: Number(r.platform_fees),
    otherCharges: Number(r.other_charges),
    netSettlement: Number(r.net_settlement),
    status: r.status,
    settledAt: r.settled_at,
    createdAt: r.created_at,
  }));
}

/**
 * Record a new settlement reconciliation
 */
export async function recordSettlement(params: {
  branchId: string;
  platform: 'ZOMATO' | 'SWIGGY';
  periodStart: string;
  periodEnd: string;
  grossAmount: number;
  discounts?: number;
  platformFees?: number;
  otherCharges?: number;
  status?: 'PENDING' | 'SETTLED' | 'DISPUTED';
}) {
  const [integration] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM platform_integrations WHERE branch_id = ? AND platform = ?',
    [params.branchId, params.platform],
  );
  if (!integration[0]) {
    throw new AppError(404, `No ${params.platform} integration found for this branch`);
  }

  const integrationId = integration[0].id;
  const id = crypto.randomUUID();
  const discounts = Number(params.discounts || 0);
  const platformFees = Number(params.platformFees || 0);
  const otherCharges = Number(params.otherCharges || 0);
  const netSettlement = Number(params.grossAmount) - discounts - platformFees - otherCharges;
  const status = params.status || 'SETTLED';

  await pool.query(
    `INSERT INTO settlements
      (id, integration_id, period_start, period_end, gross_amount, discounts, platform_fees, other_charges, net_settlement, status, settled_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      integrationId,
      params.periodStart,
      params.periodEnd,
      params.grossAmount,
      discounts,
      platformFees,
      otherCharges,
      netSettlement,
      status,
      status === 'SETTLED' ? new Date() : null,
    ],
  );

  return {
    id,
    integrationId,
    platform: params.platform,
    periodStart: params.periodStart,
    periodEnd: params.periodEnd,
    grossAmount: params.grossAmount,
    netSettlement,
    status,
  };
}

export async function getPlatformMenuOverrides(branchId: string) {
  const [branchRows] = await pool.query<RowDataPacket[]>(
    'SELECT restaurant_id AS restaurantId FROM branches WHERE id = ? LIMIT 1',
    [branchId],
  );
  if (!branchRows[0]) throw new AppError(404, 'Branch not found');
  const restaurantId = branchRows[0].restaurantId as string;

  const [items] = await pool.query<RowDataPacket[]>(
    `SELECT mi.id AS menuItemId, mi.name, c.name AS categoryName,
            COALESCE(bmi.price_override, mi.base_price) AS posPrice,
            z.price_override AS zomatoPrice, COALESCE(z.is_available, 1) AS zomatoAvailable,
            s.price_override AS swiggyPrice, COALESCE(s.is_available, 1) AS swiggyAvailable
       FROM menu_items mi
       JOIN categories c ON c.id = mi.category_id
       LEFT JOIN branch_menu_items bmi ON bmi.menu_item_id = mi.id AND bmi.branch_id = ?
       LEFT JOIN platform_menu_overrides z ON z.menu_item_id = mi.id AND z.branch_id = ? AND z.platform = 'ZOMATO'
       LEFT JOIN platform_menu_overrides s ON s.menu_item_id = mi.id AND s.branch_id = ? AND s.platform = 'SWIGGY'
      WHERE mi.restaurant_id = ? AND mi.status = 'active'
      ORDER BY c.name ASC, mi.name ASC`,
    [branchId, branchId, branchId, restaurantId],
  );

  return items.map((r) => ({
    menuItemId: r.menuItemId,
    name: r.name,
    categoryName: r.categoryName,
    posPrice: Number(r.posPrice),
    zomatoPrice: r.zomatoPrice !== null && r.zomatoPrice !== undefined ? Number(r.zomatoPrice) : null,
    zomatoAvailable: Boolean(r.zomatoAvailable),
    swiggyPrice: r.swiggyPrice !== null && r.swiggyPrice !== undefined ? Number(r.swiggyPrice) : null,
    swiggyAvailable: Boolean(r.swiggyAvailable),
  }));
}

export async function savePlatformMenuOverrides(
  branchId: string,
  overrides: Array<{
    menuItemId: string;
    platform: 'ZOMATO' | 'SWIGGY';
    priceOverride: number | null;
    isAvailable: boolean;
  }>,
) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const ov of overrides) {
      await conn.query(
        `INSERT INTO platform_menu_overrides (id, branch_id, menu_item_id, platform, price_override, is_available, last_synced_at)
         VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
         ON DUPLICATE KEY UPDATE
           price_override = VALUES(price_override),
           is_available = VALUES(is_available),
           last_synced_at = CURRENT_TIMESTAMP`,
        [crypto.randomUUID(), branchId, ov.menuItemId, ov.platform, ov.priceOverride, ov.isAvailable ? 1 : 0],
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  return getPlatformMenuOverrides(branchId);
}

export async function retryIntegrationLog(branchId: string, logId: string) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT il.id, il.integration_id AS integrationId, il.event_type AS eventType,
            il.status, il.retry_count AS retryCount, pi.platform, pi.branch_id AS branchId
       FROM integration_logs il
       JOIN platform_integrations pi ON pi.id = il.integration_id
      WHERE il.id = ? AND pi.branch_id = ?
      LIMIT 1`,
    [logId, branchId],
  );
  const log = rows[0];
  if (!log) throw new AppError(404, 'Integration log not found for this branch');

  const nextRetry = Number(log.retryCount || 0) + 1;
  if (log.eventType === 'CATALOG_SYNC') {
    await syncBranchMenu(log.platform, branchId);
  }

  await pool.query(
    `UPDATE integration_logs
        SET status = 'SUCCESS',
            retry_count = ?,
            error_code = NULL,
            error_message = CONCAT(COALESCE(error_message, ''), ' [Retried #', ?, ' OK]')
      WHERE id = ?`,
    [nextRetry, nextRetry, logId],
  );

  return { id: logId, status: 'SUCCESS', retryCount: nextRetry };
}

export async function getSuperAdminIntegrationsHealth() {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT b.id AS branchId, b.name AS branchName, b.code AS branchCode, r.name AS restaurantName,
            pi.platform, pi.status AS integrationStatus, pi.last_synced_at AS lastSyncedAt,
            COALESCE((
              SELECT COUNT(*)
                FROM integration_logs il
               WHERE il.integration_id = pi.id AND il.status = 'FAILED'
            ), 0) AS failedCount
       FROM branches b
       JOIN restaurants r ON r.id = b.restaurant_id
       LEFT JOIN platform_integrations pi ON pi.branch_id = b.id
      WHERE b.status = 'active' AND r.status = 'active'
      ORDER BY r.name ASC, b.name ASC`,
  );

  const branchMap = new Map<string, {
    branchId: string;
    branchName: string;
    branchCode: string;
    restaurantName: string;
    zomatoStatus: 'Healthy' | 'Attention' | 'Not Connected';
    swiggyStatus: 'Healthy' | 'Attention' | 'Not Connected';
    lastSyncedAt: string | null;
    failedCount: number;
  }>();

  for (const row of rows) {
    let entry = branchMap.get(row.branchId);
    if (!entry) {
      entry = {
        branchId: row.branchId,
        branchName: row.branchName,
        branchCode: row.branchCode,
        restaurantName: row.restaurantName,
        zomatoStatus: 'Not Connected',
        swiggyStatus: 'Not Connected',
        lastSyncedAt: null,
        failedCount: 0,
      };
      branchMap.set(row.branchId, entry);
    }

    if (row.platform === 'ZOMATO' || row.platform === 'SWIGGY') {
      const fails = Number(row.failedCount || 0);
      entry.failedCount += fails;
      const health: 'Healthy' | 'Attention' =
        row.integrationStatus === 'ACTIVE' && fails === 0 ? 'Healthy' : 'Attention';
      if (row.platform === 'ZOMATO') entry.zomatoStatus = health;
      else entry.swiggyStatus = health;

      if (row.lastSyncedAt) {
        const iso = new Date(row.lastSyncedAt).toISOString();
        if (!entry.lastSyncedAt || iso > entry.lastSyncedAt) {
          entry.lastSyncedAt = iso;
        }
      }
    }
  }

  return [...branchMap.values()];
}
