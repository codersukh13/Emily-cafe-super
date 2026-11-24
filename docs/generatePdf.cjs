// Emily Cafe PDF Generator — run from backend/ directory
// Usage: node ../docs/generatePdf.cjs
'use strict';
const { chromium } = require('../backend/node_modules/playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SS_DIR = path.join(ROOT, 'docs', 'screenshots');
const PDF_PATH = path.join(ROOT, 'docs', 'Emily_Cafe_Project_Overview.pdf');
const HTML_PATH = path.join(ROOT, 'docs', 'Emily_Cafe_Overview.html');

function imgSrc(name) {
  const p = path.join(SS_DIR, name + '.png');
  if (!fs.existsSync(p)) return null;
  return 'data:image/png;base64,' + fs.readFileSync(p).toString('base64');
}

function figure(name, caption) {
  const src = imgSrc(name);
  if (!src) return '<div class="no-ss">Screenshot: ' + caption + '</div>';
  return '<figure class="ss-figure"><img src="' + src + '" alt="' + caption + '"/><figcaption>' + caption + '</figcaption></figure>';
}

const now = new Date().toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' });

const tables = [
  ['Auth & Sessions', 'users, refresh_tokens, password_resets'],
  ['Organization', 'restaurants, branches, branch_users'],
  ['Dynamic RBAC', 'roles, permissions, role_permissions'],
  ['Dining & Tables', 'dining_areas, restaurant_tables'],
  ['Menu', 'categories, menu_items, menu_item_variants, menu_item_addon_groups, menu_item_addons, branch_menu_items, order_item_customizations'],
  ['Orders & Billing', 'orders, order_items, order_payments, order_taxes, order_discounts'],
  ['KOT & Kitchen', 'kots, kot_items, kitchen_stations'],
  ['Customers & Reservations', 'customers, reservations'],
  ['Inventory & Supply', 'inventory_items, branch_inventory, inventory_transactions, suppliers, purchases, purchase_items, stock_transfers, stock_transfer_items'],
  ['Recipes', 'recipes, recipe_items'],
  ['Expenses & Staff', 'expense_categories, expenses, employees, attendance, leaves'],
  ['SaaS Subscriptions', 'subscription_plans, subscriptions, subscription_payments, subscription_reminder_logs'],
  ['Settings & Notifications', 'settings, notifications'],
  ['Audit & Integrations', 'audit_logs, platform_integrations, external_orders, integration_logs, settlements'],
  ['File Uploads', 'uploads (filesystem, UUID filenames, MIME-validated)'],
  ['Backups & 2FA', 'backup_logs (users.totp_secret_encrypted, users.totp_enabled)'],
];

const modules = [
  { name: 'Landing Page', ss: '01_landing', desc: 'Warm cafe-themed marketing page with hero section, feature highlights for POS, KDS, inventory and reporting. Espresso dark header with Terracotta CTA buttons. Responsive multi-section layout showcasing the platform value proposition.' },
  { name: 'Login & Authentication', ss: '02_login', desc: 'Secure login form rate-limited to 30 attempts per 15 minutes. Automatically detects 2FA-enabled accounts and shows a 6-digit OTP input prompt. HttpOnly refresh cookie set on success. 30-minute idle-logout enforced client-side. CSRF origin verification on all state-changing requests.' },
  { name: 'Restaurant Registration', ss: '03_register', desc: 'Multi-step onboarding covering restaurant name, cuisine type, address, first branch setup, and owner profile creation. Zod-validated on both client and server.' },
  { name: 'Owner Dashboard', ss: '04_dashboard', desc: "Real-time stats cards: today's revenue, order count, table occupancy percentage, low-stock alerts, and pending reservations. Recent orders feed, revenue trend chart (Recharts), and upcoming reservation list. Data server-scoped to authenticated restaurant." },
  { name: 'POS — Point of Sale', ss: '05_pos', desc: 'Full-featured POS: category-filtered menu grid on the left, live order cart on the right. Supports variants/add-on selection, quantity adjustment, table assignment, and discount application. Multi-KOT engine tracks new items via kot_sent flag and batches them into fresh KOTs automatically.' },
  { name: 'Kitchen Display System', ss: '06_kitchen', desc: 'Live KOT board with auto-refresh every 15 seconds. Cards show order number, table, items, special instructions, and elapsed time. Per-station filter dropdown. Staff updates status: New > Preparing > Ready. Ready KOTs auto-dim after 2 minutes.' },
  { name: 'Tables & Dining Areas', ss: '07_tables', desc: 'Interactive floor plan with colour-coded table tiles: Emerald = Available, Amber = Occupied, Rose = Reserved, Sky = Cleaning. Create/rename dining areas and tables. QR code generator for contactless ordering. Click table to view or modify running order.' },
  { name: 'Order Management', ss: '08_orders', desc: 'Paginated order history with date range, type (Dine-In, Takeaway, Delivery), and status filters. Detailed view shows line items, KOT timeline, payment breakdown, taxes, discounts, and PDF/print invoice button.' },
  { name: 'Customer Directory', ss: '09_customers', desc: 'CRM table with customer profiles: name, mobile, email, visit count, lifetime value, last order date, and loyalty tier. Search by name or phone. Click to see full order history.' },
  { name: 'Reservations', ss: '10_reservations', desc: 'Calendar and list view of upcoming reservations. Create bookings with guest name, party size, date/time, table preference, and notes. Status flow: Pending > Confirmed > Seated > Completed > Cancelled.' },
  { name: 'Purchase Orders', ss: '12_purchases', desc: 'Supplier-linked purchase orders with line items, unit cost, total, delivery date, and status (Draft > Ordered > Received). On receipt, branch inventory is auto-updated. Full purchase history with supplier filter.' },
  { name: 'Recipes & COGS', ss: '13_recipes', desc: 'Link each menu item to raw ingredient quantities. System calculates COGS per dish based on current inventory unit costs. Used in P&L reports for accurate gross margin calculation.' },
  { name: 'Expenses', ss: '14_expenses', desc: 'Branch expense log with custom categories (Rent, Utilities, Marketing), amount, payment method, date, description, and optional receipt upload. Used in monthly P&L net profit calculation.' },
  { name: 'Staff Management', ss: '15_staff', desc: 'Employee roster with profiles: designation, department, joining date, salary. Daily attendance check-in/check-out, leave requests (Sick, Casual, Annual), and manager approval workflow. Attendance summary calendar view.' },
  { name: 'Reports & Analytics', ss: '17_reports', desc: 'Tabbed reports: Sales (daily/monthly, AOV, net revenue), Top Products, Category Breakdown, Payment Method Split, Tax Summary, Expenses, and Profit & Loss. Owners see consolidated cross-branch data. All reports exportable as CSV.' },
  { name: 'Settings', ss: '18_settings', desc: 'Restaurant-level and branch-level configuration: GST/tax rate defaults, invoice header/footer text, service charge percentage, currency, timezone, and notification channel preferences.' },
  { name: 'Audit Logs', ss: '19_audit_logs', desc: 'Immutable append-only audit trail: actor, action verb, module, record ID, before/after JSON snapshot, IP address, and timestamp. Never writable or deleteable via API. Paginated with module and date filters.' },
  { name: 'Delivery Integrations', ss: '20_integrations', desc: 'Platform integration hub for Zomato and Swiggy. Connect/disconnect platforms via API key. View sync status, incoming external order feed, and settlement reconciliation history.' },
  { name: 'Attendance Tracking', ss: '21_attendance', desc: 'Daily attendance sheet with check-in/check-out times, attendance status badges (Present, Absent, Half-Day, Holiday), and running leave balance per employee.' },
  { name: 'Supplier Directory', ss: '22_suppliers', desc: 'Supplier profiles with company name, contact person, phone, email, GSTIN, payment terms, and purchase order history. Used in purchase order workflow and inventory restocking.' },
  { name: 'Menu Management', ss: '23_menu', desc: 'Full menu editor: category tree, item grid with name/price/status/thumbnail. Item detail: edit description, price, variants (size/type with price delta), and add-on groups (extras, toppings). Branch-level price overrides.' },
  { name: 'Super Admin Portal', ss: '24_super_admin', desc: 'Platform-wide control panel: all restaurants table, subscription management, plan assignment. Database backup history, manual backup trigger. Subscription expiry scanner. 2FA enforcement. Global audit log view.' },
];

const roles = [
  ['OWNER', 'Full restaurant access across all branches. Manages staff, menu, settings, billing, reports.'],
  ['BRANCH_MANAGER', 'Full branch-level access. Manages staff, tables, orders, inventory, expenses, attendance.'],
  ['CASHIER', 'POS access — create orders, process payments, generate invoices.'],
  ['WAITER', 'Take table orders via POS, send KOTs, view table floor plan.'],
  ['KITCHEN_STAFF', 'View KOT display, update KOT status (New > Preparing > Ready), station-filtered.'],
  ['INVENTORY_MANAGER', 'Manage inventory, track stock, process transfers, record purchases, manage suppliers.'],
  ['ACCOUNTANT', 'View/record expenses, access financial reports, P&L statements, tax summaries.'],
  ['Custom Role', 'Owner-defined roles with individual permission toggles across 72 system permissions spanning 12 modules.'],
  ['SUPER_ADMIN', 'Platform-wide access — all restaurants, subscription lifecycle, database backups, 2FA, global audits.'],
];

const apiRows = [
  ['POST/GET', '/api/auth/signup|login|refresh|logout', 'Public', 'Auth lifecycle with HttpOnly refresh cookies'],
  ['POST/GET', '/api/auth/2fa/setup|verify-enable|verify-login|disable|status', 'Auth', 'TOTP 2FA full lifecycle'],
  ['GET/POST', '/api/org/restaurants|branches|members', 'Auth OWNER', 'Multi-tenant org management'],
  ['GET/POST', '/api/org/roles|permissions', 'Auth OWNER', 'Custom role and permission CRUD'],
  ['GET/POST/PUT', '/api/menu/:restaurantId/categories|items|options', 'Auth', 'Categories, items, variants, add-ons'],
  ['POST/GET/PATCH', '/api/orders|open|items|send-kot|pay|history', 'Auth', 'Full order lifecycle + Multi-KOT'],
  ['GET/PATCH', '/api/kots|kots/:id/status|station-filter', 'Auth KS', 'Live KOT feed, station routing, status updates'],
  ['GET/POST/PATCH/DELETE', '/api/tables/.../areas|tables', 'Auth', 'Dining areas, tables, QR code generation'],
  ['POST/GET', '/api/billing/payments|/:orderId/invoice', 'Auth CASHIER', 'Split payments, invoice generation'],
  ['GET/POST', '/api/customers|reservations', 'Auth', 'CRM and reservation management'],
  ['GET/POST/PATCH', '/api/inventory|low-stock|transactions|transfers', 'Auth IM', 'Stock management and inter-branch transfers'],
  ['GET/POST', '/api/suppliers|purchases', 'Auth IM', 'Supplier directory and purchase orders'],
  ['GET/PUT', '/api/recipes', 'Auth', 'Recipe and COGS management'],
  ['GET/POST/DELETE', '/api/expenses|categories', 'Auth ACC', 'Branch expense tracking'],
  ['GET/POST/PATCH/DELETE', '/api/staff|attendance|leaves', 'Auth BM', 'Employee roster, attendance, leave management'],
  ['GET', '/api/reports/sales|products|expenses|profit-loss|export', 'Auth', 'Analytics, P&L, CSV export'],
  ['GET/PUT', '/api/settings', 'Auth OWNER', 'Restaurant and branch settings'],
  ['GET', '/api/audit-logs', 'Auth OWNER/SA', 'Immutable audit trail'],
  ['GET/PATCH', '/api/notifications', 'Auth', 'In-app notification feed'],
  ['POST/GET', '/api/integrations/connect|orders|sync', 'Auth OWNER', 'Delivery platform integrations'],
  ['POST', '/api/uploads/:category', 'Auth', 'Secure file uploads (MIME + 5 MB limit)'],
  ['GET/POST/PATCH', '/api/super-admin/restaurants|subscriptions|backups|jobs', 'SUPER_ADMIN', 'Platform-wide admin operations'],
];

function tableRows(rows) {
  return rows.map(function(r) {
    return '<tr>' + r.map(function(c) { return '<td>' + c + '</td>'; }).join('') + '</tr>';
  }).join('');
}

const css = `
*{box-sizing:border-box;margin:0;padding:0}
html{font-size:11pt}
body{font-family:'Plus Jakarta Sans',sans-serif;color:#1F1A17;background:#FAF7F2;line-height:1.65}
code{font-family:'JetBrains Mono',monospace;font-size:.8em;background:#F0EAE3;padding:1px 5px;border-radius:4px}
pre{font-family:'JetBrains Mono',monospace;font-size:.76em}
@page{size:A4;margin:16mm 15mm}
.pb{break-before:page}
.avoid{break-inside:avoid}
.cover{background:#1F1A17;color:#FAF7F2;min-height:267mm;display:flex;flex-direction:column;justify-content:center;padding:52px 60px;break-after:page}
.ey{font-size:.76rem;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:#C26D3A;margin-bottom:18px}
.ct{font-size:2.7rem;font-weight:800;line-height:1.15;color:#FAF7F2;margin-bottom:12px}
.cs{font-size:1.15rem;font-weight:300;color:#A8A29E;margin-bottom:32px}
.cd{font-size:.76rem;color:#78716C;margin-bottom:40px}
.br{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:40px}
.b{background:#2C2520;color:#FAF7F2;border:1px solid #3D3530;border-radius:5px;padding:3px 11px;font-size:.72rem;font-weight:600}
.ba{background:#C26D3A;border-color:#C26D3A;color:#fff}
.as{background:#2C2520;border-left:3px solid #C26D3A;border-radius:7px;padding:16px 20px;color:#D6C5B8;font-size:.83rem;line-height:1.75;max-width:600px}
.sec{padding:32px 0}
h1.st{font-size:1.8rem;font-weight:800;color:#1F1A17;margin-bottom:7px;padding-bottom:9px;border-bottom:3px solid #C26D3A}
h3{font-size:.97rem;font-weight:700;color:#1F1A17;margin:18px 0 7px}
p{margin-bottom:9px;font-size:.91rem;color:#3D2F28}
.lead{font-size:.98rem;color:#3D2F28;margin-bottom:16px}
.card{background:#fff;border:1px solid #E8DED4;border-radius:9px;padding:16px 20px;margin-bottom:12px}
.ca{border-left:4px solid #C26D3A}
.ss-figure{break-inside:avoid;margin:18px 0;border:1px solid #E8DED4;border-radius:9px;overflow:hidden;box-shadow:0 3px 16px rgba(31,26,23,.07)}
.ss-figure img{width:100%;display:block}
.ss-figure figcaption{background:#FAF7F2;padding:8px 13px;font-size:.76rem;font-weight:600;color:#78716C;border-top:1px solid #E8DED4}
.no-ss{background:#FAF7F2;border:1px dashed #D1C5BB;border-radius:7px;padding:12px;color:#A8A29E;font-size:.78rem;margin:12px 0}
.ms{break-before:page}
.mh{display:flex;align-items:center;gap:11px;margin-bottom:12px}
.mdot{width:11px;height:11px;border-radius:50%;background:#C26D3A;flex-shrink:0}
.mtitle{font-size:1.25rem;font-weight:800;color:#1F1A17}
.mdesc{font-size:.9rem;color:#3D2F28;line-height:1.75;margin-bottom:12px}
table{width:100%;border-collapse:collapse;font-size:.77rem;break-inside:avoid;margin-bottom:16px}
thead tr{background:#1F1A17;color:#FAF7F2}
thead th{padding:7px 10px;text-align:left;font-weight:600}
tbody tr{border-bottom:1px solid #F0EAE3}
tbody tr:nth-child(even){background:#FAF7F2}
tbody td{padding:6px 10px;vertical-align:top;line-height:1.5}
.ad{background:#fff;border:1px solid #E8DED4;border-radius:9px;padding:22px;text-align:center;break-inside:avoid;margin:16px 0}
.ar{display:flex;justify-content:center;align-items:stretch;gap:12px;margin-bottom:9px}
.ab{background:#FAF7F2;border:2px solid #E8DED4;border-radius:7px;padding:9px 16px;font-weight:700;font-size:.8rem;color:#1F1A17;min-width:90px}
.ab.dk{background:#1F1A17;color:#FAF7F2;border-color:#1F1A17}
.ab.ac{background:#C26D3A;color:#fff;border-color:#C26D3A}
.aconn{display:flex;justify-content:center;margin:2px 0;color:#C26D3A;font-size:1.1rem}
.g2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
ul.fl{list-style:none;padding:0}
ul.fl li{padding:3px 0 3px 17px;position:relative;font-size:.86rem;color:#3D2F28}
ul.fl li::before{content:'✦';position:absolute;left:0;color:#C26D3A;font-size:.6rem;top:6px}
.hb{background:linear-gradient(135deg,#FEF3EC,#FAF7F2);border:1px solid #FDDAB8;border-radius:8px;padding:14px 18px;margin:12px 0;break-inside:avoid}
`;

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<title>Emily Cafe Project Overview</title>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet"/>
<style>${css}</style>
</head>
<body>

<div class="cover">
  <div class="ey">Project Documentation · v1.0</div>
  <div class="ct">Emily Cafe<br/>Multi-Branch Restaurant<br/>Management SaaS</div>
  <div class="cs">A full-stack, multi-tenant POS, KDS and operations platform for modern cafe chains</div>
  <div class="cd">Generated ${now} &nbsp;·&nbsp; Emily Cafe v1.0</div>
  <div class="br">
    <span class="b ba">Next.js 16 App Router</span><span class="b ba">React 19</span><span class="b ba">Tailwind CSS v4</span>
    <span class="b">Node.js + Express</span><span class="b">TypeScript 5.9</span><span class="b">MySQL 8</span>
    <span class="b">Zod</span><span class="b">Argon2 + JWT</span><span class="b">TOTP 2FA</span><span class="b">node-cron</span>
  </div>
  <div class="as">
    <strong style="color:#C26D3A">Multi-Tenant Architecture:</strong>
    One platform instance serves unlimited restaurant brands. Each restaurant owns multiple branches.
    Every API, DB query, and UI panel is strictly scoped by restaurantId then branchId.
    Role-based access control governs every endpoint at the middleware layer.
    Data is physically isolated per tenant — no cross-restaurant leakage is possible by design.
  </div>
</div>

<div class="sec pb">
  <h1 class="st">Executive Overview and Multi-Tenant Architecture</h1>
  <p class="lead">Emily Cafe is a production-grade SaaS platform built for multi-branch restaurant operations. It replaces disconnected spreadsheets, legacy POS terminals, and paper-based KOTs with a single unified browser-based platform.</p>
  <div class="ad avoid">
    <div class="ar"><div class="ab dk">Emily Cafe SaaS Platform (Super Admin)</div></div>
    <div class="aconn">↓</div>
    <div class="ar"><div class="ab ac">Restaurant A</div><div class="ab ac">Restaurant B</div><div class="ab">Restaurant N…</div></div>
    <div class="aconn">↓</div>
    <div class="ar"><div class="ab">Branch 1</div><div class="ab">Branch 2</div><div class="ab">Branch 3</div></div>
    <div class="aconn">↓</div>
    <div class="ar"><div class="ab">POS</div><div class="ab">KDS</div><div class="ab">Tables</div><div class="ab">Inventory</div><div class="ab">Reports</div></div>
    <p style="font-size:.72rem;color:#78716C;margin-top:12px">Platform → Restaurant → Branch → Operational Modules</p>
  </div>
  <div class="g2">
    <div class="card ca avoid">
      <h3>Tenant Isolation</h3>
      <ul class="fl"><li>Every row carries restaurantId and branchId</li><li>All queries filtered server-side, never by client</li><li>Branch staff see only their branch data</li><li>Owners see all branches of their restaurant</li><li>Super Admin sees platform-wide aggregates</li></ul>
    </div>
    <div class="card avoid">
      <h3>Operational Hierarchy</h3>
      <ul class="fl"><li>Restaurant owns subscription and master menu</li><li>Branch is a physical location with own tables and staff</li><li>Branch-level menu price overrides supported</li><li>Consolidated cross-branch owner reporting</li><li>Independent kitchen stations per branch</li></ul>
    </div>
  </div>
</div>

<div class="sec pb">
  <h1 class="st">Tech Stack and Engineering Highlights</h1>
  <div class="g2">
    <div class="card ca avoid">
      <h3>Backend</h3>
      <ul class="fl">
        <li>Node.js 20 + TypeScript 5.9 + Express 4</li><li>MySQL 8 (Aiven hosted, TLS)</li>
        <li>Argon2id password hashing</li><li>JWT access + HttpOnly refresh cookie rotation</li>
        <li>TOTP 2FA via otplib, AES-256-GCM secret encryption</li><li>Zod schema validation on all inputs</li>
        <li>Helmet, CORS whitelist, CSRF origin check</li><li>Rate limiting per route</li>
        <li>Multer + MIME validation for uploads</li><li>node-cron for subscription + backup jobs</li>
        <li>Nodemailer SMTP with console fallback</li><li>13 idempotent migrations, 52+ tables</li>
      </ul>
    </div>
    <div class="card avoid">
      <h3>Frontend</h3>
      <ul class="fl">
        <li>Next.js 16 App Router + React 19</li><li>Tailwind CSS v4 (JIT, design tokens)</li>
        <li>Plus Jakarta Sans (UI) + JetBrains Mono (data)</li><li>React Context for auth state</li>
        <li>Axios with silent access-token refresh interceptor</li><li>30-min idle-session auto-logout</li>
        <li>Recharts for sales dashboards</li><li>qrcode.react for table QR generation</li>
        <li>react-hot-toast for feedback</li><li>Client-side print layout for invoices</li>
        <li>Role-aware AppShell shared across all dashboard routes</li>
      </ul>
    </div>
  </div>
  <div class="card avoid" style="margin-top:12px">
    <h3>Key Engineering Patterns</h3>
    <ul class="fl">
      <li><strong>Multi-KOT per order:</strong> kot_sent flag on order_items tracks fired items; new additions auto-generate a fresh KOT routed to the correct kitchen station</li>
      <li><strong>Kitchen station routing:</strong> kitchen_station_id on categories and menu_items routes KOT items to the matching station display</li>
      <li><strong>Dynamic RBAC:</strong> requireBranchPermission checks role_permissions for custom roles, falls back to built-in role defaults</li>
      <li><strong>Append-only audit log:</strong> No UPDATE or DELETE path exists on audit_logs via API; all writes are INSERT-only with IP capture</li>
      <li><strong>Portable SQL backup:</strong> Node-based SQL dumper with 14-day retention cron (no mysqldump binary required)</li>
      <li><strong>Subscription lifecycle automation:</strong> Daily cron fires 30/7/1-day reminders, auto-expires subscriptions + suspends restaurants past grace period</li>
    </ul>
  </div>
</div>

<div class="sec pb">
  <h1 class="st">Database Schema and Migrations Summary</h1>
  <p class="lead">13 migration files applied sequentially, adding <strong>52+ tables</strong> across all functional domains. All migrations are idempotent and safe to re-run.</p>
  <table>
    <thead><tr><th>Domain</th><th>Tables</th></tr></thead>
    <tbody>${tables.map(function(r){return '<tr><td><strong>'+r[0]+'</strong></td><td><code>'+r[1]+'</code></td></tr>';}).join('')}</tbody>
  </table>
  <div class="hb avoid">Migration safety: Every ALTER TABLE first checks INFORMATION_SCHEMA.COLUMNS before adding a column. Every CREATE TABLE uses IF NOT EXISTS. Foreign key charset + collation compatibility verified against existing column definitions.</div>
</div>

${modules.map(function(m) {
  return '<div class="ms avoid"><div class="mh"><div class="mdot"></div><div class="mtitle">' + m.name + '</div></div><p class="mdesc">' + m.desc + '</p>' + figure(m.ss, m.name) + '</div>';
}).join('')}

<div class="sec pb">
  <h1 class="st">RBAC and Security Model</h1>
  <p class="lead">Every API route is protected by requireBranchPermission middleware. The authenticated user's role or custom role + permission matrix is evaluated server-side — the client never controls data scope.</p>
  <table>
    <thead><tr><th>Role</th><th>Scope and Access</th></tr></thead>
    <tbody>${roles.map(function(r){return '<tr><td><strong><code>'+r[0]+'</code></strong></td><td>'+r[1]+'</td></tr>';}).join('')}</tbody>
  </table>
  <div class="g2">
    <div class="card ca avoid">
      <h3>Custom Role Engine</h3>
      <ul class="fl"><li>Owners create custom roles per restaurant</li><li>72 system permissions seeded across 12 modules</li><li>role_permissions junction table controls the matrix</li><li>Middleware falls back to default role if no custom_role_id</li><li>Permission changes take effect immediately on next request</li></ul>
    </div>
    <div class="card avoid">
      <h3>Secure File Uploads</h3>
      <ul class="fl"><li>POST /api/uploads/:category (restaurant-logo, menu-item, expense-receipt)</li><li>Strict MIME whitelist: JPEG, PNG, WebP, PDF for receipts</li><li>5 MB maximum per file</li><li>UUID-randomised filenames preventing path traversal</li><li>X-Content-Type-Options: nosniff on static serve</li></ul>
    </div>
  </div>
</div>

<div class="sec pb">
  <h1 class="st">API Endpoints Reference</h1>
  <p class="lead">All endpoints return JSON. Auth-required routes expect a valid Bearer access token or the HttpOnly cookie set by /api/auth/login. Rate limits apply on all public auth endpoints.</p>
  <table>
    <thead><tr><th>Methods</th><th>Path(s)</th><th>Auth</th><th>Purpose</th></tr></thead>
    <tbody>${apiRows.map(function(r){return '<tr>'+r.map(function(c){return '<td>'+c+'</td>';}).join('')+'</tr>';}).join('')}</tbody>
  </table>
</div>

<div class="sec pb">
  <h1 class="st">Local Setup and Remaining Roadmap</h1>
  <div class="card ca avoid">
    <h3>Quick Start</h3>
    <pre style="background:#1F1A17;color:#FAF7F2;padding:14px;border-radius:7px;line-height:1.9;overflow:auto">
git clone &lt;repo&gt; emily-cafe &amp;&amp; cd emily-cafe

# Backend
cp backend/.env.example backend/.env     # fill DB_HOST, JWT secrets, SMTP vars
npm --prefix backend install
npm --prefix backend run dev             # API running on http://localhost:4000

# Seed Super Admin account
npm --prefix backend run seed:superadmin

# Apply all migrations (idempotent, safe to re-run)
npm --prefix backend run migrate:013

# Frontend
npm --prefix frontend install
npm --prefix frontend run dev            # App running on http://localhost:3000
    </pre>
  </div>
  <div class="g2" style="margin-top:12px">
    <div class="card avoid">
      <h3>Required Environment Variables</h3>
      <ul class="fl"><li>DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME</li><li>JWT_ACCESS_SECRET, JWT_REFRESH_SECRET</li><li>CLIENT_URL (CORS whitelist)</li><li>SMTP_HOST, SMTP_USER, SMTP_PASS (optional)</li><li>SMS_GATEWAY_URL, WHATSAPP_GATEWAY_URL (optional)</li><li>SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD</li></ul>
    </div>
    <div class="card avoid">
      <h3>Remaining SRS Roadmap</h3>
      <ul class="fl"><li>Live QR self-ordering (customer-facing menu app)</li><li>Real-time WebSocket KOT notifications</li><li>Zomato / Swiggy order auto-accept webhook handler</li><li>Loyalty and rewards points system</li><li>WhatsApp Business API for order alerts</li><li>Employee payroll and salary slip generation</li><li>Mobile app (React Native)</li><li>ML demand forecasting and smart reorder suggestions</li><li>Franchise management module</li></ul>
    </div>
  </div>
</div>

</body></html>`;

fs.writeFileSync(HTML_PATH, html, 'utf8');
console.log('HTML written to:', HTML_PATH);

(async function() {
  console.log('Rendering PDF...');
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'networkidle' });
  await page.waitForTimeout(4000);
  await page.pdf({
    path: PDF_PATH,
    format: 'A4',
    printBackground: true,
    margin: { top: '16mm', bottom: '16mm', left: '15mm', right: '15mm' },
  });
  await browser.close();

  const stats = fs.statSync(PDF_PATH);
  const screenshots = fs.readdirSync(SS_DIR).filter(function(f) { return f.endsWith('.png'); });
  console.log('='.repeat(55));
  console.log('PDF path:   ' + PDF_PATH);
  console.log('PDF size:   ' + (stats.size / 1024 / 1024).toFixed(2) + ' MB');
  console.log('Screenshots: ' + screenshots.length + ' files');
  screenshots.forEach(function(f) { console.log('  * ' + f); });
  console.log('='.repeat(55));
})();
