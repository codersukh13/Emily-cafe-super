# Emily Cafe — Multi-Branch Restaurant Management SaaS

Emily Cafe is an enterprise-grade, multi-tenant restaurant and cafe chain management platform designed to streamline operations across Point of Sale (POS), Kitchen Display Systems (KDS), table management, inventory, recipes, staff attendance, expenses, and executive reporting.

---

## 🚀 Key Features

- **Multi-Tenant SaaS Architecture:** Platform &rarr; Restaurant Brands &rarr; Physical Branches with strict server-side tenant isolation.
- **Dual-Token Authentication & RFC 6238 TOTP 2FA:** Argon2id password hashing, JWT access tokens with rotating HttpOnly refresh cookies, AES-256-GCM encrypted TOTP secrets, and 30-minute idle-session auto-logout.
- **Dynamic Role-Based Access Control (RBAC):** 9 pre-configured system roles (`SUPER_ADMIN`, `OWNER`, `BRANCH_MANAGER`, `CASHIER`, `WAITER`, `KITCHEN_STAFF`, `INVENTORY_MANAGER`, `ACCOUNTANT`) plus Owner-defined Custom Roles with a 72-permission matrix.
- **POS & Running Table Orders:** Interactive floor plans, color-coded table states (Available, Occupied, Reserved, Cleaning), running table order management, split payment handling, and QR code generation.
- **Multi-KOT & Kitchen Station Routing:** Incremental KOT generation tracking new items via `kot_sent`, automatic routing to specialized kitchen stations (Grill, Pizza, Bar, Dessert), and live 3-stage KDS (New &rarr; Preparing &rarr; Ready).
- **Hierarchical Menu Engine:** Categories, items, variants (sizes, roasts), add-on groups (min/max selection rules), add-ons, and branch-specific price/availability overrides.
- **Supply Chain & Recipe COGS:** Raw material catalog, branch stock balances, automated ingredient deduction on sales via recipes, inter-branch stock transfers, and purchase order tracking.
- **Staff, Attendance & Expenses:** Employee HR roster, daily punch-in/out logs, leave requests and approvals, categorized overhead expenses, and receipt attachments.
- **Reporting & Streaming CSV Export:** Real-time P&L (Gross Margin &minus; Expenses = Net Profit), daily/monthly sales, category breakdowns, tender analysis, customer lifetime value, and CSV streaming downloads.
- **Automated Background Jobs:** Daily cron jobs for subscription renewal reminders (30/7/1-day alerts), auto-expiry past grace periods, and daily database backup snapshots with 14-day rolling retention.
- **Immutable Audit Trail:** Append-only audit log ledger recording actor, action, IP address, and before/after JSON diffs.

---

## 🛠 Tech Stack

- **Frontend:** Next.js 16 (App Router), React 19, Tailwind CSS v4, Plus Jakarta Sans & JetBrains Mono typography, Recharts, qrcode.react.
- **Backend:** Node.js, Express 4, TypeScript 5.9, Zod validation, Argon2, JWT, otplib, node-cron, Nodemailer, Multer.
- **Database:** MySQL 8.0 (InnoDB, ACID transactions, strict foreign keys, 13 idempotent migrations).
- **Documentation:** Full 23-page functional specification PDF (`docs/Emily_Cafe_Complete_Functionality_Guide.pdf`).

---

## 🏁 Quick Start

### 1. Prerequisites
- Node.js 20+
- MySQL 8.0+

### 2. Backend Setup
```bash
cd backend
cp .env.example .env # Configure DB credentials & JWT secrets
npm install
npm run seed:superadmin # Seed default Super Admin account
npm run migrate:013     # Apply database migrations
npm run dev             # Starts backend on http://localhost:4000
```

### 3. Frontend Setup
```bash
cd frontend
npm install
npm run dev # Starts frontend on http://localhost:3000
```

<!-- Default Super Admin Login:
- **Email:** `admin@emilycafe.com`
- **Password:** `SuperAdmin@123` -->

