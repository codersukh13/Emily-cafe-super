# Emily Cafe — Restaurant OS
## Client User Manual & Operations Guide

**Live Portal:** `https://cafe.seo-magics.com`  
**Supported Devices:** Desktop, Laptop, Tablet (POS/KDS), Mobile (Waiter Captain Mode & PWA)

---

## 1. Platform Overview

**Emily Cafe Restaurant OS** is a multi-branch cloud restaurant management platform covering:
- **Owner & Manager Dashboard** (live sales, date/branch/order-type filters, top items, low-stock alerts)
- **POS Billing & Cashier Shifts** (Dine-In, Takeaway, Delivery, split/UPI payments, blind cash close, GST invoices)
- **Captain Mode (Waiters)** (mobile-first table ordering, variants/addons, special kitchen notes, instant KOT firing)
- **Kitchen Display System (KDS)** (real-time order tickets, Preparing/Ready status updates)
- **Floor & Table Management + QR Menu** (live table occupancy, reservations, customer QR self-ordering)
- **Menu, Combos & Platform Pricing** (time-based menus, Zomato/Swiggy price overrides)
- **Inventory, Recipes (BOM) & Purchases** (automatic ingredient deduction, stock transfers, suppliers, POs)
- **Staff, Attendance & Role-Based Access** (custom permissions, Manager PIN for sensitive actions)
- **Reports, Audit Logs & PWA** (Z-Reports, GST/sales exports, installable app on tablets & phones)

---

## 2. Getting Started & Account Security

### 2.1 New Restaurant Onboarding (`/register-restaurant`)
1. Open `https://cafe.seo-magics.com/register-restaurant`.
2. Enter your **Restaurant Name**, **Primary Branch Details**, **Owner Name**, **Email**, and **Password**.
3. Submit the form — a **6-digit verification OTP** is sent to your email (valid for **10 minutes**).
4. Enter the 6-digit OTP and click **Verify & Continue**.
5. **Account Activation:** Newly registered restaurants start in **Pending Approval** status. While pending, the navigation sidebar is visible in locked mode and operational pages remain protected. Once the Platform Super Admin activates your restaurant, you receive an activation email and full access unlocks immediately (click **Check Activation Status** or refresh).

### 2.2 Signing In (`/login`)
1. Enter your registered **Email** and **Password**.
2. If **TOTP 2FA** is enabled on your account, enter your 6-digit authenticator code.
3. Enter the **6-digit Email OTP** sent to your inbox (you can click **Resend OTP** after 30 seconds).
4. Upon verification, you are automatically routed to your role's workspace.

### 2.3 Installing as an App (PWA on Tablet / Mobile)
- **Android / Chrome:** Open `https://cafe.seo-magics.com` → Tap browser menu (`⋮`) → **Install App** / **Add to Home Screen**.
- **iPad / iPhone (Safari):** Tap **Share** → **Add to Home Screen**.
- Waiters, Cashiers, and Kitchen screens can run in full-screen standalone mode.

---

## 3. Role-Based Workspaces

| Role | Default Landing Screen | What They Can Access |
|---|---|---|
| **Owner / Branch Manager** | `/dashboard` | Full analytics dashboard, branch switcher, menu, POS, KDS, inventory, staff, shifts, integrations, reports, settings |
| **Waiter / Captain** | `/dashboard/captain` | Dedicated **Captain Mode** only (zero-sidebar interface for fast mobile table ordering & KOT firing) |
| **Cashier** | `/dashboard/pos` | POS Terminal, Cash Shifts, Floor & Tables, Reservations, Customers, Order Invoices |
| **Kitchen Staff** | `/dashboard/kitchen` | Dedicated **Kitchen Display System (KDS)** only (live tickets & status updates) |
| **Inventory Manager** | `/dashboard/inventory` | Inventory, Recipes & BOM, Purchase Orders, Suppliers, Stock Transfers |
| **Accountant** | `/dashboard/reports` | Cash Shifts, Expenses, Financial & GST Reports |

---

## 4. Daily Operations Guide

