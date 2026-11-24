import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { AppError } from '../../middleware/errorhandler';
import { requireBranchPermission, getAccessibleBranches } from '../organization/branch-access';
import type { ReportQuery } from './reports.schemas';

function round2(num: number): number {
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

function parseDateRange(from?: string, to?: string) {
  const now = new Date();
  let startDateStr: string;
  let endDateStr: string;

  if (from) {
    startDateStr = from.includes('T') ? from.split('T')[0] : from;
  } else {
    const d = new Date(now);
    d.setDate(d.getDate() - 30);
    startDateStr = d.toISOString().split('T')[0];
  }

  if (to) {
    endDateStr = to.includes('T') ? to.split('T')[0] : to;
  } else {
    endDateStr = now.toISOString().split('T')[0];
  }

  return {
    startDate: `${startDateStr} 00:00:00`,
    endDate: `${endDateStr} 23:59:59`,
    startDateOnly: startDateStr,
    endDateOnly: endDateStr,
  };
}

export interface ReportScope {
  isSuperAdmin: boolean;
  restaurantId?: string;
  branchIds: string[];
  allBranches: boolean;
}

export async function resolveReportScope(
  userId: string,
  userRole: string,
  requestedBranchId?: string,
  requestedRestaurantId?: string,
): Promise<ReportScope> {
  if (userRole === 'SUPER_ADMIN') {
    if (requestedBranchId) {
      const [b] = await pool.query<RowDataPacket[]>(
        "SELECT id, restaurant_id FROM branches WHERE id = ? AND status = 'active'",
        [requestedBranchId],
      );
      if (!b[0]) throw new AppError(404, 'Branch not found');
      return { isSuperAdmin: true, restaurantId: b[0].restaurant_id, branchIds: [requestedBranchId], allBranches: false };
    }
    if (requestedRestaurantId) {
      const [branches] = await pool.query<RowDataPacket[]>(
        "SELECT id FROM branches WHERE restaurant_id = ? AND status = 'active'",
        [requestedRestaurantId],
      );
      return {
        isSuperAdmin: true,
        restaurantId: requestedRestaurantId,
        branchIds: branches.map((r) => r.id),
        allBranches: false,
      };
    }
    const [all] = await pool.query<RowDataPacket[]>("SELECT id FROM branches WHERE status = 'active'");
    return { isSuperAdmin: true, branchIds: all.map((r) => r.id), allBranches: true };
  }

  if (userRole === 'OWNER') {
    const [restaurants] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM restaurants WHERE owner_user_id = ? AND status = 'active' LIMIT 1",
      [userId],
    );
    if (!restaurants[0]) throw new AppError(404, 'Restaurant not found');
    const restaurantId = restaurants[0].id;

    if (requestedBranchId) {
      const [b] = await pool.query<RowDataPacket[]>(
        "SELECT id FROM branches WHERE id = ? AND restaurant_id = ? AND status = 'active'",
        [requestedBranchId, restaurantId],
      );
      if (!b[0]) throw new AppError(403, 'Branch does not belong to your restaurant');
      return { isSuperAdmin: false, restaurantId, branchIds: [requestedBranchId], allBranches: false };
    }

    const [branches] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM branches WHERE restaurant_id = ? AND status = 'active'",
      [restaurantId],
    );
    return {
      isSuperAdmin: false,
      restaurantId,
      branchIds: branches.map((r) => r.id),
      allBranches: true,
    };
  }

  // Branch Staff (BRANCH_MANAGER, ACCOUNTANT)
  if (requestedBranchId) {
    await requireBranchPermission(userId, requestedBranchId, 'reports.view');
    const [b] = await pool.query<RowDataPacket[]>(
      "SELECT restaurant_id FROM branches WHERE id = ?",
      [requestedBranchId],
    );
    return {
      isSuperAdmin: false,
      restaurantId: b[0]?.restaurant_id,
      branchIds: [requestedBranchId],
      allBranches: false,
    };
  }

  const accessible = await getAccessibleBranches(userId);
  const authorizedBranches = accessible.filter((b) =>
    ['BRANCH_MANAGER', 'ACCOUNTANT', 'OWNER'].includes(b.role),
  );
  if (authorizedBranches.length === 0) {
    throw new AppError(403, 'Permission denied: No accessible branches for reports');
  }

  return {
    isSuperAdmin: false,
    restaurantId: authorizedBranches[0]?.restaurantId,
    branchIds: authorizedBranches.map((b) => b.id),
    allBranches: false,
  };
}

