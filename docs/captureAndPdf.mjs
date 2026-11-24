/**
 * Emily Cafe — Screenshot Capture + PDF Generator
 * Run:  node docs/captureAndPdf.mjs
 * Requires: playwright already installed (backend/node_modules/playwright)
 */
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SCREENSHOTS_DIR = path.join(__dirname, 'screenshots');
const PDF_PATH = path.join(__dirname, 'Emily_Cafe_Project_Overview.pdf');

fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });

const BASE = 'http://localhost:3000';
const OWNER_EMAIL = 'admin@emilycafe.com';
const OWNER_PASS  = 'SuperAdmin@123';

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────
async function ss(page, name) {
  const dest = path.join(SCREENSHOTS_DIR, `${name}.png`);
  await page.screenshot({ path: dest, fullPage: false });
  console.log(`  ✔ screenshot: ${name}.png`);
  return dest;
}

function imgSrc(name) {
  const p = path.join(SCREENSHOTS_DIR, `${name}.png`);
  if (!fs.existsSync(p)) return null;
  const b64 = fs.readFileSync(p).toString('base64');
  return `data:image/png;base64,${b64}`;
}

// ─────────────────────────────────────────────
// PHASE 1 — Capture Screenshots
// ─────────────────────────────────────────────
async function capture() {
  console.log('\n📸 PHASE 1: Capturing screenshots …\n');
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();

  async function goto(url, waitFor = 'networkidle') {
    await page.goto(url, { waitUntil: waitFor, timeout: 20000 });
    await page.waitForTimeout(1500);
  }

  // Public pages
  await goto(`${BASE}/`);
  await ss(page, '01_landing');

  await goto(`${BASE}/login`);
  await ss(page, '02_login');

  await goto(`${BASE}/register-restaurant`);
  await ss(page, '03_register');

  // Log in programmatically
  await goto(`${BASE}/login`);
  await page.fill('input[type="email"]', OWNER_EMAIL);
  await page.fill('input[type="password"]', OWNER_PASS);
  await page.click('button[type="submit"]');
  await page.waitForURL(/dashboard/, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(2000);
  await ss(page, '04_dashboard');

  // Dashboard sub-pages
  const dashPages = [
    ['pos',          '05_pos'],
    ['kitchen',      '06_kitchen'],
    ['tables',       '07_tables'],
    ['orders',       '08_orders'],
    ['menu',         '09_menu'],
    ['customers',    '10_customers'],
    ['reservations', '11_reservations'],
    ['inventory',    '12_inventory'],
    ['purchases',    '13_purchases'],
    ['recipes',      '14_recipes'],
    ['expenses',     '15_expenses'],
    ['staff',        '16_staff'],
    ['team',         '17_team'],
    ['reports',      '18_reports'],
    ['settings',     '19_settings'],
    ['audit-logs',   '20_audit'],
    ['integrations', '21_integrations'],
    ['attendance',   '22_attendance'],
    ['suppliers',    '23_suppliers'],
  ];

  for (const [sub, name] of dashPages) {
    try {
      await goto(`${BASE}/dashboard/${sub}`, 'domcontentloaded');
      await page.waitForTimeout(2000);
      await ss(page, name);
    } catch (e) {
      console.warn(`  ⚠ skipped ${sub}: ${e.message.slice(0, 60)}`);
    }
  }

  // Super Admin
  try {
    await goto(`${BASE}/super-admin`, 'domcontentloaded');
    await page.waitForTimeout(2000);
    await ss(page, '24_super_admin');
  } catch (e) {
    console.warn('  ⚠ skipped super-admin:', e.message.slice(0, 60));
  }

  await browser.close();
  console.log('\n✅ All screenshots captured.\n');
}

// ─────────────────────────────────────────────
// PHASE 2 — Build HTML
// ─────────────────────────────────────────────
function screenshotFigure(name, caption) {
  const src = imgSrc(name);
  if (!src) return `<div class="no-ss">Screenshot not available: ${caption}</div>`;
  return `
    <figure class="ss-figure">
      <img src="${src}" alt="${caption}" />
      <figcaption>${caption}</figcaption>
    </figure>`;
}

function buildHtml() {
  const now = new Date().toLocaleDateString('en-IN', { year:'numeric', month:'long', day:'numeric' });

  const tables = [
    ['Auth & Sessions', 'users, refresh_tokens, password_resets'],
    ['Organization', 'restaurants, branches, branch_users'],
    ['Dynamic RBAC', 'roles, permissions, role_permissions'],
    ['Dining & Tables', 'dining_areas, restaurant_tables'],
    ['Menu', 'categories, menu_items, menu_item_variants, menu_item_addon_groups, menu_item_addons, branch_menu_items'],
    ['Orders', 'orders, order_items, order_item_customizations, order_payments, order_taxes, order_discounts'],
    ['KOT & Kitchen', 'kots, kot_items, kitchen_stations'],
    ['Customers & Reservations', 'customers, reservations'],
    ['Inventory & Supply Chain', 'inventory_items, branch_inventory, inventory_transactions, suppliers, purchases, purchase_items, stock_transfers, stock_transfer_items'],
    ['Recipes', 'recipes, recipe_items'],
    ['Expenses & Staff', 'expense_categories, expenses, employees, attendance, leaves'],
    ['SaaS Subscriptions', 'subscription_plans, subscriptions, subscription_payments, subscription_reminder_logs'],
    ['Settings & Notifications', 'settings, notifications'],
    ['Audit & Integrations', 'audit_logs, platform_integrations, external_orders, integration_logs, settlements'],
    ['File Uploads', 'uploads (filesystem, UUID filenames)'],
    ['Backups & 2FA', 'backup_logs (users.totp_secret_encrypted, users.totp_enabled)'],
  ];

  const apiRows = [
    ['POST', '/api/auth/signup', 'Public', 'Register new user'],
    ['POST', '/api/auth/login', 'Public (rate-limited)', 'Login, returns JWT + HttpOnly refresh cookie'],
    ['POST', '/api/auth/2fa/setup', 'Auth', 'Generate TOTP secret & QR URI'],
    ['POST', '/api/auth/2fa/verify-enable', 'Auth', 'Confirm TOTP code and enable 2FA'],
    ['POST', '/api/auth/2fa/verify-login', 'Public', 'Verify 2FA OTP to complete login'],
    ['POST', '/api/auth/2fa/disable', 'Auth', 'Disable 2FA (requires password)'],
    ['GET',  '/api/org/restaurants', 'Auth', 'List owner\'s restaurants'],
    ['POST', '/api/org/restaurants', 'Auth', 'Register new restaurant'],
    ['GET',  '/api/org/branches', 'Auth', 'List branches (scoped to restaurant)'],
    ['POST', '/api/org/branches', 'Auth OWNER', 'Create branch'],
    ['GET',  '/api/org/branches/:branchId/members', 'Auth', 'List branch staff'],
    ['POST', '/api/org/branches/:branchId/members', 'Auth OWNER/BRANCH_MANAGER', 'Add staff member'],
    ['GET',  '/api/org/roles', 'Auth OWNER/SUPER_ADMIN', 'List custom roles'],
    ['POST', '/api/org/roles', 'Auth OWNER/SUPER_ADMIN', 'Create custom role'],
    ['GET',  '/api/menu/:restaurantId', 'Auth', 'Full menu with categories & items'],
    ['POST', '/api/menu/:restaurantId/categories', 'Auth OWNER', 'Create category'],
    ['POST', '/api/menu/:restaurantId/items', 'Auth OWNER', 'Create menu item'],
    ['PUT',  '/api/menu/:restaurantId/items/:itemId/options', 'Auth OWNER', 'Set variants & add-ons'],
    ['GET',  '/api/orders/open', 'Auth', 'List all open running orders'],
    ['POST', '/api/orders', 'Auth', 'Create new order'],
    ['POST', '/api/orders/:id/items', 'Auth', 'Add items to running order'],
    ['POST', '/api/orders/:id/send-kot', 'Auth', 'Send KOT to kitchen (multi-KOT aware)'],
    ['POST', '/api/orders/:id/pay', 'Auth', 'Complete payment & close order'],
    ['GET',  '/api/kots', 'Auth KITCHEN_STAFF', 'Live KOT feed (station-filtered)'],
    ['PATCH', '/api/kots/:id/status', 'Auth KITCHEN_STAFF', 'Update KOT status (New→Preparing→Ready)'],
    ['GET',  '/api/tables/branches/:branchId/areas', 'Auth', 'Dining areas with tables'],
    ['POST', '/api/tables/branches/:branchId/areas', 'Auth', 'Create dining area'],
    ['GET',  '/api/billing/:orderId/invoice', 'Auth', 'Generate invoice'],
    ['POST', '/api/billing/payments', 'Auth CASHIER', 'Record payment split'],
    ['GET',  '/api/customers', 'Auth', 'Paginated customer list'],
    ['GET',  '/api/reservations', 'Auth', 'Upcoming reservations'],
    ['POST', '/api/inventory', 'Auth', 'Create inventory item'],
    ['GET',  '/api/inventory/low-stock', 'Auth', 'Low-stock alerts'],
    ['POST', '/api/inventory/transfers', 'Auth', 'Inter-branch stock transfer'],
    ['GET',  '/api/suppliers', 'Auth', 'Supplier list'],
    ['POST', '/api/purchases', 'Auth', 'Record purchase order'],
    ['GET',  '/api/recipes', 'Auth', 'Recipe list with ingredients'],
    ['GET',  '/api/expenses', 'Auth ACCOUNTANT', 'Branch expenses'],
    ['POST', '/api/expenses', 'Auth ACCOUNTANT', 'Record expense'],
    ['GET',  '/api/staff', 'Auth BRANCH_MANAGER', 'Staff roster'],
    ['GET',  '/api/staff/attendance', 'Auth', 'Attendance records'],
    ['GET',  '/api/reports/sales', 'Auth', 'Daily/monthly sales summary'],
    ['GET',  '/api/reports/products', 'Auth', 'Top-selling items'],
    ['GET',  '/api/reports/expenses', 'Auth', 'Expense breakdown'],
    ['GET',  '/api/reports/profit-loss', 'Auth', 'P&L statement'],
    ['GET',  '/api/reports/export', 'Auth', 'CSV export of any report'],
    ['GET',  '/api/audit-logs', 'Auth OWNER/SUPER_ADMIN', 'Immutable audit trail'],
    ['GET',  '/api/notifications', 'Auth', 'In-app notification feed'],
    ['GET',  '/api/settings', 'Auth', 'Restaurant/branch settings'],
    ['PUT',  '/api/settings', 'Auth OWNER', 'Update settings'],
    ['POST', '/api/uploads/:category', 'Auth', 'Secure file upload (MIME + size validated)'],
    ['GET',  '/api/super-admin/restaurants', 'SUPER_ADMIN', 'All restaurants platform-wide'],
    ['POST', '/api/super-admin/subscriptions', 'SUPER_ADMIN', 'Assign subscription plan'],
    ['GET',  '/api/super-admin/backups', 'SUPER_ADMIN', 'Backup log history'],
    ['POST', '/api/super-admin/backups/run', 'SUPER_ADMIN', 'Trigger manual database backup'],
    ['POST', '/api/super-admin/jobs/run-expiry-check', 'SUPER_ADMIN', 'Manual subscription expiry scan'],
    ['GET',  '/api/integrations', 'Auth', 'Connected platforms (Zomato, Swiggy)'],
    ['POST', '/api/integrations/connect', 'Auth OWNER', 'Connect delivery platform'],
  ];

  const roles = [
    ['OWNER', 'Full access to restaurant (all branches). Can manage staff, menu, settings, billing, reports.'],
    ['BRANCH_MANAGER', 'Full branch-level access. Manages staff, tables, orders, inventory.'],
    ['CASHIER', 'POS access — create orders, process payments, generate invoices.'],
    ['WAITER', 'Take table orders, send KOTs, view table status.'],
    ['KITCHEN_STAFF', 'View KOT display, update KOT status (New → Preparing → Ready).'],
    ['INVENTORY_MANAGER', 'Manage inventory items, stock, transfers, purchases, suppliers.'],
    ['ACCOUNTANT', 'View & record expenses, access financial reports, P&L.'],
    ['Custom Role', 'Owner-defined roles with granular permission matrix (via roles/permissions/role_permissions tables).'],
    ['SUPER_ADMIN', 'Platform-wide access — all restaurants, subscriptions, backups, 2FA enforcement.'],
  ];

  const moduleRows = [
    { name: 'Landing & Auth', ss: '01_landing', desc: 'Public marketing landing page with cafe branding, feature highlights, and CTA. Secure login with rate limiting, CSRF protection, HttpOnly JWT refresh cookies, 2FA OTP flow, and idle-session auto-logout.' },
    { name: 'Restaurant Registration', ss: '03_register', desc: 'Multi-step onboarding wizard — restaurant name, address, cuisine type, branch setup, and owner profile creation.' },
    { name: 'Owner Dashboard', ss: '04_dashboard', desc: 'Real-time stats panel: today\'s revenue, order count, table occupancy, low-stock alerts, upcoming reservations, and recent activity feed. All data scoped to the authenticated restaurant.' },
    { name: 'POS — Running Orders & Multi-KOT', ss: '05_pos', desc: 'Full-featured Point-of-Sale: table selector, item cart with variants/add-ons, multi-KOT per order (new items added after first KOT fire get a fresh KOT), payment split, and invoice print.' },
    { name: 'Kitchen Display System (KDS)', ss: '06_kitchen', desc: 'Live KOT board with per-station filter (Main Kitchen, Pizza Station, Beverage, etc.). Staff updates status New→Preparing→Ready. Auto-refresh every 15 seconds.' },
    { name: 'Tables & Dining Areas', ss: '07_tables', desc: 'Interactive table floor plan. Create dining areas, assign tables, track real-time status (Available / Occupied / Reserved / Cleaning). QR code generator for contactless ordering.' },
    { name: 'Order Management', ss: '08_orders', desc: 'Paginated order history with filters (date, type, status). Detailed order view with line items, KOT timeline, payment breakdown, and invoice download.' },
    { name: 'Menu Management', ss: '09_menu', desc: 'Category & item tree. Each item supports base price, tax rate, description, image upload, variants (size, type) with price delta, and add-on groups (extras, toppings). Branch-level menu overrides.' },
    { name: 'Customer Directory', ss: '10_customers', desc: 'CRM with customer profiles, visit count, lifetime value, last order date, loyalty tags. Search and filter by name, phone, or email.' },
    { name: 'Reservations', ss: '11_reservations', desc: 'Calendar-based reservation management. Create, confirm, modify, or cancel bookings. Table assignment, guest count, and special instructions. Status flow: Pending → Confirmed → Seated → Completed.' },
    { name: 'Inventory & Stock', ss: '12_inventory', desc: 'Item catalogue with unit, category, reorder level, and current stock. Low-stock dashboard. Inter-branch stock transfers with approval flow. Full transaction history.' },
    { name: 'Purchase Orders', ss: '13_purchases', desc: 'Supplier-linked purchase orders with line items, quantity, unit cost, total, and status (Draft → Ordered → Received). Auto-updates branch inventory on receipt.' },
    { name: 'Recipes & COGS', ss: '14_recipes', desc: 'Link menu items to ingredient recipes. Tracks unit consumption, batch yield, and cost-of-goods-sold (COGS) for P&L accuracy.' },
    { name: 'Expenses', ss: '15_expenses', desc: 'Branch expense tracker with custom categories, payment method, attachment upload, and date filter. Used in P&L reports for net profit calculation.' },
    { name: 'Staff & Attendance', ss: '16_staff', desc: 'Employee profiles with designation, department, joining date, and salary. Daily attendance check-in/check-out, leave requests, and approval workflow.' },
    { name: 'Team & Custom Roles', ss: '17_team', desc: 'Branch staff roster. Assign built-in roles or custom roles with granular permission matrix. Each permission toggled individually per custom role.' },
    { name: 'Reports & Analytics', ss: '18_reports', desc: 'Sales summary (daily/monthly, AOV, discounts, net revenue), top products, category breakdown, payment method split, tax report, expense breakdown, and P&L. Owners see consolidated multi-branch view. CSV export for all reports.' },
    { name: 'Settings', ss: '19_settings', desc: 'Restaurant-level and branch-level configuration: GST/tax settings, invoice template, service charge, currency, timezone, and notification preferences.' },
    { name: 'Audit Logs', ss: '20_audit', desc: 'Immutable append-only audit trail: actor, action, module, record ID, before/after JSON snapshot, IP address, and timestamp. Never editable via API.' },
    { name: 'Delivery Integrations', ss: '21_integrations', desc: 'Foundation for Zomato & Swiggy platform integrations. Connect/disconnect platforms, view sync status, incoming external order feed, and settlement reconciliation.' },
    { name: 'Attendance', ss: '22_attendance', desc: 'Staff check-in/check-out times per day, attendance status (Present, Absent, Half-Day, Holiday), and leave balances.' },
    { name: 'Suppliers', ss: '23_suppliers', desc: 'Supplier directory with contact info, GSTIN, payment terms, and order history. Used in purchase order workflow.' },
    { name: 'Super Admin Portal', ss: '24_super_admin', desc: 'Platform-wide control panel: all restaurants, subscription management, plan assignment, revenue overview, database backup history, manual backup trigger, subscription expiry scanner, 2FA enforcement, and global audit logs.' },
  ];

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Emily Cafe — Project Overview</title>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet"/>
<style>
*{box-sizing:border-box;margin:0;padding:0;}
html{font-size:11px;}
body{font-family:'Plus Jakarta Sans',Inter,sans-serif;color:#1F1A17;background:#FAF7F2;line-height:1.65;}
code,pre,table.code{font-family:'JetBrains Mono',monospace;font-size:0.85em;}

/* PAGE BREAKS */
@page{size:A4;margin:18mm 16mm 18mm 16mm;}
.page-break{break-before:page;}
.avoid-break{break-inside:avoid;}

/* COVER */
.cover{background:#1F1A17;color:#FAF7F2;min-height:100vh;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;padding:60px 72px;break-after:page;}
.cover-eyebrow{font-size:0.85rem;font-weight:600;letter-spacing:0.18em;text-transform:uppercase;color:#C26D3A;margin-bottom:24px;}
.cover-title{font-size:3.2rem;font-weight:800;line-height:1.15;margin-bottom:16px;color:#FAF7F2;}
.cover-subtitle{font-size:1.3rem;font-weight:300;color:#A8A29E;margin-bottom:40px;}
.cover-date{font-size:0.85rem;color:#78716C;margin-bottom:48px;}
.badge-row{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:48px;}
.badge{background:#2C2520;color:#FAF7F2;border:1px solid #3D3530;border-radius:6px;padding:5px 14px;font-size:0.78rem;font-weight:600;letter-spacing:0.04em;}
.badge.accent{background:#C26D3A;border-color:#C26D3A;color:#fff;}
.arch-summary{background:#2C2520;border-left:3px solid #C26D3A;border-radius:8px;padding:20px 24px;color:#D6C5B8;font-size:0.88rem;line-height:1.75;max-width:640px;}

/* SECTIONS */
.section{padding:40px 0;}
h1.section-title{font-size:2.1rem;font-weight:800;color:#1F1A17;margin-bottom:8px;padding-bottom:12px;border-bottom:3px solid #C26D3A;}
h2.section-title{font-size:1.6rem;font-weight:700;color:#1F1A17;margin-bottom:8px;padding-bottom:10px;border-bottom:2px solid #E8DED4;}
h3{font-size:1.1rem;font-weight:700;color:#1F1A17;margin:24px 0 10px;}
p{margin-bottom:12px;font-size:0.95rem;color:#3D2F28;}
.lead{font-size:1.05rem;color:#3D2F28;margin-bottom:20px;}

/* CARDS */
.card{background:#fff;border:1px solid #E8DED4;border-radius:12px;padding:20px 24px;margin-bottom:16px;break-inside:avoid;}
.card-accent{border-left:4px solid #C26D3A;}

/* SCREENSHOTS */
.ss-figure{break-inside:avoid;margin:24px 0;border:1px solid #E8DED4;border-radius:12px;overflow:hidden;box-shadow:0 4px 24px rgba(31,26,23,.08);}
.ss-figure img{width:100%;display:block;}
.ss-figure figcaption{background:#FAF7F2;padding:10px 16px;font-size:0.82rem;font-weight:600;color:#78716C;border-top:1px solid #E8DED4;}
.no-ss{background:#FAF7F2;border:1px dashed #D1C5BB;border-radius:8px;padding:16px;color:#A8A29E;font-size:0.85rem;margin:16px 0;}

/* MODULE SECTION */
.module-section{break-before:page;}
.module-header{display:flex;align-items:center;gap:14px;margin-bottom:16px;}
.module-dot{width:14px;height:14px;border-radius:50%;background:#C26D3A;flex-shrink:0;}
.module-title{font-size:1.4rem;font-weight:800;color:#1F1A17;}
.module-desc{font-size:0.95rem;color:#3D2F28;line-height:1.75;margin-bottom:16px;}

/* TABLES */
table{width:100%;border-collapse:collapse;font-size:0.82rem;break-inside:avoid;margin-bottom:20px;}
table thead tr{background:#1F1A17;color:#FAF7F2;}
table thead th{padding:9px 12px;text-align:left;font-weight:600;letter-spacing:0.02em;}
table tbody tr{border-bottom:1px solid #F0EAE3;}
table tbody tr:nth-child(even){background:#FAF7F2;}
table tbody td{padding:8px 12px;vertical-align:top;line-height:1.5;}
table tbody td code{background:#F0EAE3;padding:1px 5px;border-radius:4px;font-size:0.78rem;}
.method{font-weight:700;font-family:'JetBrains Mono',monospace;font-size:0.78rem;}
.method-get{color:#059669;}.method-post{color:#D97706;}.method-patch{color:#2563EB;}.method-put{color:#7C3AED;}.method-delete{color:#DC2626;}

/* ARCH DIAGRAM */
.arch-diagram{background:#fff;border:1px solid #E8DED4;border-radius:12px;padding:28px;text-align:center;break-inside:avoid;margin:20px 0;}
.arch-row{display:flex;justify-content:center;align-items:stretch;gap:16px;margin-bottom:12px;}
.arch-box{background:#FAF7F2;border:2px solid #E8DED4;border-radius:10px;padding:12px 20px;font-weight:700;font-size:0.85rem;color:#1F1A17;min-width:120px;}
.arch-box.dark{background:#1F1A17;color:#FAF7F2;border-color:#1F1A17;}
.arch-box.accent{background:#C26D3A;color:#fff;border-color:#C26D3A;}
.arch-arrow{font-size:1.2rem;color:#C26D3A;align-self:center;}
.arch-connector{display:flex;justify-content:center;margin:4px 0;color:#C26D3A;font-size:1.3rem;}

/* FOOTER */
.page-footer{position:running(footer);font-size:0.72rem;color:#A8A29E;display:flex;justify-content:space-between;padding-top:8px;border-top:1px solid #E8DED4;}

/* GRID */
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:16px;}
.grid3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;}

/* CHIPS */
.chip{display:inline-block;background:#FEF3EC;border:1px solid #FDDAB8;color:#C26D3A;border-radius:20px;padding:2px 10px;font-size:0.75rem;font-weight:600;margin:2px;}
.chip.green{background:#ECFDF5;border-color:#A7F3D0;color:#059669;}
.chip.blue{background:#EFF6FF;border-color:#BFDBFE;color:#2563EB;}

/* HIGHLIGHTS */
.highlight-box{background:linear-gradient(135deg,#FEF3EC,#FAF7F2);border:1px solid #FDDAB8;border-radius:10px;padding:18px 22px;margin:16px 0;break-inside:avoid;}
ul.feature-list{list-style:none;padding:0;}
ul.feature-list li{padding:4px 0 4px 20px;position:relative;font-size:0.9rem;color:#3D2F28;}
ul.feature-list li::before{content:'✦';position:absolute;left:0;color:#C26D3A;font-size:0.65rem;top:7px;}
</style>
</head>
<body>

<!-- ══════════════ COVER ══════════════ -->
<div class="cover">
  <div class="cover-eyebrow">Project Documentation · v1.0</div>
  <h1 class="cover-title">Emily Cafe<br/>Multi-Branch Restaurant<br/>Management SaaS</h1>
  <p class="cover-subtitle">A full-stack, multi-tenant POS, KDS, and operations platform for modern cafe chains</p>
  <div class="cover-date">Generated ${now}</div>

  <div class="badge-row">
    <span class="badge accent">Next.js 16 App Router</span>
    <span class="badge accent">React 19</span>
    <span class="badge accent">Tailwind CSS v4</span>
    <span class="badge">Node.js + Express</span>
    <span class="badge">TypeScript</span>
    <span class="badge">MySQL 8</span>
    <span class="badge">Zod Validation</span>
    <span class="badge">Argon2 + JWT</span>
    <span class="badge">TOTP 2FA</span>
    <span class="badge">Playwright</span>
  </div>

  <div class="arch-summary">
    <strong style="color:#C26D3A;">Multi-Tenant Architecture:</strong>&nbsp;
    One platform instance serves unlimited restaurant brands. Each restaurant owns multiple branches.
    Every API, database query, and UI panel is strictly scoped by restaurantId → branchId.
    Role-based access control governs every endpoint at the middleware layer.
    Data is physically isolated per tenant — no cross-restaurant data leakage is possible by design.
  </div>
</div>

<!-- ══════════════ SECTION 1 — Executive Overview ══════════════ -->
<div class="section page-break">
  <h1 class="section-title">Executive Overview &amp; Multi-Tenant Architecture</h1>
  <p class="lead">Emily Cafe is a production-grade SaaS platform built from the ground up for multi-branch restaurant operations. It replaces disconnected spreadsheets, legacy POS terminals, and paper-based KOTs with a single unified platform accessible from any browser.</p>

  <div class="arch-diagram avoid-break">
    <div class="arch-row"><div class="arch-box dark">Emily Cafe SaaS Platform</div></div>
    <div class="arch-connector">↓</div>
    <div class="arch-row">
      <div class="arch-box accent">Restaurant A</div>
      <div class="arch-box accent">Restaurant B</div>
      <div class="arch-box">Restaurant N…</div>
    </div>
    <div class="arch-connector">↓</div>
    <div class="arch-row">
      <div class="arch-box">Branch 1</div>
      <div class="arch-box">Branch 2</div>
      <div class="arch-box">Branch 3</div>
      <div class="arch-box">Branch N…</div>
    </div>
    <div class="arch-connector">↓</div>
    <div class="arch-row">
      <div class="arch-box">POS</div>
      <div class="arch-box">KDS</div>
      <div class="arch-box">Tables</div>
      <div class="arch-box">Inventory</div>
      <div class="arch-box">Reports</div>
    </div>
    <p style="font-size:0.78rem;color:#78716C;margin-top:16px;">Platform → Restaurant → Branch → Operational Modules</p>
  </div>

  <div class="grid2">
    <div class="card card-accent avoid-break">
      <h3>Tenant Isolation</h3>
      <ul class="feature-list">
        <li>Every row in every table carries restaurantId and/or branchId</li>
        <li>All queries filtered server-side — not by client</li>
        <li>Branch staff only see their branch data</li>
        <li>Owners see all branches of their restaurant</li>
        <li>Super Admin sees platform-wide aggregates</li>
      </ul>
    </div>
    <div class="card avoid-break">
      <h3>Operational Hierarchy</h3>
      <ul class="feature-list">
        <li>Restaurant = brand (owns subscription, menu master)</li>
        <li>Branch = physical location (own tables, staff, inventory)</li>
        <li>Branch-level menu overrides for local pricing</li>
        <li>Consolidated cross-branch reporting for owners</li>
        <li>Independent KOT/Kitchen stations per branch</li>
      </ul>
    </div>
  </div>
</div>

<!-- ══════════════ SECTION 2 — Tech Stack ══════════════ -->
<div class="section page-break">
  <h1 class="section-title">Tech Stack &amp; Engineering Highlights</h1>

  <div class="grid2">
    <div class="card card-accent avoid-break">
      <h3>🖥 Backend</h3>
      <ul class="feature-list">
        <li><strong>Runtime:</strong> Node.js 20 + TypeScript 5.9</li>
        <li><strong>Framework:</strong> Express 4 with modular router design</li>
        <li><strong>Database:</strong> MySQL 8 (Aiven hosted)</li>
        <li><strong>Auth:</strong> Argon2id password hashing</li>
        <li><strong>Sessions:</strong> JWT access + HttpOnly refresh cookie rotation</li>
        <li><strong>2FA:</strong> TOTP via otplib, secrets AES-256-GCM encrypted at rest</li>
        <li><strong>Validation:</strong> Zod schemas on every request body</li>
        <li><strong>Rate limiting:</strong> express-rate-limit per route</li>
        <li><strong>Security:</strong> Helmet, CORS whitelist, CSRF origin check</li>
        <li><strong>Uploads:</strong> Multer, MIME validation, UUID filenames</li>
        <li><strong>Jobs:</strong> node-cron (subscription expiry + DB backups)</li>
        <li><strong>Email:</strong> Nodemailer SMTP + console fallback</li>
      </ul>
    </div>
    <div class="card avoid-break">
      <h3>🌐 Frontend</h3>
      <ul class="feature-list">
        <li><strong>Framework:</strong> Next.js 16 App Router + React 19</li>
        <li><strong>Styling:</strong> Tailwind CSS v4 (JIT, design tokens)</li>
        <li><strong>Typography:</strong> Plus Jakarta Sans (UI) + JetBrains Mono (data)</li>
        <li><strong>State:</strong> React Context (Auth) + local useState/useEffect</li>
        <li><strong>HTTP:</strong> Axios client with interceptors + auto-refresh</li>
        <li><strong>Idle logout:</strong> 30-minute inactivity auto-logout</li>
        <li><strong>Forms:</strong> Controlled inputs + Zod-aligned client validation</li>
        <li><strong>QR Codes:</strong> qrcode.react for table-based ordering</li>
        <li><strong>Charts:</strong> Recharts for sales/revenue dashboards</li>
        <li><strong>PDF:</strong> Client-side print layout for invoices</li>
        <li><strong>Toasts:</strong> react-hot-toast for real-time feedback</li>
      </ul>
    </div>
  </div>

  <div class="card avoid-break" style="margin-top:16px;">
    <h3>⚙ Engineering Patterns</h3>
    <div class="grid3">
      <div>
        <span class="chip green">Branch-scoped middleware</span>
        <span class="chip green">Permission matrix RBAC</span>
        <span class="chip green">Custom role engine</span>
      </div>
      <div>
        <span class="chip blue">Multi-KOT per order</span>
        <span class="chip blue">Kitchen station routing</span>
        <span class="chip blue">Atomic order finalization</span>
      </div>
      <div>
        <span class="chip">Append-only audit log</span>
        <span class="chip">Subscription lifecycle cron</span>
        <span class="chip">Portable SQL backup cron</span>
      </div>
    </div>
  </div>
</div>

<!-- ══════════════ SECTION 3 — Database Schema ══════════════ -->
<div class="section page-break">
  <h1 class="section-title">Database Schema &amp; Migrations Summary</h1>
  <p class="lead">Emily Cafe has <strong>13 migration files</strong> applied sequentially, adding a total of <strong>52+ tables</strong> across all functional domains. Each migration is idempotent and safe to re-run.</p>

  <table>
    <thead><tr><th>Domain</th><th>Tables</th></tr></thead>
    <tbody>
      ${tables.map(([domain, tbls]) => `<tr><td><strong>${domain}</strong></td><td><code>${tbls}</code></td></tr>`).join('')}
    </tbody>
  </table>

  <div class="highlight-box avoid-break">
    <strong>Migration safety:</strong> Every <code>ALTER TABLE</code> first checks <code>INFORMATION_SCHEMA.COLUMNS</code> before adding a column. Every <code>CREATE TABLE</code> uses <code>IF NOT EXISTS</code>. Foreign key charset + collation compatibility verified against existing tables.
  </div>
</div>

<!-- ══════════════ SECTION 4 — Module Walkthrough ══════════════ -->
${moduleRows.map(m => `
<div class="module-section avoid-break">
  <div class="module-header">
    <div class="module-dot"></div>
    <div class="module-title">${m.name}</div>
  </div>
  <p class="module-desc">${m.desc}</p>
  ${screenshotFigure(m.ss, m.name)}
</div>
`).join('')}

<!-- ══════════════ SECTION 5 — RBAC & Security ══════════════ -->
<div class="section page-break">
  <h1 class="section-title">RBAC &amp; Security Model</h1>
  <p class="lead">Every API route is protected by a <code>requireBranchPermission</code> middleware that evaluates the authenticated user's role (or custom role + permission matrix) before allowing access. Data filtering is enforced server-side — the client never controls scope.</p>

  <table>
    <thead><tr><th>Role</th><th>Scope &amp; Access</th></tr></thead>
    <tbody>
      ${roles.map(([role, desc]) => `<tr><td><strong><code>${role}</code></strong></td><td>${desc}</td></tr>`).join('')}
    </tbody>
  </table>

  <div class="grid2">
    <div class="card card-accent avoid-break">
      <h3>Custom Role Engine</h3>
      <ul class="feature-list">
        <li>Owners create custom roles per restaurant</li>
        <li>Each custom role has individual permission toggles</li>
        <li>72 system permissions seeded across 12 modules</li>
        <li>Middleware falls back to default role if no custom_role_id</li>
        <li>role_permissions junction table controls the matrix</li>
      </ul>
    </div>
    <div class="card avoid-break">
      <h3>Secure File Uploads</h3>
      <ul class="feature-list">
        <li>POST /api/uploads/:category (restaurant-logo, menu-item, expense-receipt)</li>
        <li>MIME type strict whitelist: JPEG, PNG, WebP (+ PDF for receipts)</li>
        <li>Max 5 MB per upload</li>
        <li>UUID-randomised filenames (no path traversal)</li>
        <li>X-Content-Type-Options: nosniff on static serve</li>
      </ul>
    </div>
  </div>
</div>

<!-- ══════════════ SECTION 6 — API Reference ══════════════ -->
<div class="section page-break">
  <h1 class="section-title">API Endpoints Reference</h1>
  <p class="lead">All endpoints return JSON. Auth-required routes expect a valid Bearer access token or extract it from the cookie set by <code>/api/auth/login</code>. Rate limits apply to public auth endpoints.</p>

  <table>
    <thead>
      <tr><th>Method</th><th>Path</th><th>Auth</th><th>Purpose</th></tr>
    </thead>
    <tbody>
      ${apiRows.map(([m, path, auth, purpose]) => {
        const cls = `method-${m.toLowerCase()}`;
        return `<tr>
          <td><span class="method ${cls}">${m}</span></td>
          <td><code>${path}</code></td>
          <td>${auth}</td>
          <td>${purpose}</td>
        </tr>`;
      }).join('')}
    </tbody>
  </table>
</div>

<!-- ══════════════ SECTION 7 — Setup & Roadmap ══════════════ -->
<div class="section page-break">
  <h1 class="section-title">Local Setup Guide &amp; Remaining Roadmap</h1>

  <div class="card card-accent avoid-break">
    <h3>Quick Start</h3>
    <pre style="background:#1F1A17;color:#FAF7F2;padding:16px;border-radius:8px;font-size:0.78rem;line-height:1.9;overflow:auto;">
# Clone
git clone &lt;repo&gt; emily-cafe &amp;&amp; cd emily-cafe

# Backend
cp backend/.env.example backend/.env   # fill DB, JWT, SMTP vars
npm --prefix backend install
npm --prefix backend run build
npm --prefix backend run dev            # http://localhost:4000

# Seed Super Admin
npm --prefix backend run seed:superadmin

# Apply all migrations (idempotent)
npm --prefix backend run migrate:013

# Frontend
npm --prefix frontend install
npm --prefix frontend run dev           # http://localhost:3000
    </pre>
  </div>

  <div class="grid2">
    <div class="card avoid-break">
      <h3>Environment Variables (backend/.env)</h3>
      <ul class="feature-list">
        <li>DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME</li>
        <li>JWT_ACCESS_SECRET, JWT_REFRESH_SECRET</li>
        <li>CLIENT_URL (CORS whitelist)</li>
        <li>SMTP_HOST, SMTP_USER, SMTP_PASS (optional)</li>
        <li>SMS_GATEWAY_URL, WHATSAPP_GATEWAY_URL (optional)</li>
        <li>SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD</li>
      </ul>
    </div>
    <div class="card avoid-break">
      <h3>🗺 Remaining SRS Roadmap</h3>
      <ul class="feature-list">
        <li>Live QR self-ordering (customer-facing menu app)</li>
        <li>Real-time WebSocket KOT notifications</li>
        <li>Zomato / Swiggy order auto-accept webhook</li>
        <li>Loyalty & rewards points system</li>
        <li>WhatsApp Business API for order alerts</li>
        <li>Mobile app (React Native)</li>
        <li>Franchise management module</li>
        <li>Advanced analytics + ML demand forecasting</li>
        <li>Employee payroll & slip generation</li>
      </ul>
    </div>
  </div>
</div>

</body>
</html>`;
}

// ─────────────────────────────────────────────
// PHASE 3 — Render HTML to PDF
// ─────────────────────────────────────────────
async function renderPdf(html) {
  console.log('\n📄 PHASE 3: Rendering PDF …\n');
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'networkidle' });
  await page.waitForTimeout(3000);
  await page.pdf({
    path: PDF_PATH,
    format: 'A4',
    printBackground: true,
    margin: { top: '18mm', bottom: '18mm', left: '16mm', right: '16mm' },
  });
  await browser.close();
  console.log(`✅ PDF saved: ${PDF_PATH}`);
}

// ─────────────────────────────────────────────
// MAIN
// ─────────────────────────────────────────────
async function main() {
  await capture();
  const html = buildHtml();
  const htmlPath = path.join(__dirname, 'Emily_Cafe_Overview.html');
  fs.writeFileSync(htmlPath, html, 'utf8');
  console.log(`\n🌐 HTML written: ${htmlPath}`);
  await renderPdf(html);

  const stats = fs.statSync(PDF_PATH);
  const screenshots = fs.readdirSync(SCREENSHOTS_DIR).filter(f => f.endsWith('.png'));
  console.log(`\n════════════════════════════════════`);
  console.log(`📋 PDF:         ${PDF_PATH}`);
  console.log(`📦 PDF size:    ${(stats.size / 1024).toFixed(1)} KB`);
  console.log(`🖼  Screenshots: ${screenshots.length} files`);
  screenshots.forEach(f => console.log(`   • ${f}`));
  console.log(`════════════════════════════════════\n`);
}

main().catch(err => { console.error('Fatal:', err); process.exit(1); });

