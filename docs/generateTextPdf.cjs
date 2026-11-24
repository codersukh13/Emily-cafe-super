// Emily Cafe Complete Functionality & Technical Specification PDF Generator (No Images)
// Comprehensive, exhaustive textual documentation covering all modules, workflows, schema, APIs, security & operations.
'use strict';
const { chromium } = require('../backend/node_modules/playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PDF_PATH = path.join(ROOT, 'docs', 'Emily_Cafe_Complete_Functionality_Guide.pdf');
const HTML_PATH = path.join(ROOT, 'docs', 'Emily_Cafe_Complete_Functionality_Guide.html');

const now = new Date().toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' });

const css = `
*{box-sizing:border-box;margin:0;padding:0}
html{font-size:10pt}
body{font-family:'Plus Jakarta Sans',sans-serif;color:#1F1A17;background:#FFFFFF;line-height:1.6}
code{font-family:'JetBrains Mono',monospace;font-size:.85em;background:#F4EFEA;padding:2px 5px;border-radius:4px;color:#8C3B14}
pre{font-family:'JetBrains Mono',monospace;font-size:.8em;background:#1F1A17;color:#FAF7F2;padding:14px;border-radius:6px;line-height:1.5;overflow:auto}
@page{size:A4;margin:18mm 16mm}
.pb{break-before:page}
.avoid{break-inside:avoid}

/* COVER */
.cover{background:#1F1A17;color:#FAF7F2;min-height:260mm;display:flex;flex-direction:column;justify-content:center;padding:50px 54px;break-after:page}
.ey{font-size:.8rem;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:#C26D3A;margin-bottom:18px}
.ct{font-size:2.8rem;font-weight:800;line-height:1.2;color:#FAF7F2;margin-bottom:16px}
.cs{font-size:1.25rem;font-weight:300;color:#D6C5B8;margin-bottom:30px}
.cd{font-size:.85rem;color:#A8A29E;margin-bottom:36px}
.br{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:36px}
.b{background:#2C2520;color:#FAF7F2;border:1px solid #443932;border-radius:4px;padding:4px 12px;font-size:.76rem;font-weight:600}
.ba{background:#C26D3A;border-color:#C26D3A;color:#fff}
.as{background:#2C2520;border-left:4px solid #C26D3A;border-radius:6px;padding:18px 22px;color:#E8DED4;font-size:.88rem;line-height:1.7}

/* HEADINGS */
.sec{padding:26px 0}
h1.st{font-size:1.85rem;font-weight:800;color:#1F1A17;margin-bottom:12px;padding-bottom:8px;border-bottom:2.5px solid #C26D3A}
h2.sst{font-size:1.3rem;font-weight:700;color:#2C2520;margin:22px 0 10px;padding-bottom:4px;border-bottom:1px solid #E8DED4}
h3{font-size:1.05rem;font-weight:700;color:#1F1A17;margin:16px 0 6px}
h4{font-size:.92rem;font-weight:700;color:#C26D3A;margin:12px 0 4px;text-transform:uppercase;letter-spacing:.05em}
p{margin-bottom:10px;font-size:.92rem;color:#332922;text-align:justify}
.lead{font-size:1rem;color:#241D18;margin-bottom:16px;font-weight:500}

/* CARDS & BOXES */
.card{background:#FAF7F2;border:1px solid #E8DED4;border-radius:8px;padding:16px 18px;margin-bottom:14px}
.ca{border-left:4px solid #C26D3A}
.callout{background:#FEF3EC;border:1px solid #FDDAB8;border-left:4px solid #C26D3A;border-radius:6px;padding:12px 16px;margin:12px 0;font-size:.9rem}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:14px}

/* LISTS */
ul.fl{list-style:none;padding:0;margin-bottom:10px}
ul.fl li{padding:3px 0 3px 18px;position:relative;font-size:.9rem;color:#332922}
ul.fl li::before{content:'✦';position:absolute;left:0;color:#C26D3A;font-size:.65rem;top:5px}

ol.num{padding-left:20px;margin-bottom:10px}
ol.num li{padding:3px 0;font-size:.9rem;color:#332922}

/* TABLES */
table{width:100%;border-collapse:collapse;font-size:.8rem;break-inside:avoid;margin:14px 0 18px}
thead tr{background:#1F1A17;color:#FAF7F2}
thead th{padding:8px 10px;text-align:left;font-weight:600;font-size:.82rem}
tbody tr{border-bottom:1px solid #EFEAE4}
tbody tr:nth-child(even){background:#FAF7F2}
tbody td{padding:7px 10px;vertical-align:top;line-height:1.5}
.method{font-weight:700;font-family:'JetBrains Mono',monospace;display:inline-block;min-width:48px}
.m-get{color:#059669}.m-post{color:#D97706}.m-patch{color:#2563EB}.m-put{color:#7C3AED}.m-del{color:#DC2626}
`;

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<title>Emily Cafe — Comprehensive System & Functionality Guide</title>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet"/>
<style>${css}</style>
</head>
<body>

<!-- COVER PAGE -->
<div class="cover">
  <div class="ey">Complete Technical & Functional Specification</div>
  <div class="ct">Emily Cafe<br/>Multi-Branch Restaurant<br/>Management SaaS</div>
  <div class="cs">Exhaustive System Documentation, Core Modules, Business Logic, Workflows, Database Architecture & API Reference</div>
  <div class="cd">Publication Date: ${now} &nbsp;·&nbsp; Software Version: Production v1.0.0</div>
  <div class="br">
    <span class="b ba">Next.js 16 App Router</span><span class="b ba">React 19</span><span class="b ba">Tailwind CSS v4</span>
    <span class="b">Node.js Express</span><span class="b">TypeScript 5.9</span><span class="b">MySQL 8.0 Enterprise</span>
    <span class="b">Argon2id + JWT</span><span class="b">TOTP 2FA</span><span class="b">Multi-KOT Engine</span><span class="b">Dynamic RBAC</span>
  </div>
  <div class="as">
    <strong>Document Scope:</strong> This document contains complete, end-to-end documentation of every feature, data flow, operational rule, authorization matrix, database entity, and API endpoint implemented across the Emily Cafe SaaS platform. It serves as the primary system manual for system administrators, restaurant owners, branch managers, and engineering teams.
  </div>
</div>

<!-- SECTION 1: SYSTEM OVERVIEW & ARCHITECTURE -->
<div class="sec pb">
  <h1 class="st">1. System Overview & Multi-Tenant Architecture</h1>
  <p class="lead">Emily Cafe is an enterprise-ready, multi-tenant Software-as-a-Service (SaaS) platform built specifically to manage single cafes, high-volume dining restaurants, and expansive multi-branch cafe chains under a single unified infrastructure.</p>

  <h2 class="sst">1.1 Tenancy & Data Isolation Model</h2>
  <p>The system enforces strict multi-tenancy based on a 4-tier hierarchy: <strong>Platform (Super Admin) &rarr; Restaurant Organization (Tenant) &rarr; Physical Branches &rarr; Operational Subsystems</strong>.</p>
  
  <div class="grid2">
    <div class="card ca avoid">
      <h4>Tenant (Restaurant) Level</h4>
      <p>The Restaurant entity represents the legal business brand. The Owner User owns this record. Subscriptions, custom roles, top-level master menus, recipes, and brand-wide accounting reports are linked to <code>restaurant_id</code>.</p>
    </div>
    <div class="card ca avoid">
      <h4>Branch (Location) Level</h4>
      <p>Branches represent physical establishments. Each branch has its own physical dining areas, tables, kitchen stations, inventory bins, staff roster, cash drawers, and daily sales orders. Tables link to <code>branch_id</code>.</p>
    </div>
  </div>

  <div class="callout avoid">
    <strong>Strict Server-Side Isolation Guarantee:</strong> No client-submitted tenant identifier is ever trusted blindly. The backend authentication middleware inspects the verified JWT access token, resolves the user's authorized branch associations, and enforces scope at the SQL query level (e.g. <code>WHERE restaurant_id = ? AND branch_id = ?</code>). Cross-tenant data leakage is architecturally impossible.
  </div>

  <h2 class="sst">1.2 Core Technology Stack</h2>
  <div class="card avoid">
    <ul class="fl">
      <li><strong>Frontend Layer:</strong> Next.js 16 App Router with React 19 and Tailwind CSS v4. Typography utilizes <em>Plus Jakarta Sans</em> for interfaces and <em>JetBrains Mono</em> for prices, timestamps, invoice numbers, and KOT identifiers. State management utilizes custom React Contexts (AuthContext) and Axios interceptors for automatic silent token refresh.</li>
      <li><strong>Backend Layer:</strong> Express 4 application built entirely in TypeScript 5.9 with strict type-checking, modular domain architecture, centralized error handling (<code>AppError</code>), and Zod schema validation on 100% of incoming payloads.</li>
      <li><strong>Database & Persistence:</strong> MySQL 8 hosted on Aiven Cloud with InnoDB engine, utf8mb4 charset, strict foreign key constraints, ACID transaction boundaries on financial & order checkouts, and 13 idempotent migration scripts.</li>
      <li><strong>Security & Authentication:</strong> Argon2id hashing with unique salts, dual-token JWT flow (short-lived access token + HttpOnly SameSite refresh cookie), RFC 6238 TOTP Two-Factor Authentication with AES-256-GCM encrypted secrets, and 30-minute idle-session auto-logout.</li>
    </ul>
  </div>
</div>

<!-- SECTION 2: AUTHENTICATION & ACCESS CONTROL -->
<div class="sec pb">
  <h1 class="st">2. Authentication, 2FA Security & Dynamic RBAC</h1>

  <h2 class="sst">2.1 Dual-Token Authentication & Session Lifecycle</h2>
  <p>User authentication is designed for bank-grade security while maintaining seamless user ergonomics:</p>
  <ol class="num">
    <li><strong>Login:</strong> User provides email and password. Password verification uses Argon2id with memory cost parameters.</li>
    <li><strong>Token Issuance:</strong> Upon successful credentials verification, the server issues a 15-minute Bearer Access Token (stored in memory) and sets a 7-day cryptographically random Refresh Token in an <code>HttpOnly</code>, <code>Secure</code>, <code>SameSite=Strict</code> cookie.</li>
    <li><strong>Refresh Token Rotation:</strong> Whenever the refresh endpoint (<code>POST /api/auth/refresh</code>) is called, the old refresh token is revoked immediately in the <code>refresh_tokens</code> table, and a new token pair is issued, preventing token replay attacks.</li>
    <li><strong>Idle Auto-Logout:</strong> The frontend client tracks mouse, keyboard, and touch listeners. If 30 minutes pass without user activity, the local token is cleared and the user is redirected to the login screen with a session timeout alert.</li>
  </ol>

  <h2 class="sst">2.2 Time-Based One-Time Password (TOTP) 2FA</h2>
  <p>Super Admins and Restaurant Owners can secure their accounts using RFC 6238 TOTP (compatible with Google Authenticator, Authy, and Microsoft Authenticator):</p>
  <ul class="fl">
    <li><strong>Secret Generation:</strong> <code>POST /api/auth/2fa/setup</code> generates a secure 32-character base32 secret and an <code>otpauth://</code> URI.</li>
    <li><strong>Encrypted Storage:</strong> The plain secret is never stored in plain text. It is encrypted using AES-256-GCM with a master key derived from <code>JWT_ACCESS_SECRET</code> and stored in <code>users.totp_secret_encrypted</code>.</li>
    <li><strong>Verification & Activation:</strong> The user enters the 6-digit code shown in their app (<code>POST /api/auth/2fa/verify-enable</code>). The backend decrypts the secret, verifies code drift (+/- 1 step), and sets <code>totp_enabled = TRUE</code>.</li>
    <li><strong>2FA Login Challenge:</strong> When an account with 2FA enabled logs in, <code>/api/auth/login</code> returns <code>{ require2fa: true, tempToken }</code>. Full session tokens are only granted after verifying the OTP via <code>POST /api/auth/2fa/verify-login</code>.</li>
  </ul>

  <h2 class="sst">2.3 Dynamic Role-Based Access Control (RBAC) Matrix</h2>
  <p>The system provides 9 standardized system roles along with an enterprise Custom Role Engine:</p>
  <table>
    <thead><tr><th>Role Name</th><th>Scope Level</th><th>Key Permissions & Capabilities</th></tr></thead>
    <tbody>
      <tr><td><strong>SUPER_ADMIN</strong></td><td>Platform Wide</td><td>Manage all restaurant tenants, plans, database backups, automated jobs, and system audit logs.</td></tr>
      <tr><td><strong>OWNER</strong></td><td>Restaurant Wide</td><td>Full control over all branches, billing, master menu, staff assignments, custom roles, and P&L.</td></tr>
      <tr><td><strong>BRANCH_MANAGER</strong></td><td>Branch Level</td><td>Complete branch operations: staff roster, floor tables, inventory levels, local expenses, and attendance.</td></tr>
      <tr><td><strong>CASHIER</strong></td><td>Branch Level</td><td>POS access, order creation, split payment processing, discounts, and customer invoice printing.</td></tr>
      <tr><td><strong>WAITER</strong></td><td>Branch Level</td><td>Table status view, running order creation, table item modifications, and KOT dispatching.</td></tr>
      <tr><td><strong>KITCHEN_STAFF</strong></td><td>Branch Level</td><td>Access Kitchen Display System (KDS), view station-filtered KOTs, update prep status to Ready.</td></tr>
      <tr><td><strong>INVENTORY_MANAGER</strong></td><td>Branch Level</td><td>Manage raw ingredients, purchase orders, stock balance, reorder thresholds, and inter-branch transfers.</td></tr>
      <tr><td><strong>ACCOUNTANT</strong></td><td>Branch Level</td><td>Record branch expenses, verify tax summaries, review COGS and profit & loss statements.</td></tr>
      <tr><td><strong>CUSTOM_ROLE</strong></td><td>Granular Scope</td><td>Custom role created by Owner with toggleable access across 72 system permissions.</td></tr>
    </tbody>
  </table>
</div>

<!-- SECTION 3: MENU & CUSTOMIZATION ENGINE -->
<div class="sec pb">
  <h1 class="st">3. Menu Architecture, Variants, Add-ons & Overrides</h1>
  <p class="lead">The Emily Cafe Menu Engine is structured to handle everything from standard cafe beverages to complex multi-step custom dishes with size variations, preparation styles, and paid add-on groups.</p>

  <h2 class="sst">3.1 Hierarchical Menu Modeling</h2>
  <div class="card avoid">
    <h4>1. Categories (<code>categories</code>)</h4>
    <p>Organizes items into logical groups (e.g., Hot Brews, Artisanal Pizzas, Pasta, Desserts). Each category has a <code>sort_order</code>, <code>status</code> ('active'/'inactive'), and an optional <code>kitchen_station_id</code> for default kitchen routing.</p>
    
    <h4>2. Menu Items (<code>menu_items</code>)</h4>
    <p>Base item definition containing <code>name</code>, <code>description</code>, <code>base_price</code>, <code>tax_rate</code> (e.g. 5.00% GST), and optional station override (<code>kitchen_station_id</code>).</p>

    <h4>3. Variants (<code>menu_item_variants</code>)</h4>
    <p>Allows distinct product variations that alter the base price (e.g., Size: Small +$0, Medium +$40, Large +$80; or Roast Type: Blonde, Medium, Dark). Only one variant can be selected per ordered item.</p>

    <h4>4. Add-on Groups & Add-ons (<code>menu_item_addon_groups</code>, <code>menu_item_addons</code>)</h4>
    <p>Groups of optional modifiers. Groups specify <code>min_selections</code> (e.g., 0 for optional, 1 for mandatory) and <code>max_selections</code> (e.g., up to 3 extra toppings). Individual add-ons carry an incremental price (e.g., Extra Cheese +$30, Oat Milk +$25).</p>

    <h4>5. Branch-Specific Overrides (<code>branch_menu_items</code>)</h4>
    <p>Enables individual branches to override an item's base price (e.g., Airport branch vs High Street branch) or mark an item temporarily Out of Stock (<code>is_available = FALSE</code>) without altering the master catalog.</p>
  </div>

  <h2 class="sst">3.2 Order Line Item Snapshot Integrity</h2>
  <p>To ensure historical financial records remain immutable when menu prices change in the future, every order line item (<code>order_items</code>) stores an immutable snapshot of <code>item_name_snapshot</code>, <code>unit_price</code>, and creates detailed child rows in <code>order_item_customizations</code> capturing chosen variants and add-on names with their exact historical price.</p>
</div>

<!-- SECTION 4: TABLE MANAGEMENT & QR ORDERING -->
<div class="sec pb">
  <h1 class="st">4. Dining Areas, Table Management & QR Code Engine</h1>

  <h2 class="sst">4.1 Dining Area & Floor Plan Modeling</h2>
  <p>Restaurants organize seating into distinct physical or ambient zones (e.g., Main Dining Hall, Outdoor Patio, Balcony, VIP Lounge, Private Dining Room). Each dining area contains individually numbered tables with dedicated capacities:</p>
  <ul class="fl">
    <li><strong><code>dining_areas</code>:</strong> Contains <code>branch_id</code>, <code>name</code>, <code>description</code>, <code>sort_order</code>, and <code>status</code>.</li>
    <li><strong><code>restaurant_tables</code>:</strong> Contains <code>dining_area_id</code>, <code>table_number</code> (e.g. T-01, Patio-4), <code>capacity</code> (number of seats), and <code>status</code>.</li>
  </ul>

  <h2 class="sst">4.2 Table State Machine</h2>
  <p>Tables progress through four real-time color-coded states:</p>
  <table>
    <thead><tr><th>State Name</th><th>Visual Color</th><th>Operational Meaning</th></tr></thead>
    <tbody>
      <tr><td><code>AVAILABLE</code></td><td>Emerald Green</td><td>Table is clean, unoccupied, and ready to seat guests.</td></tr>
      <tr><td><code>OCCUPIED</code></td><td>Amber Yellow</td><td>Guests are seated; an open running order exists with active items/KOTs.</td></tr>
      <tr><td><code>RESERVED</code></td><td>Rose Red</td><td>Table is held for an upcoming customer booking.</td></tr>
      <tr><td><code>CLEANING</code></td><td>Sky Blue</td><td>Guests have paid and vacated; table is being sanitized and reset.</td></tr>
    </tbody>
  </table>

  <h2 class="sst">4.3 QR Code Contactless Ordering</h2>
  <p>The system generates distinct vector QR codes for every physical table. Scanning the QR code directs the guest's mobile browser to a branch-scoped digital menu pre-populated with the exact <code>table_id</code>, enabling self-service order browsing and seamless POS coordination.</p>
</div>

<!-- SECTION 5: POS, RUNNING ORDERS & MULTI-KOT -->
<div class="sec pb">
  <h1 class="st">5. POS, Running Table Orders & Multi-KOT Kitchen Routing</h1>
  <p class="lead">Emily Cafe features a specialized Point of Sale (POS) and Multi-KOT engine designed to solve the real-world operational challenges of busy restaurant service where guests order in rounds.</p>

  <h2 class="sst">5.1 Running Table Orders Workflow</h2>
  <ol class="num">
    <li><strong>Order Initialization:</strong> Waiter or Cashier selects an available table. An order is created with status <code>PENDING</code> or <code>OPEN</code>. Table status automatically switches to <code>OCCUPIED</code>.</li>
    <li><strong>Round 1 Ordering:</strong> Staff adds Starters and Beverages. Each item is inserted into <code>order_items</code> with <code>kot_sent = FALSE</code>.</li>
    <li><strong>Firing KOT 1:</strong> Staff clicks "Fire KOT". The system queries all un-sent items (<code>kot_sent = FALSE</code>), batches them, generates KOT #1 (e.g. <code>KOT-T01-1</code>), marks the items as <code>kot_sent = TRUE</code>, and routes tickets to their respective kitchen stations.</li>
    <li><strong>Round 2 Additions:</strong> 20 minutes later, the table orders Main Course items. These items enter the existing open order with <code>kot_sent = FALSE</code>. Existing items already in prep are not duplicated.</li>
    <li><strong>Firing KOT 2:</strong> Staff clicks "Send to Kitchen". The engine detects only the new round of items and generates KOT #2 (<code>KOT-T01-2</code>). The kitchen receives an incremental preparation ticket.</li>
    <li><strong>Settlement & Clearance:</strong> Once dining is complete, the Cashier applies any discounts, records split payments, prints the final invoice, and closes the order. The table automatically switches to <code>CLEANING</code> or <code>AVAILABLE</code>.</li>
  </ol>

  <h2 class="sst">5.2 Kitchen Station Routing Engine</h2>
  <p>To eliminate kitchen bottlenecks, food orders are routed to specialized station screens (or printers):</p>
  <div class="card avoid">
    <h4>Routing Logic & Priority:</h4>
    <p>1. Item-Level Override: If <code>menu_items.kitchen_station_id</code> is set, the ticket routes to that specific station.<br/>
    2. Category-Level Fallback: If item has no station, it inherits <code>categories.kitchen_station_id</code>.<br/>
    3. Default Main Kitchen: If neither is defined, the item routes to the branch's primary kitchen display.</p>
  </div>

  <h2 class="sst">5.3 Kitchen Display System (KDS) Status Progression</h2>
  <p>Kitchen display screens automatically update every 15 seconds. Cooks interact with tickets using a simple 3-stage progression:</p>
  <ul class="fl">
    <li><strong>NEW (Amber):</strong> Ticket just arrived from POS. Displays elapsed timer to track preparation delays.</li>
    <li><strong>PREPARING (Blue):</strong> Chef has acknowledged the ticket and cooking has begun.</li>
    <li><strong>READY (Green):</strong> Food is plated. Alert is triggered for waitstaff to pick up and serve the table.</li>
  </ul>
</div>

<!-- SECTION 6: BILLING, PAYMENTS & INVOICING -->
<div class="sec pb">
  <h1 class="st">6. Billing, Split Payments, Taxes & Invoicing</h1>

  <h2 class="sst">6.1 Financial Calculations & Rounding Rules</h2>
  <p>Every order calculates financials through deterministic, auditable formulae:</p>
  <div class="card avoid">
    <p>
      <code>Subtotal</code> = &sum; (Item Unit Price + Customization Price) &times; Quantity<br/>
      <code>Discount Total</code> = Fixed Amount Discount OR (Subtotal &times; Discount Percentage)<br/>
      <code>Taxable Amount</code> = Subtotal &minus; Discount Total<br/>
      <code>Tax Total</code> = &sum; (Taxable Item Amount &times; Item Tax Rate)<br/>
      <code>Grand Total</code> = Round(Taxable Amount + Tax Total + Service Charge, 2)
    </p>
  </div>

  <h2 class="sst">6.2 Multi-Method Split Payments</h2>
  <p>Customers can settle a single invoice using multiple payment tenders. The <code>order_payments</code> table tracks individual splits:</p>
  <ul class="fl">
    <li><strong>Supported Payment Methods:</strong> CASH, CARD, UPI / QR, DIGITAL_WALLET, DIRECT_BANK_TRANSFER, COMPLIMENTARY (Manager Comp).</li>
    <li><strong>Validation Boundary:</strong> An order cannot be transitioned to <code>PAID</code> until the sum of all successful payment records equals or exceeds <code>grand_total</code>. Any excess cash tender is automatically calculated and recorded as <code>change_returned</code>.</li>
  </ul>

  <h2 class="sst">6.3 Invoicing & Compliance</h2>
  <p>The system generates printable thermal receipt invoices (58mm/80mm) as well as full A4 PDF invoices. Invoices include branch GSTIN, FSSAI license number, invoice sequence number, itemized tax split (CGST + SGST), and payment summary.</p>
</div>

<!-- SECTION 7: INVENTORY, PURCHASES & RECIPES -->
<div class="sec pb">
  <h1 class="st">7. Inventory Management, Purchases, Transfers & Recipes</h1>
  <p class="lead">The supply chain module maintains accurate real-time stock balances across all branch locations, tracks purchase orders from suppliers, and automates Cost of Goods Sold (COGS) through ingredient recipe linking.</p>

  <h2 class="sst">7.1 Inventory Data Structure</h2>
  <ul class="fl">
    <li><strong><code>inventory_items</code>:</strong> Catalog of raw ingredients (e.g., Whole Milk, Espresso Beans, Flour, Mozzarella). Stores <code>unit</code> (kg, ltr, pcs, g), <code>cost_price</code>, and global minimum reorder level.</li>
    <li><strong><code>branch_inventory</code>:</strong> Physical stock balance per branch (<code>quantity_on_hand</code>).</li>
    <li><strong><code>inventory_transactions</code>:</strong> Append-only stock ledger recording every balance movement with transaction types: <code>PURCHASE_RECEIPT</code>, <code>ORDER_CONSUMPTION</code>, <code>WASTAGE_SPOILAGE</code>, <code>STOCK_TRANSFER_IN</code>, <code>STOCK_TRANSFER_OUT</code>, <code>MANUAL_AUDIT_ADJUSTMENT</code>.</li>
  </ul>

  <h2 class="sst">7.2 Inter-Branch Stock Transfers</h2>
  <p>Branches can transfer excess raw materials to sister branches without creating artificial purchase orders:</p>
  <ol class="num">
    <li>Source branch creates a transfer request specifying destination branch, items, and quantities (status: <code>PENDING</code>).</li>
    <li>Source branch dispatches items; source inventory is decremented (status: <code>IN_TRANSIT</code>).</li>
    <li>Destination branch receives and physically inspects the goods, clicking "Acknowledge Receipt". Destination inventory increments automatically (status: <code>COMPLETED</code>).</li>
  </ol>

  <h2 class="sst">7.3 Recipe Formulation & Automated COGS Deduction</h2>
  <p>Menu items are linked to raw ingredients through <code>recipes</code> and <code>recipe_items</code>. For example, a "Caffe Latte" recipe requires 18g Espresso Beans and 220ml Whole Milk. When a Latte is billed, the background inventory engine deducts these exact ingredient quantities from the branch's stock and calculates the exact production cost, enabling granular gross profit margin reporting.</p>
</div>

<!-- SECTION 8: EXPENSES, STAFF & ATTENDANCE -->
<div class="sec pb">
  <h1 class="st">8. Expenses, Staff Profiles, Attendance & Leave Management</h1>

  <h2 class="sst">8.1 Branch Expense Tracking</h2>
  <p>Operational profitability requires recording overhead costs beyond food cogs:</p>
  <ul class="fl">
    <li><strong>Categories:</strong> Rent, Electricity & Water, Kitchen Gas, Equipment Maintenance, Local Marketing, Cleaning Supplies, Waste Disposal, Packaging.</li>
    <li><strong>Receipt Upload:</strong> File upload support for attaching scanned invoices/receipts (stored in secure uploads directory).</li>
    <li><strong>P&L Integration:</strong> Monthly branch expenses are subtracted from Gross Margin to determine True Net Operating Profit.</li>
  </ul>

  <h2 class="sst">8.2 Staff Roster & Attendance</h2>
  <div class="card avoid">
    <h4>Staff Profiles (<code>employees</code>)</h4>
    <p>Stores employee code, full name, mobile, designation (Head Chef, Barista, Waiter, Cleaner), department, date of joining, monthly base salary, and optional linked user account.</p>

    <h4>Daily Attendance (<code>attendance</code>)</h4>
    <p>Records daily punch-in and punch-out timestamps with status badges: <code>PRESENT</code>, <code>ABSENT</code>, <code>HALF_DAY</code>, <code>ON_LEAVE</code>, <code>HOLIDAY</code>.</p>

    <h4>Leave Management (<code>leaves</code>)</h4>
    <p>Employees submit leave requests (Casual, Medical, Earned). Branch Managers review, approve, or reject requests with remarks, updating monthly payroll calculations.</p>
  </div>
</div>

<!-- SECTION 9: REPORTING & ANALYTICS -->
<div class="sec pb">
  <h1 class="st">9. Reporting, Executive Analytics & CSV Export Engine</h1>
  <p class="lead">The reporting module computes real-time financial, operational, and customer analytics with zero database deadlocks, utilizing optimized indexed queries and streaming CSV exports.</p>

  <h2 class="sst">9.1 Core Reporting Dimensions</h2>
  <table>
    <thead><tr><th>Report Title</th><th>Key Metrics & Breakdown</th><th>Business Value</th></tr></thead>
    <tbody>
      <tr><td><strong>Sales Summary</strong></td><td>Gross Revenue, Net Revenue, Order Count, Average Order Value (AOV), Total Discounts, Tax Breakdown.</td><td>Daily/monthly revenue performance tracking across branches.</td></tr>
      <tr><td><strong>Product Performance</strong></td><td>Top-selling items by quantity and revenue, least-ordered items, category contribution percentage.</td><td>Menu engineering, identifying star dishes and unprofitable items.</td></tr>
      <tr><td><strong>Payment & Tender</strong></td><td>Split by Cash, Card, UPI, Wallets, and Unpaid balance.</td><td>Cash drawer balancing, credit card reconciliation, digital payment audit.</td></tr>
      <tr><td><strong>Profit & Loss (P&L)</strong></td><td>Net Sales &minus; Cost of Goods Sold (COGS) &minus; Operating Expenses = <strong>Net Operating Profit</strong>.</td><td>True financial health monitoring for Owners and Accountants.</td></tr>
      <tr><td><strong>Inventory Valuation</strong></td><td>Current stock on hand, unit cost, total valuation, low-stock items approaching depletion.</td><td>Working capital management, preventing food stockouts.</td></tr>
      <tr><td><strong>Customer Analytics</strong></td><td>New vs returning customers, average visit frequency, top customers ranked by Lifetime Value (LTV).</td><td>Targeted marketing, loyalty campaigns, VIP guest recognition.</td></tr>
      <tr><td><strong>Branch Comparison</strong></td><td>Side-by-side revenue, order volume, table turn rate, and profit margins across all physical locations.</td><td>Owner executive dashboard, multi-location benchmark analysis.</td></tr>
    </tbody>
  </table>

  <h2 class="sst">9.2 Streaming CSV & Data Export</h2>
  <p>All reports support real-time data streaming to standard CSV format via <code>GET /api/reports/export?type=...&format=csv</code>, allowing finance teams to import cafe sales directly into Excel, Tally, or ERP software.</p>
</div>

<!-- SECTION 10: AUTOMATION, BACKUPS & INTEGRATIONS -->
<div class="sec pb">
  <h1 class="st">10. Automation, Automated Backups, Audit Logs & Integrations</h1>

  <h2 class="sst">10.1 Automated Cron Jobs</h2>
  <p>The platform runs background scheduled tasks managed by <code>node-cron</code>:</p>
  <ul class="fl">
    <li><strong>Subscription Expiry Daemon (Daily 00:00):</strong> Scans active SaaS tenant subscriptions. Sends multi-channel renewal notices at 30 days, 7 days, and 1 day prior to expiration. If a restaurant exceeds its grace period (default 3 days), the subscription transitions to <code>EXPIRED</code> and restaurant operations are safely suspended until payment.</li>
    <li><strong>Automated Database Backup Daemon (Daily 02:00 AM):</strong> Executes a complete database backup dumping all schema DDL and chunked data rows into <code>backend/backups/backup_emily_cafe_&lt;timestamp&gt;.sql</code>. Manages a 14-day rolling retention policy, automatically purging backups older than 14 days to preserve disk storage.</li>
  </ul>

  <h2 class="sst">10.2 Immutable Audit Trail (<code>audit_logs</code>)</h2>
  <p>To comply with enterprise compliance standards, every administrative, financial, and security action is recorded in an append-only ledger:</p>
  <div class="card avoid">
    <p><strong>Recorded Fields:</strong> <code>actor_user_id</code>, <code>restaurant_id</code>, <code>branch_id</code>, <code>action</code> (e.g. USER_PROMOTED, ITEM_DELETED, REFUND_ISSUED, 2FA_DISABLED), <code>module</code>, <code>record_id</code>, <code>old_value_json</code>, <code>new_value_json</code>, <code>ip_address</code>, and <code>created_at</code>.<br/>
    <strong>Security Enforcement:</strong> No SQL <code>UPDATE</code> or <code>DELETE</code> endpoints exist for this table. Logs cannot be modified or erased via application APIs.</p>
  </div>

  <h2 class="sst">10.3 Delivery Platforms Integration Foundation</h2>
  <p>Built-in architectural foundation for Zomato and Swiggy aggregators. Tracks external platform order webhooks, maps partner item IDs to internal menu records, coordinates kitchen preparation, and logs third-party commission deductions in settlement tables (<code>settlements</code>).</p>
</div>

<!-- SECTION 11: DATABASE SCHEMA & TABLE DIRECTORY -->
<div class="sec pb">
  <h1 class="st">11. Complete Database Schema Directory (52+ Tables)</h1>
  <p class="lead">The following directory details all active database tables created through the 13 sequential, idempotent migration scripts in <code>backend/migrations/</code>.</p>

  <table>
    <thead><tr><th>Functional Domain</th><th>Table Name</th><th>Primary Purpose & Key Foreign Keys</th></tr></thead>
    <tbody>
      <tr><td>Auth & Security</td><td><code>users</code></td><td>User credentials, role, active status, encrypted TOTP secrets.</td></tr>
      <tr><td>Auth & Security</td><td><code>refresh_tokens</code></td><td>Rotated HttpOnly refresh tokens with expiry and revocation tracking.</td></tr>
      <tr><td>Auth & Security</td><td><code>password_resets</code></td><td>One-time SHA-256 hashed password reset tokens.</td></tr>
      <tr><td>Organization</td><td><code>restaurants</code></td><td>Tenant brand entity owned by primary owner user.</td></tr>
      <tr><td>Organization</td><td><code>branches</code></td><td>Physical cafe locations linked to parent restaurant.</td></tr>
      <tr><td>Organization</td><td><code>branch_users</code></td><td>Staff branch assignments with roles or custom role links.</td></tr>
      <tr><td>Dynamic RBAC</td><td><code>roles</code></td><td>Custom role definitions created per restaurant.</td></tr>
      <tr><td>Dynamic RBAC</td><td><code>permissions</code></td><td>System permission catalog across all operational modules.</td></tr>
      <tr><td>Dynamic RBAC</td><td><code>role_permissions</code></td><td>Junction table mapping granted permissions to custom roles.</td></tr>
      <tr><td>Dining & Tables</td><td><code>dining_areas</code></td><td>Zones/sections within a branch (Indoor, Patio, Lounge).</td></tr>
      <tr><td>Dining & Tables</td><td><code>restaurant_tables</code></td><td>Individual dining tables with capacities and real-time status.</td></tr>
      <tr><td>Menu Management</td><td><code>categories</code></td><td>Menu categories with sort order and kitchen station routing.</td></tr>
      <tr><td>Menu Management</td><td><code>menu_items</code></td><td>Base dishes and drinks with prices, tax rates, station overrides.</td></tr>
      <tr><td>Menu Management</td><td><code>menu_item_variants</code></td><td>Size and type price modifiers (Small, Medium, Large).</td></tr>
      <tr><td>Menu Management</td><td><code>menu_item_addon_groups</code></td><td>Modifier groups with selection constraints (Min/Max).</td></tr>
      <tr><td>Menu Management</td><td><code>menu_item_addons</code></td><td>Individual selectable add-ons with extra cost prices.</td></tr>
      <tr><td>Menu Management</td><td><code>branch_menu_items</code></td><td>Branch-specific price overrides and local availability toggles.</td></tr>
      <tr><td>Orders & POS</td><td><code>orders</code></td><td>Master sales order records with financial totals and status.</td></tr>
      <tr><td>Orders & POS</td><td><code>order_items</code></td><td>Itemized order lines with snapshot prices and KOT sent flags.</td></tr>
      <tr><td>Orders & POS</td><td><code>order_item_customizations</code></td><td>Audit log of selected variants and add-ons per ordered item.</td></tr>
      <tr><td>Orders & POS</td><td><code>order_payments</code></td><td>Split payment ledger tracking cash, card, and UPI transactions.</td></tr>
      <tr><td>Orders & POS</td><td><code>order_taxes</code></td><td>Detailed tax breakdown per order (CGST, SGST, Service Tax).</td></tr>
      <tr><td>Orders & POS</td><td><code>order_discounts</code></td><td>Discounts applied to orders with authorization details.</td></tr>
      <tr><td>Kitchen System</td><td><code>kitchen_stations</code></td><td>Specialized prep stations (Grill, Pizza, Bar, Dessert).</td></tr>
      <tr><td>Kitchen System</td><td><code>kots</code></td><td>Kitchen Order Tickets generated per round of items with status.</td></tr>
      <tr><td>Kitchen System</td><td><code>kot_items</code></td><td>Line items on a kitchen ticket with preparation status.</td></tr>
      <tr><td>CRM & Guests</td><td><code>customers</code></td><td>Customer contact profiles, visit counts, and lifetime value.</td></tr>
      <tr><td>CRM & Guests</td><td><code>reservations</code></td><td>Advance table bookings with dates, guest counts, and status.</td></tr>
      <tr><td>Inventory & Supply</td><td><code>inventory_items</code></td><td>Raw material and ingredient catalog with measurement units.</td></tr>
      <tr><td>Inventory & Supply</td><td><code>branch_inventory</code></td><td>Physical inventory balances per ingredient per branch.</td></tr>
      <tr><td>Inventory & Supply</td><td><code>inventory_transactions</code></td><td>Ledger of stock additions, deductions, waste, and adjustments.</td></tr>
      <tr><td>Inventory & Supply</td><td><code>suppliers</code></td><td>Vendor directory with contact info, GSTIN, and credit terms.</td></tr>
      <tr><td>Inventory & Supply</td><td><code>purchases</code></td><td>Purchase order headers linked to suppliers and branches.</td></tr>
      <tr><td>Inventory & Supply</td><td><code>purchase_items</code></td><td>Itemized lines on purchase orders with quantities and unit costs.</td></tr>
      <tr><td>Inventory & Supply</td><td><code>stock_transfers</code></td><td>Inter-branch stock transfer header records and shipping status.</td></tr>
      <tr><td>Inventory & Supply</td><td><code>stock_transfer_items</code></td><td>Items and quantities included in an inter-branch transfer.</td></tr>
      <tr><td>Recipes & COGS</td><td><code>recipes</code></td><td>Recipe mapping linking a menu item to its constituent formula.</td></tr>
      <tr><td>Recipes & COGS</td><td><code>recipe_items</code></td><td>Quantity of raw ingredients consumed per recipe batch.</td></tr>
      <tr><td>Staff & HR</td><td><code>expense_categories</code></td><td>Categories for operational overheads (Rent, Power, Gas).</td></tr>
      <tr><td>Staff & HR</td><td><code>expenses</code></td><td>Branch expense ledger entries with receipt attachment paths.</td></tr>
      <tr><td>Staff & HR</td><td><code>employees</code></td><td>Staff HR profiles, designations, joining dates, salaries.</td></tr>
      <tr><td>Staff & HR</td><td><code>attendance</code></td><td>Daily employee check-in and check-out logs and work status.</td></tr>
      <tr><td>Staff & HR</td><td><code>leaves</code></td><td>Staff leave requests, leave types, balances, and manager remarks.</td></tr>
      <tr><td>SaaS Platform</td><td><code>subscription_plans</code></td><td>SaaS pricing plans (Basic, Pro, Enterprise) with limits.</td></tr>
      <tr><td>SaaS Platform</td><td><code>subscriptions</code></td><td>Tenant subscription records with dates, renewal status, grace.</td></tr>
      <tr><td>SaaS Platform</td><td><code>subscription_payments</code></td><td>Payment transactions for SaaS software subscription renewals.</td></tr>
      <tr><td>SaaS Platform</td><td><code>subscription_reminder_logs</code></td><td>Deduplication log tracking sent 30, 7, and 1-day expiry notices.</td></tr>
      <tr><td>Operations & Logs</td><td><code>settings</code></td><td>Key-value configuration store scoped by restaurant and branch.</td></tr>
      <tr><td>Operations & Logs</td><td><code>notifications</code></td><td>In-app notifications for low-stock, new orders, KOT alerts.</td></tr>
      <tr><td>Operations & Logs</td><td><code>audit_logs</code></td><td>Immutable system-wide audit trail with before/after JSON diffs.</td></tr>
      <tr><td>Operations & Logs</td><td><code>backup_logs</code></td><td>Execution history of automated and manual database backups.</td></tr>
      <tr><td>Integrations</td><td><code>platform_integrations</code></td><td>Zomato and Swiggy API credentials, status, and tokens.</td></tr>
      <tr><td>Integrations</td><td><code>external_orders</code></td><td>Inbound third-party delivery orders mapped to branch orders.</td></tr>
      <tr><td>Integrations</td><td><code>integration_logs</code></td><td>Webhook payloads and synchronization error logs.</td></tr>
      <tr><td>Integrations</td><td><code>settlements</code></td><td>Payment settlements and commission deductions from delivery apps.</td></tr>
    </tbody>
  </table>
</div>

<!-- SECTION 12: REST API ENDPOINTS DIRECTORY -->
<div class="sec pb">
  <h1 class="st">12. REST API Specification Directory</h1>
  <p class="lead">Complete directory of backend REST API endpoints across all application modules. All routes return structured JSON responses and enforce Zod validation.</p>

  <table>
    <thead><tr><th>Method</th><th>Endpoint URL</th><th>Auth & Role Guard</th><th>Functional Description</th></tr></thead>
    <tbody>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/auth/signup</code></td><td>Public (Rate-limited)</td><td>Register new tenant owner account and initial cafe profile.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/auth/login</code></td><td>Public (Rate-limited)</td><td>Authenticate credentials; returns JWT or 2FA challenge.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/auth/2fa/verify-login</code></td><td>Public</td><td>Verify 6-digit TOTP code to complete 2FA login challenge.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/auth/2fa/setup</code></td><td>RequireAuth</td><td>Generate new TOTP secret and QR barcode URL.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/auth/2fa/verify-enable</code></td><td>RequireAuth</td><td>Confirm authenticator token and enable 2FA on account.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/auth/2fa/disable</code></td><td>RequireAuth</td><td>Deactivate 2FA after validating user's account password.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/auth/refresh</code></td><td>Public (Cookie)</td><td>Rotate refresh token and issue fresh 15-minute access token.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/auth/logout</code></td><td>RequireAuth</td><td>Revoke active refresh token and clear auth cookies.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/org/restaurants</code></td><td>RequireAuth</td><td>List all restaurant brands owned by authenticated user.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/org/restaurants</code></td><td>RequireAuth</td><td>Create new restaurant organization profile.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/org/branches</code></td><td>RequireAuth</td><td>List branches belonging to the selected restaurant.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/org/branches</code></td><td>OWNER</td><td>Create a new physical branch location with code and address.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/org/branches/:id/members</code></td><td>RequireAuth</td><td>List all staff members assigned to a specific branch.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/org/branches/:id/members</code></td><td>OWNER, BM</td><td>Assign a user to branch with a specific built-in or custom role.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/org/roles</code></td><td>OWNER, SA</td><td>Retrieve custom role directory with mapped permissions.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/org/roles</code></td><td>OWNER, SA</td><td>Create a new custom role with toggled permission array.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/menu/:restaurantId</code></td><td>RequireAuth</td><td>Fetch full master menu (categories, items, variants, add-ons).</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/menu/:restaurantId/categories</code></td><td>OWNER</td><td>Create a new menu category with sort order and station.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/menu/:restaurantId/items</code></td><td>OWNER</td><td>Add a new menu item with price, tax, and description.</td></tr>
      <tr><td><span class="method m-put">PUT</span></td><td><code>/api/menu/:restaurantId/items/:id/options</code></td><td>OWNER</td><td>Update variant choices and add-on groups for an item.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/tables/branches/:id/areas</code></td><td>RequireAuth</td><td>List dining areas and real-time table statuses for a branch.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/tables/branches/:id/areas</code></td><td>OWNER, BM</td><td>Create a new dining area floor plan section.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/tables/branches/:id/tables</code></td><td>OWNER, BM</td><td>Add a physical table with seating capacity to an area.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/orders/open</code></td><td>RequireAuth</td><td>List all currently active and running table orders.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/orders</code></td><td>RequireAuth</td><td>Initialize a new order for a table or takeaway guest.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/orders/:id/items</code></td><td>RequireAuth</td><td>Append new round of food/drink items to an open order.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/orders/:id/send-kot</code></td><td>RequireAuth</td><td>Fire unsent items to kitchen; generates incremented KOTs.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/orders/:id/pay</code></td><td>CASHIER, OWNER</td><td>Record payment tenders, calculate change, and close order.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/kots</code></td><td>KITCHEN, BM</td><td>Retrieve live KOT tickets with optional station query filter.</td></tr>
      <tr><td><span class="method m-patch">PATCH</span></td><td><code>/api/kots/:id/status</code></td><td>KITCHEN, BM</td><td>Update KOT preparation status (New &rarr; Preparing &rarr; Ready).</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/billing/:orderId/invoice</code></td><td>RequireAuth</td><td>Generate structured invoice payload for print/thermal receipt.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/customers</code></td><td>RequireAuth</td><td>Search and list customers with lifetime spend analytics.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/reservations</code></td><td>RequireAuth</td><td>List upcoming table reservations with calendar status.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/reservations</code></td><td>RequireAuth</td><td>Book a table reservation with guest details and time.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/inventory</code></td><td>RequireAuth</td><td>Retrieve ingredient catalog and current branch stock levels.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/inventory/low-stock</code></td><td>RequireAuth</td><td>List ingredients that have breached their minimum safety stock.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/inventory/transfers</code></td><td>IM, BM</td><td>Initiate an inter-branch raw material stock transfer.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/suppliers</code></td><td>RequireAuth</td><td>List authorized vendors, contact info, and tax IDs.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/purchases</code></td><td>IM, BM</td><td>Create and record a supplier purchase order receipt.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/recipes</code></td><td>RequireAuth</td><td>View item recipes and ingredient consumption ratios.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/expenses</code></td><td>ACCOUNTANT, BM</td><td>List branch operating expenses with category breakdown.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/expenses</code></td><td>ACCOUNTANT, BM</td><td>Record a new branch expense with optional receipt path.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/staff</code></td><td>BM, OWNER</td><td>Retrieve employee roster, designations, and salaries.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/staff/attendance</code></td><td>RequireAuth</td><td>Retrieve daily staff check-in/check-out records.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/reports/sales</code></td><td>RequireAuth</td><td>Daily/monthly gross, net, discount, and tax analytics.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/reports/profit-loss</code></td><td>ACCOUNTANT, OWNER</td><td>Executive P&L statement (Revenue &minus; COGS &minus; Expenses).</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/reports/export</code></td><td>RequireAuth</td><td>Stream reporting data directly as a formatted CSV file.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/audit-logs</code></td><td>OWNER, SA</td><td>Query immutable system audit log ledger with filters.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/uploads/:category</code></td><td>RequireAuth</td><td>Upload files (logos, receipts) with MIME & size validation.</td></tr>
      <tr><td><span class="method m-get">GET</span></td><td><code>/api/super-admin/backups</code></td><td>SUPER_ADMIN</td><td>List historical database backup logs and file sizes.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/super-admin/backups/run</code></td><td>SUPER_ADMIN</td><td>Trigger an immediate full database SQL snapshot backup.</td></tr>
      <tr><td><span class="method m-post">POST</span></td><td><code>/api/super-admin/jobs/run-expiry-check</code></td><td>SUPER_ADMIN</td><td>Manually trigger subscription expiry scan and reminder emails.</td></tr>
    </tbody>
  </table>
</div>

<!-- SECTION 13: LOCAL ENVIRONMENT & DEPLOYMENT -->
<div class="sec pb">
  <h1 class="st">13. Local Setup, Production Deployment & Troubleshooting</h1>

  <h2 class="sst">13.1 Step-by-Step Local Setup Guide</h2>
  <div class="card avoid">
    <h4>1. Repository Setup & Dependencies</h4>
    <pre>
# Clone repository
git clone &lt;repo-url&gt; emily-cafe && cd emily-cafe

# Install Backend dependencies
npm --prefix backend install

# Install Frontend dependencies
npm --prefix frontend install
    </pre>

    <h4>2. Environment Configuration (<code>backend/.env</code>)</h4>
    <pre>
PORT=4000
NODE_ENV=development
DB_HOST=your-mysql-host.aivencloud.com
DB_PORT=18338
DB_USER=avnadmin
DB_PASSWORD=your-secure-password
DB_NAME=emily_cafe_db
JWT_ACCESS_SECRET=your-256-bit-access-secret
JWT_REFRESH_SECRET=your-256-bit-refresh-secret
CLIENT_URL=http://localhost:3000
SUPER_ADMIN_EMAIL=admin@emilycafe.com
SUPER_ADMIN_PASSWORD=SuperAdmin@123
SMTP_HOST=smtp.mailtrap.io (optional)
SMTP_USER=your-user
SMTP_PASS=your-pass
    </pre>

    <h4>3. Seed Database & Start Applications</h4>
    <pre>
# Seed initial Super Admin account
npm --prefix backend run seed:superadmin

# Apply database migrations
npm --prefix backend run migrate:013

# Start Backend Dev Server (Port 4000)
npm --prefix backend run dev

# Start Frontend Dev Server (Port 3000)
npm --prefix frontend run dev
    </pre>
  </div>

  <h2 class="sst">13.2 Production Verification & Health Probes</h2>
  <ul class="fl">
    <li><strong>Backend Health Check:</strong> <code>GET http://localhost:4000/health</code> returns <code>{"ok": true}</code>.</li>
    <li><strong>Frontend Entry:</strong> Access <code>http://localhost:3000</code> in any web browser. Default credentials: <code>admin@emilycafe.com</code> / <code>SuperAdmin@123</code>.</li>
    <li><strong>Database Backup Tooling:</strong> Restore any SQL backup snapshot from <code>backend/backups/</code> via CLI: <code>npx tsx src/scripts/restoreBackup.ts &lt;filename&gt;</code>.</li>
  </ul>
</div>

</body>
</html>
`;

fs.writeFileSync(HTML_PATH, html, 'utf8');
console.log('HTML written to:', HTML_PATH);

(async function() {
  console.log('Rendering Text-Only PDF...');
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'networkidle' });
  await page.waitForTimeout(3000);
  await page.pdf({
    path: PDF_PATH,
    format: 'A4',
    printBackground: true,
    margin: { top: '16mm', bottom: '16mm', left: '15mm', right: '15mm' },
  });
  await browser.close();

  const stats = fs.statSync(PDF_PATH);
  console.log('='.repeat(55));
  console.log('PDF Generated: ' + PDF_PATH);
  console.log('PDF File Size: ' + (stats.size / 1024).toFixed(1) + ' KB');
  console.log('='.repeat(55));
})();