// -------------------------------------------------------------
// 1. Sales Report
// -------------------------------------------------------------
export async function getSalesReport(scope: ReportScope, query: ReportQuery) {
  if (scope.branchIds.length === 0) {
    return {
      summary: { totalOrders: 0, completedOrders: 0, cancelledOrders: 0, grossSales: 0, discountsTotal: 0, taxesTotal: 0, serviceChargeTotal: 0, roundOffTotal: 0, netRevenue: 0, averageOrderValue: 0 },
      dailyTrend: [],
      orderTypeBreakdown: [],
    };
  }

  const { startDate, endDate } = parseDateRange(query.from, query.to);
  let filterSql = 'o.branch_id IN (?) AND o.created_at >= ? AND o.created_at <= ?';
  const filterParams: any[] = [scope.branchIds, startDate, endDate];

  if (query.orderType) {
    filterSql += ' AND o.order_type = ?';
    filterParams.push(query.orderType);
  }

  // Overall summary
  const [sumRows] = await pool.query<RowDataPacket[]>(
    `SELECT
       COUNT(o.id) AS totalOrders,
       COALESCE(SUM(CASE WHEN o.status = 'COMPLETED' THEN 1 ELSE 0 END), 0) AS completedOrders,
       COALESCE(SUM(CASE WHEN o.status = 'CANCELLED' THEN 1 ELSE 0 END), 0) AS cancelledOrders,
       COALESCE(SUM(CASE WHEN o.status = 'COMPLETED' THEN o.subtotal ELSE 0 END), 0) AS grossSales,
       COALESCE(SUM(CASE WHEN o.status = 'COMPLETED' THEN o.discount_total ELSE 0 END), 0) AS discountsTotal,
       COALESCE(SUM(CASE WHEN o.status = 'COMPLETED' THEN o.tax_total ELSE 0 END), 0) AS taxesTotal,
       COALESCE(SUM(CASE WHEN o.status = 'COMPLETED' THEN o.service_charge ELSE 0 END), 0) AS serviceChargeTotal,
       COALESCE(SUM(CASE WHEN o.status = 'COMPLETED' THEN o.round_off ELSE 0 END), 0) AS roundOffTotal,
       COALESCE(SUM(CASE WHEN o.status = 'COMPLETED' THEN o.grand_total ELSE 0 END), 0) AS netRevenue
     FROM orders o
     WHERE ${filterSql}`,
    filterParams,
  );

  const s = sumRows[0] || {};
  const completedOrders = Number(s.completedOrders || 0);
  const netRevenue = round2(Number(s.netRevenue || 0));
  const averageOrderValue = completedOrders > 0 ? round2(netRevenue / completedOrders) : 0;

  // Daily Trend
  const [dailyRows] = await pool.query<RowDataPacket[]>(
    `SELECT
       DATE(o.created_at) AS date,
       COUNT(o.id) AS ordersCount,
       COALESCE(SUM(CASE WHEN o.status = 'COMPLETED' THEN 1 ELSE 0 END), 0) AS completedCount,
       COALESCE(SUM(CASE WHEN o.status = 'COMPLETED' THEN o.grand_total ELSE 0 END), 0) AS netSales
     FROM orders o
     WHERE ${filterSql}
     GROUP BY DATE(o.created_at)
     ORDER BY date ASC`,
    filterParams,
  );

  // Order Type Breakdown
  const [typeRows] = await pool.query<RowDataPacket[]>(
    `SELECT
       o.order_type AS orderType,
       COUNT(o.id) AS count,
       COALESCE(SUM(CASE WHEN o.status = 'COMPLETED' THEN o.grand_total ELSE 0 END), 0) AS totalAmount
     FROM orders o
     WHERE ${filterSql}
     GROUP BY o.order_type
     ORDER BY totalAmount DESC`,
    filterParams,
  );

  return {
    summary: {
      totalOrders: Number(s.totalOrders || 0),
      completedOrders,
      cancelledOrders: Number(s.cancelledOrders || 0),
      grossSales: round2(Number(s.grossSales || 0)),
      discountsTotal: round2(Number(s.discountsTotal || 0)),
      taxesTotal: round2(Number(s.taxesTotal || 0)),
      serviceChargeTotal: round2(Number(s.serviceChargeTotal || 0)),
      roundOffTotal: round2(Number(s.roundOffTotal || 0)),
      netRevenue,
      averageOrderValue,
    },
    dailyTrend: dailyRows.map((r) => ({
      date: r.date instanceof Date ? r.date.toISOString().split('T')[0] : String(r.date),
      ordersCount: Number(r.ordersCount),
      completedCount: Number(r.completedCount),
      netSales: round2(Number(r.netSales)),
      avgOrderValue: Number(r.completedCount) > 0 ? round2(Number(r.netSales) / Number(r.completedCount)) : 0,
    })),
    orderTypeBreakdown: typeRows.map((r) => ({
      orderType: r.orderType,
      count: Number(r.count),
      totalAmount: round2(Number(r.totalAmount)),
    })),
  };
}