### 4.1 Owner & Manager Dashboard (`/dashboard`)
- **Date Presets:** Switch between **Today**, **Yesterday**, **Last 7 days**, **This month**, **All time**, or **Custom** date range.
- **Filter Popover:** Filter KPIs, charts, and recent orders by **Branch**, **Order Type** (`Dine-In`, `Takeaway`, `Delivery`), or custom dates.
- **Multi-Branch Switcher:** Use the top-left branch selector in the header to switch active branches.

### 4.2 Menu & Combos (`/menu`)
- Create **Categories**, **Menu Items** (Veg/Non-Veg/Egg, GST %, preparation time), **Variants** (e.g., Half/Full, Regular/Large), and **Add-ons**.
- Configure **Combos** and **Time-Based Menus** (e.g., Breakfast/Happy Hour availability).
- Toggle item availability (`In Stock` / `Out of Stock`) in real time.

### 4.3 Waiter Captain Mode (`/dashboard/captain`)
1. Select the **Dining Area** and tap any **Table**.
2. Tap menu items to add them; choose variants, add-ons, or enter **Special Instructions** (e.g., "Less spicy").
3. Tap **Fire KOT** to send the order directly to the Kitchen Display System.
4. Watch for **Ready** alerts when dishes are ready to serve.

### 4.4 Kitchen Display System (`/dashboard/kitchen`)
- New KOTs appear automatically in real time.
- Tap **Start Preparing** when cooking begins and **Mark Ready** when the order is ready for pickup/serving.

### 4.5 POS Terminal, Manager PIN & Cash Shifts (`/dashboard/pos`, `/dashboard/shifts`)
1. **Open Shift:** Before taking payments, the Cashier opens a shift in **Cash Shifts** by entering the **Opening Cash Float**.
2. **Create / Settle Bill:** Select an active table order (or start a Takeaway/Delivery order), review items, and choose payment method (**Cash**, **Card**, **UPI**, or **Split Payment**).
3. **Manager PIN Protection:** Applying discounts above the branch cap, voiding a KOT item, or issuing a refund prompts for a **Manager PIN** (configured by Owner/Manager in Settings/Staff).
4. **Print Invoice:** Open any completed order invoice to print a GST-compliant thermal or A4 receipt.
5. **Blind Shift Close:** At shift end, the Cashier enters the physical counted cash without seeing the expected system total; the Owner/Manager reviews cash variance in **Z-Reports**.

### 4.6 Floor, Tables, Reservations & QR Ordering (`/dashboard/tables`, `/dashboard/reservations`)
- Manage dining areas and table capacities; track live table states (`Available`, `Occupied`, `Cleaning`).
- Generate **Table QR Codes** so guests can scan and browse/order directly from your digital menu.

### 4.7 Inventory, Recipes (BOM) & Purchases (`/dashboard/inventory`, `/dashboard/recipes`, `/dashboard/purchases`)
- Define raw ingredients with unit tracking and low-stock alert thresholds.
- Link ingredients to menu items via **Recipes & BOM** for automatic stock deduction on every order.
- Manage **Suppliers**, create **Purchase Orders**, and record **Stock Transfers** between branches.

### 4.8 Zomato & Swiggy Integrations (`/dashboard/integrations`)
- Connect branch aggregator credentials securely.
- Use the **Platform Pricing** tab to set platform-specific prices (e.g., POS ₹250 vs Zomato/Swiggy ₹270) and toggle item availability per platform.
- Monitor sync logs and use **1-Click Retry** on any failed webhook/sync entry.

### 4.9 Staff, Attendance & Team Access (`/dashboard/staff`, `/dashboard/attendance`, `/dashboard/team`)
- Add staff with branch assignment and role (`BRANCH_MANAGER`, `CASHIER`, `WAITER`, `KITCHEN_STAFF`, etc.).
- Create **Custom Roles** with granular permissions in **Team Access**.
- Track daily check-in/check-out in **Attendance**.

---

## 5. Security & Support Best Practices
- **Never share OTPs or Manager PINs** with unauthorized staff.
- Enable **TOTP 2FA** in **Settings** for Owner/Manager accounts.
- Close cash shifts at the end of every shift to maintain accurate Z-Reports.
- For account activation, plan upgrades, or technical support, contact your Platform Administrator (`codersukh@gmail.com`).