// -------------------------------------------------------------
// 2. Products & Categories Reports
// -------------------------------------------------------------
export async function getProductsReport(scope: ReportScope, query: ReportQuery) {
  if (scope.branchIds.length === 0) return { totalCount: 0, products: [] };

  const { startDate, endDate } = parseDateRange(query.from, query.to);
  const params: any[] = [scope.branchIds, startDate, endDate];

  let catFilter = '';
  if (query.categoryId) {
    catFilter = ' AND mi.category_id = ?';
    params.push(query.categoryId);
  }

  const limit = Math.min(Number(query.limit) || 50, 200);
  const offset = Math.max(Number(query.offset) || 0, 0);

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       oi.menu_item_id AS menuItemId,
       COALESCE(oi.item_name_snapshot, mi.name) AS itemName,
       c.name AS categoryName,
       COALESCE(mi.cost_price, 0) AS costPrice,
       COUNT(DISTINCT o.id) AS ordersCount,
       SUM(oi.quantity) AS quantitySold,
       SUM(oi.line_total) AS grossRevenue
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     JOIN menu_items mi ON mi.id = oi.menu_item_id
     LEFT JOIN categories c ON c.id = mi.category_id
     WHERE o.branch_id IN (?)
       AND o.status = 'COMPLETED'
       AND o.created_at >= ?
       AND o.created_at <= ?
       ${catFilter}
     GROUP BY oi.menu_item_id, oi.item_name_snapshot, mi.name, c.name, mi.cost_price
     ORDER BY quantitySold DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );

  const products = rows.map((r) => {
    const qty = Number(r.quantitySold);
    const revenue = round2(Number(r.grossRevenue));
    const cost = round2(Number(r.costPrice) * qty);
    const profit = round2(revenue - cost);

    return {
      menuItemId: r.menuItemId,
      itemName: r.itemName,
      categoryName: r.categoryName || 'General',
      ordersCount: Number(r.ordersCount),
      quantitySold: qty,
      grossRevenue: revenue,
      costPrice: Number(r.costPrice),
      totalCost: cost,
      estimatedProfit: profit,
    };
  });

  return { totalCount: products.length, products };
}

export async function getCategoriesReport(scope: ReportScope, query: ReportQuery) {
  if (scope.branchIds.length === 0) return { totalRevenue: 0, categories: [] };

  const { startDate, endDate } = parseDateRange(query.from, query.to);

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       c.id AS categoryId,
       COALESCE(c.name, 'Uncategorized') AS categoryName,
       COUNT(DISTINCT mi.id) AS itemsCount,
       COALESCE(SUM(oi.quantity), 0) AS totalQuantitySold,
       COALESCE(SUM(oi.line_total), 0) AS totalRevenue
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     JOIN menu_items mi ON mi.id = oi.menu_item_id
     LEFT JOIN categories c ON c.id = mi.category_id
     WHERE o.branch_id IN (?)
       AND o.status = 'COMPLETED'
       AND o.created_at >= ?
       AND o.created_at <= ?
     GROUP BY c.id, c.name
     ORDER BY totalRevenue DESC`,
    [scope.branchIds, startDate, endDate],
  );

  let totalRevenue = 0;
  for (const r of rows) {
    totalRevenue += Number(r.totalRevenue);
  }
  totalRevenue = round2(totalRevenue);

  const categories = rows.map((r) => {
    const rev = round2(Number(r.totalRevenue));
    const pct = totalRevenue > 0 ? round2((rev / totalRevenue) * 100) : 0;
    return {
      categoryId: r.categoryId,
      categoryName: r.categoryName,
      itemsCount: Number(r.itemsCount),
      totalQuantitySold: Number(r.totalQuantitySold),
      totalRevenue: rev,
      percentageOfTotal: pct,
    };
  });

  return { totalRevenue, categories };
}

// -------------------------------------------------------------
// 3. Payments & Taxes Reports
// -------------------------------------------------------------
export async function getPaymentsReport(scope: ReportScope, query: ReportQuery) {
  if (scope.branchIds.length === 0) return { totalCollected: 0, methods: [], statuses: [] };

  const { startDate, endDate } = parseDateRange(query.from, query.to);

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       op.method,
       op.status,
       COUNT(op.id) AS count,
       COALESCE(SUM(op.amount), 0) AS totalAmount
     FROM order_payments op
     WHERE op.branch_id IN (?)
       AND op.paid_at >= ?
       AND op.paid_at <= ?
     GROUP BY op.method, op.status
     ORDER BY totalAmount DESC`,
    [scope.branchIds, startDate, endDate],
  );

  let totalCollected = 0;
  const methodMap = new Map<string, { method: string; count: number; totalAmount: number }>();
  const statusMap = new Map<string, { status: string; count: number; totalAmount: number }>();

  for (const r of rows) {
    const amount = round2(Number(r.totalAmount));
    if (r.status === 'COMPLETED') totalCollected += amount;

    const m = methodMap.get(r.method) ?? { method: r.method, count: 0, totalAmount: 0 };
    m.count += Number(r.count);
    m.totalAmount = round2(m.totalAmount + amount);
    methodMap.set(r.method, m);

    const st = statusMap.get(r.status) ?? { status: r.status, count: 0, totalAmount: 0 };
    st.count += Number(r.count);
    st.totalAmount = round2(st.totalAmount + amount);
    statusMap.set(r.status, st);
  }
  totalCollected = round2(totalCollected);

  const methods = Array.from(methodMap.values()).map((m) => ({
    ...m,
    percentage: totalCollected > 0 ? round2((m.totalAmount / totalCollected) * 100) : 0,
  }));

  return {
    totalCollected,
    methods,
    statuses: Array.from(statusMap.values()),
  };
}

export async function getTaxesReport(scope: ReportScope, query: ReportQuery) {
  if (scope.branchIds.length === 0) return { totalTaxCollected: 0, taxes: [] };

  const { startDate, endDate } = parseDateRange(query.from, query.to);

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       ot.tax_name AS taxName,
       ot.rate,
       COUNT(DISTINCT ot.order_id) AS ordersCount,
       COALESCE(SUM(ot.amount), 0) AS totalTaxCollected
     FROM order_taxes ot
     JOIN orders o ON o.id = ot.order_id
     WHERE o.branch_id IN (?)
       AND o.status = 'COMPLETED'
       AND o.created_at >= ?
       AND o.created_at <= ?
     GROUP BY ot.tax_name, ot.rate
     ORDER BY totalTaxCollected DESC`,
    [scope.branchIds, startDate, endDate],
  );

  let totalTaxCollected = 0;
  const taxes = rows.map((r) => {
    const amount = round2(Number(r.totalTaxCollected));
    totalTaxCollected += amount;
    return {
      taxName: r.taxName,
      rate: Number(r.rate),
      ordersCount: Number(r.ordersCount),
      totalTaxCollected: amount,
    };
  });

  return { totalTaxCollected: round2(totalTaxCollected), taxes };
}

// -------------------------------------------------------------
// 4. Expenses & Profit/Loss Reports
// -------------------------------------------------------------
export async function getExpensesReport(scope: ReportScope, query: ReportQuery) {
  if (scope.branchIds.length === 0) return { totalExpenses: 0, count: 0, categories: [], dailyTrend: [] };

  const { startDateOnly, endDateOnly } = parseDateRange(query.from, query.to);

  const [catRows] = await pool.query<RowDataPacket[]>(
    `SELECT
       e.category_id AS categoryId,
       ec.name AS categoryName,
       COUNT(e.id) AS count,
       COALESCE(SUM(e.amount), 0) AS totalAmount
     FROM expenses e
     JOIN expense_categories ec ON ec.id = e.category_id
     WHERE e.branch_id IN (?)
       AND e.status = 'active'
       AND e.expense_date >= ?
       AND e.expense_date <= ?
     GROUP BY e.category_id, ec.name
     ORDER BY totalAmount DESC`,
    [scope.branchIds, startDateOnly, endDateOnly],
  );

  let totalExpenses = 0;
  let totalCount = 0;
  for (const r of catRows) {
    totalExpenses += Number(r.totalAmount);
    totalCount += Number(r.count);
  }
  totalExpenses = round2(totalExpenses);

  const categories = catRows.map((r) => {
    const amt = round2(Number(r.totalAmount));
    return {
      categoryId: r.categoryId,
      categoryName: r.categoryName,
      count: Number(r.count),
      totalAmount: amt,
      percentage: totalExpenses > 0 ? round2((amt / totalExpenses) * 100) : 0,
    };
  });

  // Daily Trend
  const [dailyRows] = await pool.query<RowDataPacket[]>(
    `SELECT
       e.expense_date AS date,
       COUNT(e.id) AS count,
       COALESCE(SUM(e.amount), 0) AS totalAmount
     FROM expenses e
     WHERE e.branch_id IN (?)
       AND e.status = 'active'
       AND e.expense_date >= ?
       AND e.expense_date <= ?
     GROUP BY e.expense_date
     ORDER BY date ASC`,
    [scope.branchIds, startDateOnly, endDateOnly],
  );

  return {
    totalExpenses,
    count: totalCount,
    categories,
    dailyTrend: dailyRows.map((r) => ({
      date: r.date instanceof Date ? r.date.toISOString().split('T')[0] : String(r.date),
      count: Number(r.count),
      totalAmount: round2(Number(r.totalAmount)),
    })),
  };
}

export async function getProfitLossReport(scope: ReportScope, query: ReportQuery) {
  if (scope.branchIds.length === 0) {
    return {
      revenue: 0,
      cogs: 0,
      grossProfit: 0,
      operatingExpenses: 0,
      netProfit: 0,
      profitMargin: 0,
      branches: [],
    };
  }

  const { startDate, endDate, startDateOnly, endDateOnly } = parseDateRange(query.from, query.to);

  // 1. Revenue per branch directly from completed orders (never join order_items here to avoid multiplication)
  const [salesRows] = await pool.query<RowDataPacket[]>(
    `SELECT
       o.branch_id AS branchId,
       COALESCE(SUM(o.grand_total), 0) AS revenue
     FROM orders o
     WHERE o.branch_id IN (?)
       AND o.status = 'COMPLETED'
       AND o.created_at >= ?
       AND o.created_at <= ?
     GROUP BY o.branch_id`,
    [scope.branchIds, startDate, endDate],
  );

  // 2. Product-based COGS per branch from order items
  const [cogsRows] = await pool.query<RowDataPacket[]>(
    `SELECT
       o.branch_id AS branchId,
       COALESCE(SUM(oi.quantity * COALESCE(mi.cost_price, 0)), 0) AS cogs
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     JOIN menu_items mi ON mi.id = oi.menu_item_id
     WHERE o.branch_id IN (?)
       AND o.status = 'COMPLETED'
       AND o.created_at >= ?
       AND o.created_at <= ?
     GROUP BY o.branch_id`,
    [scope.branchIds, startDate, endDate],
  );

  // 3. Expenses per branch
  const [expRows] = await pool.query<RowDataPacket[]>(
    `SELECT
       e.branch_id AS branchId,
       COALESCE(SUM(e.amount), 0) AS totalExpenses
     FROM expenses e
     WHERE e.branch_id IN (?)
       AND e.status = 'active'
       AND e.expense_date >= ?
       AND e.expense_date <= ?
     GROUP BY e.branch_id`,
    [scope.branchIds, startDateOnly, endDateOnly],
  );

  const salesMap = new Map<string, number>(salesRows.map((r) => [r.branchId, round2(Number(r.revenue))]));
  const cogsMap = new Map<string, number>(cogsRows.map((r) => [r.branchId, round2(Number(r.cogs))]));
  const expMap = new Map<string, number>(expRows.map((r) => [r.branchId, round2(Number(r.totalExpenses))]));

  let totalRev = 0;
  let totalCogs = 0;
  let totalExp = 0;

  // Fetch branch names for all branches in scope
  const [allBranchRows] = await pool.query<RowDataPacket[]>(
    'SELECT id, name FROM branches WHERE id IN (?)',
    [scope.branchIds],
  );

  const branches = allBranchRows.map((b) => {
    const rev = salesMap.get(b.id) || 0;
    const cogs = cogsMap.get(b.id) || 0;
    const exp = expMap.get(b.id) || 0;
    const grossProfit = round2(rev - cogs);
    const netProfit = round2(grossProfit - exp);
    const margin = rev > 0 ? round2((netProfit / rev) * 100) : 0;

    totalRev += rev;
    totalCogs += cogs;
    totalExp += exp;

    return {
      branchId: b.id,
      branchName: b.name,
      revenue: rev,
      cogs,
      grossProfit,
      operatingExpenses: exp,
      netProfit,
      profitMargin: margin,
    };
  });

  totalRev = round2(totalRev);
  totalCogs = round2(totalCogs);
  totalExp = round2(totalExp);
  const grossProfit = round2(totalRev - totalCogs);
  const netProfit = round2(grossProfit - totalExp);
  const profitMargin = totalRev > 0 ? round2((netProfit / totalRev) * 100) : 0;

  return {
    revenue: totalRev,
    cogs: totalCogs,
    grossProfit,
    operatingExpenses: totalExp,
    netProfit,
    profitMargin,
    branches,
  };
}

// -------------------------------------------------------------
// 5. Inventory & Purchases Reports
// -------------------------------------------------------------
export async function getInventoryReport(scope: ReportScope) {
  if (scope.branchIds.length === 0) {
    return { totalItems: 0, lowStockCount: 0, totalValuation: 0, lowStockAlerts: [], items: [] };
  }

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       ii.id AS itemId,
       ii.name AS itemName,
       ii.sku,
       ii.unit,
       ii.reorder_level AS reorderLevel,
       bi.on_hand_qty AS onHandQty,
       bi.avg_unit_cost AS avgUnitCost,
       (bi.on_hand_qty * bi.avg_unit_cost) AS valuation,
       b.id AS branchId,
       b.name AS branchName
     FROM branch_inventory bi
     JOIN inventory_items ii ON ii.id = bi.inventory_item_id
     JOIN branches b ON b.id = bi.branch_id
     WHERE bi.branch_id IN (?) AND ii.status = 'active'
     ORDER BY ii.name ASC`,
    [scope.branchIds],
  );

  let totalValuation = 0;
  let lowStockCount = 0;
  const lowStockAlerts: any[] = [];

  const items = rows.map((r) => {
    const onHand = Number(r.onHandQty);
    const reorder = Number(r.reorderLevel);
    const val = round2(Number(r.valuation));
    totalValuation += val;

    const isLowStock = onHand <= reorder;
    if (isLowStock) {
      lowStockCount++;
      lowStockAlerts.push({
        itemId: r.itemId,
        itemName: r.itemName,
        sku: r.sku,
        unit: r.unit,
        branchId: r.branchId,
        branchName: r.branchName,
        onHandQty: onHand,
        reorderLevel: reorder,
        deficit: round2(reorder - onHand),
      });
    }

    return {
      itemId: r.itemId,
      itemName: r.itemName,
      sku: r.sku,
      unit: r.unit,
      branchId: r.branchId,
      branchName: r.branchName,
      onHandQty: onHand,
      reorderLevel: reorder,
      avgUnitCost: round2(Number(r.avgUnitCost)),
      valuation: val,
      isLowStock,
    };
  });

  return {
    totalItems: items.length,
    lowStockCount,
    totalValuation: round2(totalValuation),
    lowStockAlerts,
    items,
  };
}

export async function getPurchasesReport(scope: ReportScope, query: ReportQuery) {
  if (scope.branchIds.length === 0) return { totalPurchases: 0, poCount: 0, suppliers: [], statuses: [] };

  const { startDate, endDate } = parseDateRange(query.from, query.to);

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       po.supplier_id AS supplierId,
       COALESCE(s.name, 'Unknown Supplier') AS supplierName,
       po.status,
       COUNT(po.id) AS count,
       COALESCE(SUM(po.total_amount), 0) AS totalAmount
     FROM purchase_orders po
     LEFT JOIN suppliers s ON s.id = po.supplier_id
     WHERE po.branch_id IN (?)
       AND po.created_at >= ?
       AND po.created_at <= ?
     GROUP BY po.supplier_id, s.name, po.status
     ORDER BY totalAmount DESC`,
    [scope.branchIds, startDate, endDate],
  );

  let totalPurchases = 0;
  let poCount = 0;
  const supplierMap = new Map<string, { supplierId: string; supplierName: string; poCount: number; totalPurchased: number }>();
  const statusMap = new Map<string, { status: string; count: number; totalAmount: number }>();

  for (const r of rows) {
    const amt = round2(Number(r.totalAmount));
    const c = Number(r.count);
    totalPurchases += amt;
    poCount += c;

    const supp = supplierMap.get(r.supplierId) ?? {
      supplierId: r.supplierId,
      supplierName: r.supplierName,
      poCount: 0,
      totalPurchased: 0,
    };
    supp.poCount += c;
    supp.totalPurchased = round2(supp.totalPurchased + amt);
    supplierMap.set(r.supplierId, supp);

    const st = statusMap.get(r.status) ?? { status: r.status, count: 0, totalAmount: 0 };
    st.count += c;
    st.totalAmount = round2(st.totalAmount + amt);
    statusMap.set(r.status, st);
  }

  return {
    totalPurchases: round2(totalPurchases),
    poCount,
    suppliers: Array.from(supplierMap.values()),
    statuses: Array.from(statusMap.values()),
  };
}

// -------------------------------------------------------------
// 6. Customers Report
// -------------------------------------------------------------
export async function getCustomersReport(scope: ReportScope, query: ReportQuery) {
  if (scope.branchIds.length === 0) {
    return { totalCustomers: 0, newCustomers: 0, repeatCustomers: 0, repeatRate: 0, topCustomers: [] };
  }

  const { startDate, endDate } = parseDateRange(query.from, query.to);

  // Total customers associated with restaurant
  const [totalRows] = await pool.query<RowDataPacket[]>(
    'SELECT COUNT(id) AS totalCustomers FROM customers WHERE restaurant_id = ?',
    [scope.restaurantId || ''],
  );
  const totalCustomers = Number(totalRows[0]?.totalCustomers || 0);

  // New customers registered in date range
  const [newRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(id) AS newCustomers FROM customers
     WHERE restaurant_id = ? AND created_at >= ? AND created_at <= ?`,
    [scope.restaurantId || '', startDate, endDate],
  );
  const newCustomers = Number(newRows[0]?.newCustomers || 0);

  // Customer order activity in scope
  const [orderRows] = await pool.query<RowDataPacket[]>(
    `SELECT
       c.id AS customerId,
       c.name,
       c.mobile,
       c.email,
       COUNT(o.id) AS totalOrders,
       COALESCE(SUM(o.grand_total), 0) AS totalSpend,
       MAX(o.created_at) AS lastOrderDate,
       COALESCE(AVG(o.grand_total), 0) AS averageOrderValue
     FROM customers c
     JOIN orders o ON o.customer_id = c.id
     WHERE o.branch_id IN (?)
       AND o.status = 'COMPLETED'
       AND o.created_at >= ?
       AND o.created_at <= ?
     GROUP BY c.id, c.name, c.mobile, c.email
     ORDER BY totalSpend DESC
     LIMIT 50`,
    [scope.branchIds, startDate, endDate],
  );

  let repeatCustomers = 0;
  const topCustomers = orderRows.map((r) => {
    const orders = Number(r.totalOrders);
    if (orders >= 2) repeatCustomers++;
    return {
      customerId: r.customerId,
      name: r.name,
      mobile: r.mobile,
      email: r.email,
      totalOrders: orders,
      totalSpend: round2(Number(r.totalSpend)),
      averageOrderValue: round2(Number(r.averageOrderValue)),
      lastOrderDate: r.lastOrderDate instanceof Date ? r.lastOrderDate.toISOString() : r.lastOrderDate,
    };
  });

  const activeCustomerCount = topCustomers.length;
  const repeatRate = activeCustomerCount > 0 ? round2((repeatCustomers / activeCustomerCount) * 100) : 0;

  return {
    totalCustomers,
    newCustomers,
    repeatCustomers,
    repeatRate,
    topCustomers,
  };
}

// -------------------------------------------------------------
// 7. Branches Comparison Report
// -------------------------------------------------------------
export async function getBranchesComparisonReport(scope: ReportScope, query: ReportQuery) {
  if (scope.branchIds.length === 0) return [];

  const { startDate, endDate, startDateOnly, endDateOnly } = parseDateRange(query.from, query.to);

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       b.id AS branchId,
       b.name AS branchName,
       b.code AS branchCode,
       r.name AS restaurantName,
       COUNT(DISTINCT o.id) AS totalOrders,
       COALESCE(SUM(CASE WHEN o.status = 'COMPLETED' THEN 1 ELSE 0 END), 0) AS completedOrders,
       COALESCE(SUM(CASE WHEN o.status = 'COMPLETED' THEN o.grand_total ELSE 0 END), 0) AS totalRevenue,
       (
         SELECT COALESCE(SUM(e.amount), 0)
         FROM expenses e
         WHERE e.branch_id = b.id
           AND e.status = 'active'
           AND e.expense_date >= ?
           AND e.expense_date <= ?
       ) AS totalExpenses,
       (
         SELECT COUNT(emp.id)
         FROM employees emp
         WHERE emp.branch_id = b.id
           AND emp.status = 'active'
       ) AS activeStaffCount
     FROM branches b
     JOIN restaurants r ON r.id = b.restaurant_id
     LEFT JOIN orders o ON o.branch_id = b.id AND o.created_at >= ? AND o.created_at <= ?
     WHERE b.id IN (?)
     GROUP BY b.id, b.name, b.code, r.name
     ORDER BY totalRevenue DESC`,
    [startDateOnly, endDateOnly, startDate, endDate, scope.branchIds],
  );

  return rows.map((r) => {
    const rev = round2(Number(r.totalRevenue));
    const exp = round2(Number(r.totalExpenses));
    const comp = Number(r.completedOrders);
    const net = round2(rev - exp);

    return {
      branchId: r.branchId,
      branchName: r.branchName,
      branchCode: r.branchCode,
      restaurantName: r.restaurantName,
      totalOrders: Number(r.totalOrders),
      completedOrders: comp,
      totalRevenue: rev,
      totalExpenses: exp,
      netProfit: net,
      averageOrderValue: comp > 0 ? round2(rev / comp) : 0,
      activeStaffCount: Number(r.activeStaffCount),
    };
  });
}

// -------------------------------------------------------------
// 8. CSV Exporter Utility
// -------------------------------------------------------------
function toCsvString(headers: string[], rows: any[][]): string {
  const escapeCell = (val: any): string => {
    if (val === null || val === undefined) return '""';
    const s = String(val).replace(/"/g, '""');
    return `"${s}"`;
  };

  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(',')),
  ];
  return lines.join('\r\n');
}

export async function generateExport(scope: ReportScope, type: string, query: ReportQuery) {
  switch (type) {
    case 'sales': {
      const data = await getSalesReport(scope, query);
      const headers = ['Date', 'Orders Count', 'Completed Orders', 'Net Sales (INR)', 'Avg Order Value (INR)'];
      const rows = data.dailyTrend.map((d) => [d.date, d.ordersCount, d.completedCount, d.netSales, d.avgOrderValue]);
      return {
        summary: data.summary,
        csv: toCsvString(headers, rows),
        data,
      };
    }
    case 'products': {
      const data = await getProductsReport(scope, query);
      const headers = ['Item Name', 'Category', 'Orders Count', 'Quantity Sold', 'Gross Revenue (INR)', 'Unit Cost (INR)', 'Total Cost (INR)', 'Estimated Profit (INR)'];
      const rows = data.products.map((p) => [p.itemName, p.categoryName, p.ordersCount, p.quantitySold, p.grossRevenue, p.costPrice, p.totalCost, p.estimatedProfit]);
      return {
        summary: { totalProducts: data.totalCount },
        csv: toCsvString(headers, rows),
        data,
      };
    }
    case 'categories': {
      const data = await getCategoriesReport(scope, query);
      const headers = ['Category Name', 'Items Count', 'Quantity Sold', 'Total Revenue (INR)', 'Percentage of Total (%)'];
      const rows = data.categories.map((c) => [c.categoryName, c.itemsCount, c.totalQuantitySold, c.totalRevenue, c.percentageOfTotal]);
      return {
        summary: { totalRevenue: data.totalRevenue },
        csv: toCsvString(headers, rows),
        data,
      };
    }
    case 'payments': {
      const data = await getPaymentsReport(scope, query);
      const headers = ['Payment Method', 'Count', 'Total Amount (INR)', 'Percentage (%)'];
      const rows = data.methods.map((m) => [m.method, m.count, m.totalAmount, m.percentage]);
      return {
        summary: { totalCollected: data.totalCollected },
        csv: toCsvString(headers, rows),
        data,
      };
    }
    case 'taxes': {
      const data = await getTaxesReport(scope, query);
      const headers = ['Tax Name', 'Rate (%)', 'Orders Count', 'Total Tax Collected (INR)'];
      const rows = data.taxes.map((t) => [t.taxName, t.rate, t.ordersCount, t.totalTaxCollected]);
      return {
        summary: { totalTaxCollected: data.totalTaxCollected },
        csv: toCsvString(headers, rows),
        data,
      };
    }
    case 'expenses': {
      const data = await getExpensesReport(scope, query);
      const headers = ['Category', 'Expense Count', 'Total Amount (INR)', 'Percentage (%)'];
      const rows = data.categories.map((c) => [c.categoryName, c.count, c.totalAmount, c.percentage]);
      return {
        summary: { totalExpenses: data.totalExpenses, count: data.count },
        csv: toCsvString(headers, rows),
        data,
      };
    }
    case 'profit-loss': {
      const data = await getProfitLossReport(scope, query);
      const headers = ['Branch Name', 'Revenue (INR)', 'COGS (INR)', 'Gross Profit (INR)', 'Operating Expenses (INR)', 'Net Profit (INR)', 'Profit Margin (%)'];
      const rows = data.branches.map((b) => [b.branchName, b.revenue, b.cogs, b.grossProfit, b.operatingExpenses, b.netProfit, b.profitMargin]);
      return {
        summary: {
          revenue: data.revenue,
          cogs: data.cogs,
          grossProfit: data.grossProfit,
          operatingExpenses: data.operatingExpenses,
          netProfit: data.netProfit,
          profitMargin: data.profitMargin,
        },
        csv: toCsvString(headers, rows),
        data,
      };
    }
    case 'inventory': {
      const data = await getInventoryReport(scope);
      const headers = ['Item Name', 'SKU', 'Unit', 'Branch', 'On Hand Qty', 'Reorder Level', 'Unit Cost (INR)', 'Valuation (INR)', 'Status'];
      const rows = data.items.map((i) => [i.itemName, i.sku || 'N/A', i.unit, i.branchName, i.onHandQty, i.reorderLevel, i.avgUnitCost, i.valuation, i.isLowStock ? 'LOW STOCK' : 'OK']);
      return {
        summary: { totalItems: data.totalItems, lowStockCount: data.lowStockCount, totalValuation: data.totalValuation },
        csv: toCsvString(headers, rows),
        data,
      };
    }
    case 'purchases': {
      const data = await getPurchasesReport(scope, query);
      const headers = ['Supplier Name', 'PO Count', 'Total Purchased (INR)'];
      const rows = data.suppliers.map((s) => [s.supplierName, s.poCount, s.totalPurchased]);
      return {
        summary: { totalPurchases: data.totalPurchases, poCount: data.poCount },
        csv: toCsvString(headers, rows),
        data,
      };
    }
    case 'customers': {
      const data = await getCustomersReport(scope, query);
      const headers = ['Customer Name', 'Mobile', 'Email', 'Total Orders', 'Total Spend (INR)', 'Avg Order Value (INR)', 'Last Order Date'];
      const rows = data.topCustomers.map((c) => [c.name, c.mobile, c.email || 'N/A', c.totalOrders, c.totalSpend, c.averageOrderValue, c.lastOrderDate]);
      return {
        summary: { totalCustomers: data.totalCustomers, newCustomers: data.newCustomers, repeatCustomers: data.repeatCustomers, repeatRate: data.repeatRate },
        csv: toCsvString(headers, rows),
        data,
      };
    }
    case 'branches-comparison': {
      const data = await getBranchesComparisonReport(scope, query);
      const headers = ['Branch Name', 'Code', 'Restaurant', 'Orders', 'Revenue (INR)', 'Expenses (INR)', 'Net Profit (INR)', 'Avg Order Value (INR)', 'Active Staff'];
      const rows = data.map((b) => [b.branchName, b.branchCode, b.restaurantName, b.totalOrders, b.totalRevenue, b.totalExpenses, b.netProfit, b.averageOrderValue, b.activeStaffCount]);
      return {
        summary: { totalBranches: data.length },
        csv: toCsvString(headers, rows),
        data,
      };
    }
    default:
      throw new AppError(400, `Unsupported report export type: ${type}`);
  }
}
