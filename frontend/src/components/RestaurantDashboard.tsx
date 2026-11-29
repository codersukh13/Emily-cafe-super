'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '../auth/AuthContext';
import { api, getErrorMessage } from '../api/client';
import { NotificationBell } from './NotificationBell';
import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Box,
  Building2,
  Calendar,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  FileText,
  Filter,
  Globe,
  Layers,
  LayoutDashboard,
  LogOut,
  Package,
  QrCode,
  Receipt,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  TableProperties,
  TrendingUp,
  Truck,
  UserCheck,
  Users,
  Utensils,
  UtensilsCrossed,
  X,
} from 'lucide-react';

interface NavItem {
  label: string;
  icon: any;
  href: string;
  badge?: string;
}

const navItems: NavItem[] = [
  { label: 'Dashboard', icon: LayoutDashboard, href: '/dashboard' },
  { label: 'POS', icon: ShoppingBag, href: '/dashboard/pos' },
  { label: 'Kitchen', icon: UtensilsCrossed, href: '/dashboard/kitchen' },
  { label: 'Reservations', icon: CalendarDays, href: '/dashboard/reservations' },
  { label: 'Customers', icon: Users, href: '/dashboard/customers' },
  { label: 'Inventory', icon: Box, href: '/dashboard/inventory' },
  { label: 'Recipes & BOM', icon: Layers, href: '/dashboard/recipes' },
  { label: 'Stock Transfers', icon: ArrowLeftRight, href: '/dashboard/inventory/transfers' },
  { label: 'Suppliers', icon: Truck, href: '/dashboard/suppliers' },
  { label: 'Purchases (PO)', icon: FileText, href: '/dashboard/purchases' },
  { label: 'Expenses', icon: Receipt, href: '/dashboard/expenses' },
  { label: 'Staff Directory', icon: Users, href: '/dashboard/staff' },
  { label: 'Attendance', icon: UserCheck, href: '/dashboard/attendance' },
  { label: 'Team access', icon: Users, href: '/dashboard/team' },
  { label: 'Menu Management', icon: UtensilsCrossed, href: '/menu' },
  { label: 'Reports & Analytics', icon: BarChart3, href: '/dashboard/reports' },
  { label: 'Sales Reports', icon: TrendingUp, href: '/dashboard/reports?tab=sales' },
  { label: 'Integrations', icon: Globe, href: '/dashboard/integrations' },
  { label: 'Audit Logs', icon: ShieldCheck, href: '/dashboard/audit-logs' },
  { label: 'Settings', icon: Settings, href: '/dashboard/settings' },
];

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type DatePreset = 'today' | 'yesterday' | 'last7' | 'month' | 'all' | 'custom';
type OrderTypeFilter = 'ALL' | 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';
type OrderStatusFilter = 'ALL' | 'PENDING' | 'PREPARING' | 'READY' | 'COMPLETED' | 'CANCELLED';

interface AccessibleBranch {
  id: string;
  name: string;
  code: string;
}

const DATE_PRESETS: Array<{ id: DatePreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'last7', label: 'Last 7 days' },
  { id: 'month', label: 'This month' },
  { id: 'all', label: 'All time' },
];

function toLocalIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getPresetRange(preset: DatePreset): { from?: string; to?: string } {
  const now = new Date();
  if (preset === 'today') {
    const d = toLocalIsoDate(now);
    return { from: d, to: d };
  }
  if (preset === 'yesterday') {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    const d = toLocalIsoDate(y);
    return { from: d, to: d };
  }
  if (preset === 'last7') {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    return { from: toLocalIsoDate(start), to: toLocalIsoDate(now) };
  }
  if (preset === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: toLocalIsoDate(start), to: toLocalIsoDate(now) };
  }
  return {};
}

function formatInr(amount: number): string {
  return `₹${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function Sidebar({
  open,
  onClose,
  pathname,
  tablesOpen,
  onToggleTables,
}: {
  open: boolean;
  onClose: () => void;
  pathname: string | null;
  tablesOpen: boolean;
  onToggleTables: () => void;
}) {
  return (
    <>
      {open && (
        <button
          aria-label="Close navigation"
          onClick={onClose}
          className="fixed inset-0 z-30 bg-black/20 lg:hidden"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[250px] flex-col border-r border-[#EEE8DF] bg-[#FFFDFA] px-5 py-7 transition-transform lg:static lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="mb-10 flex items-center justify-between px-2">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-xl bg-[#C26D3A] text-white">
              <Utensils size={18} />
            </div>
            <span className="text-lg font-semibold tracking-tight text-[#1F1A17]">
              Emily Cafe
            </span>
          </div>
          <button onClick={onClose} className="text-[#78716C] lg:hidden" aria-label="Close menu">
            <X size={18} />
          </button>
        </div>

        <nav className="min-h-0 flex-1 overflow-y-auto pr-1">
          <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-[#A8A29E]">
            Menu
          </p>
          <div className="flex flex-col gap-1">
            {navItems.map(({ label, icon: Icon, badge, href }) => (
              <Link
                key={label}
                href={href}
                className={`flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${
                  pathname === href
                    ? 'bg-[#C26D3A]/10 text-[#C26D3A]'
                    : 'text-[#57534E] hover:bg-[#F5EFE6]'
                }`}
              >
                <Icon size={17} strokeWidth={1.8} />
                <span>{label}</span>
                {badge && (
                  <span className="ml-auto rounded-full bg-[#C26D3A] px-2 py-0.5 text-xs font-semibold text-white">
                    {badge}
                  </span>
                )}
              </Link>
            ))}
            <button
              type="button"
              aria-expanded={tablesOpen}
              aria-controls="tables-navigation"
              onClick={onToggleTables}
              className={`flex h-10 items-center gap-3 rounded-xl px-3 text-left text-sm font-medium transition-colors ${
                pathname?.startsWith('/dashboard/tables')
                  ? 'bg-[#C26D3A]/10 text-[#C26D3A]'
                  : 'text-[#57534E] hover:bg-[#F5EFE6]'
              }`}
            >
              <TableProperties size={17} strokeWidth={1.8} />
              <span>Tables</span>
              <ChevronDown
                size={15}
                className={`ml-auto transition-transform ${tablesOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {tablesOpen && (
              <div id="tables-navigation" className="ml-5 flex flex-col gap-1 border-l border-[#EEE8DF] pl-3">
                {[
                  { label: 'Areas', href: '/dashboard/tables/areas', icon: Layers },
                  { label: 'Tables', href: '/dashboard/tables', icon: TableProperties },
                  { label: 'QR Codes', href: '/dashboard/tables/qr-code', icon: QrCode },
                ].map(({ label, href, icon: Icon }) => {
                  const active = pathname === href;
                  return (
                    <Link
                      key={href}
                      href={href}
                      aria-current={active ? 'page' : undefined}
                      onClick={onClose}
                      className={`flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#C26D3A]/10 text-[#C26D3A]'
                          : 'text-[#57534E] hover:bg-[#F5EFE6]'
                      }`}
                    >
                      <Icon size={15} strokeWidth={1.8} />
                      <span>{label}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </nav>

        <div className="mt-4 rounded-2xl border border-[#EEE8DF] bg-[#FAF7F2] p-4">
          <div className="mb-2.5 flex size-8 items-center justify-center rounded-lg bg-white text-[#C26D3A]">
            <CircleHelp size={17} />
          </div>
          <p className="text-sm font-semibold text-[#1F1A17]">Reports Portal</p>
          <p className="mt-1 text-xs leading-relaxed text-[#78716C]">
            Export GST, P&amp;L and branch comparisons to Excel.
          </p>
          <Link
            href="/dashboard/reports"
            className="mt-3 block w-full rounded-lg bg-[#C26D3A] py-2 text-center text-xs font-semibold text-white transition hover:bg-[#A45527]"
          >
            Open Reports
          </Link>
        </div>
      </aside>
    </>
  );
}

function StatCard({
  title,
  value,
  icon: Icon,
  tone,
  subtitle,
}: {
  title: string;
  value: string;
  icon: typeof Box;
  tone: string;
  subtitle: string;
}) {
  return (
    <div className="rounded-2xl border border-[#EEE8DF] bg-white p-5 transition-shadow hover:shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-[#78716C]">{title}</p>
        <div className={`flex size-9 items-center justify-center rounded-xl ${tone}`}>
          <Icon size={18} />
        </div>
      </div>
      <p className="mt-4 text-2xl font-semibold tracking-tight text-[#1F1A17] tabular-nums">
        {value}
      </p>
      <p className="mt-2 text-xs text-[#78716C]">{subtitle}</p>
    </div>
  );
}

function RevenueChart({
  monthlyTotals,
  loading,
  error,
}: {
  monthlyTotals: number[];
  loading: boolean;
  error: string;
}) {
  const highestTotal = Math.max(...monthlyTotals, 0);

  return (
    <section className="rounded-2xl border border-[#EEE8DF] bg-white p-5 lg:col-span-2">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-[#1F1A17]">Monthly revenue</h2>
          <p className="mt-0.5 text-xs text-[#78716C]">Year-to-date order totals by month</p>
        </div>
        <Link
          href="/dashboard/reports?tab=sales"
          className="text-xs font-medium text-[#C26D3A] hover:underline"
        >
          Full analytics &rarr;
        </Link>
      </div>
      <div className="mt-6 flex h-[180px] items-end gap-2.5 sm:gap-4">
        {loading ? (
          <p className="mb-10 w-full text-center text-xs text-[#78716C]">Loading monthly totals...</p>
        ) : error ? (
          <p role="alert" className="mb-10 w-full text-center text-xs text-red-600">
            Monthly totals could not be loaded.
          </p>
        ) : (
          months.map((month, index) => {
            const total = monthlyTotals[index] ?? 0;
            const height = highestTotal > 0 ? Math.max((total / highestTotal) * 100, total > 0 ? 6 : 0) : 0;
            const isPeak = total === highestTotal && highestTotal > 0;

            return (
              <div
                key={month}
                className="group flex h-full flex-1 flex-col items-center justify-end gap-2"
                title={`${month}: ${formatInr(total)}`}
              >
                <div
                  className={`w-full max-w-[22px] rounded-t-md transition-colors ${
                    isPeak ? 'bg-[#C26D3A]' : 'bg-[#E7D8C9] group-hover:bg-[#C26D3A]/70'
                  }`}
                  style={{ height: `${height}%` }}
                />
                <span className="text-xs font-medium text-[#78716C]">{month}</span>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}

function TopSellingWidget({ products, loading }: { products: any[]; loading: boolean }) {
  return (
    <section className="rounded-2xl border border-[#EEE8DF] bg-white p-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-[#1F1A17]">Top-selling items</h2>
          <p className="mt-0.5 text-xs text-[#78716C]">Highest sales volume in period</p>
        </div>
        <Link
          href="/dashboard/reports?tab=products"
          className="text-xs font-medium text-[#C26D3A] hover:underline"
        >
          View all &rarr;
        </Link>
      </div>

      <div className="mt-4 flex flex-col gap-2.5">
        {loading ? (
          <p className="py-8 text-center text-xs text-[#78716C]">Loading items...</p>
        ) : products.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#78716C]">No sales recorded in this period.</p>
        ) : (
          products.slice(0, 4).map((p: any) => (
            <div
              key={p.menuItemId}
              className="flex items-center justify-between gap-3 rounded-xl bg-[#FAF7F2] px-3 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[#1F1A17]">{p.itemName}</p>
                <p className="text-xs text-[#78716C]">
                  {p.categoryName} &middot; {p.quantitySold} sold
                </p>
              </div>
              <span className="text-sm font-semibold text-[#1F1A17] tabular-nums">
                {formatInr(Number(p.grossRevenue))}
              </span>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

function LowStockBanner({ alerts }: { alerts: any[] }) {
  if (!alerts || alerts.length === 0) return null;
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50/70 p-4">
      <div className="flex items-center gap-3">
        <div className="flex size-9 items-center justify-center rounded-xl bg-red-600 text-white">
          <Box size={18} />
        </div>
        <div>
          <p className="text-sm font-semibold text-red-950">
            {alerts.length} item{alerts.length > 1 ? 's' : ''} critically low in stock
          </p>
          <p className="text-xs text-red-700">
            {alerts.slice(0, 3).map((a) => `${a.itemName} (${a.onHandQty} ${a.unit})`).join(', ')}
            {alerts.length > 3 ? ` and ${alerts.length - 3} more` : ''}
          </p>
        </div>
      </div>
      <Link
        href="/dashboard/reports?tab=inventory"
        className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-red-700"
      >
        Reorder in Inventory &rarr;
      </Link>
    </div>
  );
}

function ReportsHubWidget() {
  const links = [
    { label: 'Sales & Revenue', href: '/dashboard/reports?tab=sales', icon: TrendingUp },
    { label: 'Profit & Loss', href: '/dashboard/reports?tab=profit-loss', icon: Receipt },
    { label: 'Inventory Stock', href: '/dashboard/reports?tab=inventory', icon: Package },
    { label: 'Branch Comparison', href: '/dashboard/reports?tab=branches', icon: Building2 },
  ];

  return (
    <section id="reports" className="rounded-2xl border border-[#EEE8DF] bg-white p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-[#1F1A17]">Quick reports</h2>
        <Link href="/dashboard/reports" className="text-xs font-medium text-[#C26D3A] hover:underline">
          All reports &rarr;
        </Link>
      </div>
      <p className="mt-0.5 text-xs text-[#78716C]">Financial, inventory &amp; branch audits</p>

      <div className="mt-4 grid grid-cols-2 gap-2.5">
        {links.map(({ label, href, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="flex items-center gap-2 rounded-xl border border-[#EEE8DF] bg-[#FAF7F2] px-3 py-2.5 text-xs font-medium text-[#1F1A17] transition hover:border-[#C26D3A]/40 hover:bg-[#C26D3A]/5 hover:text-[#C26D3A]"
          >
            <Icon size={15} className="shrink-0 text-[#C26D3A]" />
            <span className="truncate">{label}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function CustomerInsightsWidget({ data, loading }: { data: any; loading: boolean }) {
  return (
    <section id="customers" className="rounded-2xl border border-[#EEE8DF] bg-white p-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-[#1F1A17]">Diner retention</h2>
          <p className="mt-0.5 text-xs text-[#78716C]">Loyalty &amp; repeat orders</p>
        </div>
        <Link href="/dashboard/reports?tab=customers" className="text-xs font-medium text-[#C26D3A] hover:underline">
          View &rarr;
        </Link>
      </div>

      <div className="mt-4 space-y-3">
        {loading ? (
          <p className="py-6 text-center text-xs text-[#78716C]">Loading diners...</p>
        ) : !data ? (
          <p className="py-6 text-center text-xs text-[#78716C]">No diner records in this period.</p>
        ) : (
          <>
            <div className="flex items-center justify-between rounded-xl bg-[#FAF7F2] p-3">
              <div>
                <p className="text-sm font-medium text-[#1F1A17]">Repeat diners</p>
                <p className="text-xs text-[#78716C]">
                  {data.repeatCustomers} of {data.totalCustomers} total diners
                </p>
              </div>
              <span className="text-lg font-semibold text-[#10B981] tabular-nums">
                {data.repeatRate}%
              </span>
            </div>
            {data.topCustomers?.[0] && (
              <div className="rounded-xl border border-[#EEE8DF] p-3">
                <p className="text-xs font-medium text-[#78716C]">Top VIP diner</p>
                <p className="mt-0.5 text-sm font-semibold text-[#1F1A17]">
                  {data.topCustomers[0].name}
                </p>
                <p className="mt-0.5 text-xs font-medium text-[#C26D3A] tabular-nums">
                  Lifetime spend: {formatInr(data.topCustomers[0].totalSpend ?? 0)}
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function Station({
  stats,
  loading,
  error,
  periodLabel,
}: {
  stats: DashboardStats | null;
  loading: boolean;
  error: string;
  periodLabel: string;
}) {
  return (
    <section className="rounded-2xl border border-[#EEE8DF] bg-white p-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-[#1F1A17]">Order status</h2>
          <p className="mt-0.5 text-xs text-[#78716C]">{periodLabel} breakdown</p>
        </div>
        <SlidersHorizontal size={16} className="text-[#78716C]" />
      </div>
      <div className="mt-5 grid grid-cols-3 gap-2.5">
        <div className="rounded-xl bg-[#C26D3A] p-3 text-white">
          <strong className="text-xl font-semibold tabular-nums">
            {loading ? '…' : error ? '—' : stats!.todayOrderCount.toLocaleString()}
          </strong>
          <p className="mt-1 text-xs opacity-90">Total</p>
        </div>
        <div className="rounded-xl bg-emerald-50 p-3 text-emerald-800">
          <strong className="text-xl font-semibold tabular-nums">
            {loading ? '…' : error ? '—' : stats!.todayCompletedOrderCount.toLocaleString()}
          </strong>
          <p className="mt-1 text-xs text-emerald-700">Completed</p>
        </div>
        <div className="rounded-xl bg-[#FAF7F2] p-3 text-[#57534E]">
          <strong className="text-xl font-semibold tabular-nums">
            {loading ? '…' : error ? '—' : stats!.todayPendingOrderCount.toLocaleString()}
          </strong>
          <p className="mt-1 text-xs text-[#78716C]">Pending</p>
        </div>
      </div>
      <div className="mt-5 rounded-xl bg-[#FAF7F2] p-3 text-xs text-[#78716C]">
        Includes Dine-In, Takeaway, and Delivery orders matching active filters.
      </div>
    </section>
  );
}

type RecentOrder = {
  id: string;
  orderNumber: string;
  tableNumber: string | null;
  title: string;
  status: string;
  grandTotal: number;
  createdAt: string;
};

const orderPageSize = 25;

type DashboardStats = {
  activeDishCount: number;
  totalOrderCount: number;
  recordedOrderTotal: number;
  todayOrderCount: number;
  todayCompletedOrderCount: number;
  todayPendingOrderCount: number;
  monthlyRecordedOrderTotals: Array<{ month: number; total: number }>;
  profit: null;
};

function formatOrderStatus(status: string) {
  return status.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function RecentOrders({
  orders,
  loading,
  error,
  updatingOrderId,
  onStatusChange,
  statusFilter,
  onStatusFilterChange,
  total,
  page,
  onPageChange,
}: {
  orders: RecentOrder[];
  loading: boolean;
  error: string;
  updatingOrderId: string | null;
  onStatusChange: (orderId: string, status: 'PREPARING' | 'READY' | 'COMPLETED' | 'CANCELLED') => void;
  statusFilter: OrderStatusFilter;
  onStatusFilterChange: (status: OrderStatusFilter) => void;
  total: number;
  page: number;
  onPageChange: (page: number) => void;
}) {
  return (
    <section id="orders" className="rounded-2xl border border-[#EEE8DF] bg-white p-5 lg:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#1F1A17]">Recent orders</h2>
          <p className="mt-0.5 text-xs text-[#78716C]">{total} matching orders</p>
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-[#78716C]">
          Status
          <select
            aria-label="Filter orders by status"
            value={statusFilter}
            onChange={(event) => onStatusFilterChange(event.target.value as OrderStatusFilter)}
            className="rounded-xl border border-[#EEE8DF] bg-white px-3 py-1.5 text-xs font-medium text-[#1F1A17] outline-none focus:border-[#C26D3A]"
          >
            <option value="ALL">All statuses</option>
            <option value="PENDING">Pending</option>
            <option value="PREPARING">Preparing</option>
            <option value="READY">Ready</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </label>
      </div>
      <div className="mt-4 flex flex-col gap-2.5">
        {loading ? (
          <p className="py-6 text-center text-xs text-[#78716C]">Loading orders...</p>
        ) : error ? (
          <p role="alert" className="py-6 text-center text-xs text-red-600">{error}</p>
        ) : orders.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#78716C]">
            No orders match the selected date and filters.
          </p>
        ) : (
          orders.map((order) => {
            const status = order.status.toUpperCase();
            const statusTone =
              status === 'COMPLETED'
                ? 'bg-emerald-50 text-emerald-700'
                : status === 'PENDING'
                  ? 'bg-amber-50 text-amber-700'
                  : status === 'READY'
                    ? 'bg-sky-50 text-sky-700'
                    : 'bg-[#F5EFE6] text-[#78716C]';
            const nextAction =
              status === 'PENDING'
                ? { status: 'PREPARING' as const, label: 'Start prep' }
                : status === 'PREPARING'
                  ? { status: 'READY' as const, label: 'Mark ready' }
                  : status === 'READY'
                    ? { status: 'COMPLETED' as const, label: 'Complete' }
                    : null;

            return (
              <div key={order.id} className="flex items-center gap-3 rounded-xl bg-[#FAF7F2] p-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#C26D3A]/10 text-[#C26D3A]">
                  <Utensils size={17} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-[#1F1A17]">{order.title}</p>
                  <p className="mt-0.5 text-xs text-[#78716C]">
                    #{order.orderNumber}
                    {order.tableNumber ? ` · Table ${order.tableNumber}` : ''}
                    {' · '}
                    {new Date(order.createdAt).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-[#1F1A17] tabular-nums">
                    {formatInr(order.grandTotal)}
                  </p>
                  <span className={`mt-1 inline-block rounded-md px-2 py-0.5 text-xs font-medium ${statusTone}`}>
                    {formatOrderStatus(order.status)}
                  </span>
                  {nextAction && (
                    <div className="mt-2 flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => onStatusChange(order.id, nextAction.status)}
                        disabled={updatingOrderId === order.id}
                        className="rounded-lg bg-[#C26D3A]/10 px-2.5 py-1 text-xs font-semibold text-[#C26D3A] hover:bg-[#C26D3A]/20 disabled:opacity-50"
                      >
                        {updatingOrderId === order.id ? 'Saving…' : nextAction.label}
                      </button>
                      <button
                        type="button"
                        onClick={() => onStatusChange(order.id, 'CANCELLED')}
                        disabled={updatingOrderId === order.id}
                        className="rounded-lg px-2 py-1 text-xs font-medium text-[#78716C] hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
      {!loading && !error && total > orderPageSize && (
        <div className="mt-4 flex items-center justify-between border-t border-[#EEE8DF] pt-3">
          <p className="text-xs text-[#78716C]">
            {page * orderPageSize + 1}–{Math.min((page + 1) * orderPageSize, total)} of {total}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              aria-label="Previous orders"
              disabled={page === 0}
              onClick={() => onPageChange(page - 1)}
              className="rounded-lg border border-[#EEE8DF] p-2 text-[#57534E] disabled:opacity-40"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              aria-label="Next orders"
              disabled={(page + 1) * orderPageSize >= total}
              onClick={() => onPageChange(page + 1)}
              className="rounded-lg border border-[#EEE8DF] p-2 text-[#57534E] disabled:opacity-40"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export default function RestaurantDashboard({ standalone = false }: { standalone?: boolean }) {
  const pathname = usePathname();
  const [tablesOpen, setTablesOpen] = useState(
    pathname?.startsWith('/dashboard/tables') || pathname?.startsWith('/tables') || false,
  );
  const { user, logout } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  // Date & Filter state
  const [datePreset, setDatePreset] = useState<DatePreset>('today');
  const [customFrom, setCustomFrom] = useState<string>(() => toLocalIsoDate(new Date()));
  const [customTo, setCustomTo] = useState<string>(() => toLocalIsoDate(new Date()));
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');
  const [orderTypeFilter, setOrderTypeFilter] = useState<OrderTypeFilter>('ALL');
  const [branches, setBranches] = useState<AccessibleBranch[]>([]);

  const [dateMenuOpen, setDateMenuOpen] = useState(false);
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const dateMenuRef = useRef<HTMLDivElement>(null);
  const filterMenuRef = useRef<HTMLDivElement>(null);

  const [orders, setOrders] = useState<RecentOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState('');
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [orderStatusFilter, setOrderStatusFilter] = useState<OrderStatusFilter>('ALL');
  const [orderPage, setOrderPage] = useState(0);
  const [ordersTotal, setOrdersTotal] = useState(0);
  const [orderRefreshVersion, setOrderRefreshVersion] = useState(0);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState('');

  const [topProducts, setTopProducts] = useState<any[]>([]);
  const [topProductsLoading, setTopProductsLoading] = useState(true);
  const [plSummary, setPlSummary] = useState<any>(null);
  const [inventoryAlerts, setInventoryAlerts] = useState<any[]>([]);
  const [customerInsights, setCustomerInsights] = useState<any>(null);

  const activeRange = useMemo(() => {
    if (datePreset === 'custom') {
      return {
        from: customFrom || undefined,
        to: customTo || undefined,
      };
    }
    return getPresetRange(datePreset);
  }, [datePreset, customFrom, customTo]);

  const activeDateLabel = useMemo(() => {
    if (datePreset === 'custom') {
      if (customFrom && customTo) return `${customFrom} – ${customTo}`;
      return 'Custom range';
    }
    return DATE_PRESETS.find((p) => p.id === datePreset)?.label ?? 'Today';
  }, [datePreset, customFrom, customTo]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (selectedBranchId) count += 1;
    if (orderTypeFilter !== 'ALL') count += 1;
    if (datePreset === 'custom') count += 1;
    return count;
  }, [selectedBranchId, orderTypeFilter, datePreset]);

  // Close popovers on outside click
  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (dateMenuRef.current && !dateMenuRef.current.contains(event.target as Node)) {
        setDateMenuOpen(false);
      }
      if (filterMenuRef.current && !filterMenuRef.current.contains(event.target as Node)) {
        setFilterMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Load accessible branches once
  useEffect(() => {
    api
      .get<AccessibleBranch[]>('/org/branches/accessible')
      .then((res) => setBranches(Array.isArray(res.data) ? res.data : []))
      .catch(() => {});
  }, []);

  // Fetch KPIs & Analytics whenever filters change
  useEffect(() => {
    let active = true;
    setStatsLoading(true);
    setStatsError('');
    setTopProductsLoading(true);

    const commonParams: Record<string, string | number> = {};
    if (activeRange.from) commonParams.from = activeRange.from;
    if (activeRange.to) commonParams.to = activeRange.to;
    if (selectedBranchId) commonParams.branchId = selectedBranchId;
    if (orderTypeFilter !== 'ALL') commonParams.orderType = orderTypeFilter;

    api
      .get<DashboardStats>('/dashboard/stats', { params: commonParams })
      .then(({ data }) => {
        if (active) setStats(data);
      })
      .catch((err: unknown) => {
        if (active) setStatsError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setStatsLoading(false);
      });

    api
      .get('/reports/products', { params: { ...commonParams, limit: 4 } })
      .then((res) => {
        if (active) setTopProducts(res.data.products || []);
      })
      .catch(() => {
        if (active) setTopProducts([]);
      })
      .finally(() => {
        if (active) setTopProductsLoading(false);
      });

    api
      .get('/reports/profit-loss', { params: commonParams })
      .then((res) => {
        if (active) setPlSummary(res.data);
      })
      .catch(() => {
        if (active) setPlSummary(null);
      });

    api
      .get('/reports/inventory', {
        params: selectedBranchId ? { branchId: selectedBranchId } : {},
      })
      .then((res) => {
        if (active) setInventoryAlerts(res.data.lowStockAlerts || []);
      })
      .catch(() => {});

    api
      .get('/reports/customers', { params: commonParams })
      .then((res) => {
        if (active) setCustomerInsights(res.data);
      })
      .catch(() => {
        if (active) setCustomerInsights(null);
      });

    return () => {
      active = false;
    };
  }, [activeRange, selectedBranchId, orderTypeFilter]);

  // Fetch recent orders whenever filters/status/page change
  useEffect(() => {
    let active = true;
    setOrdersLoading(true);
    setOrdersError('');

    const params: Record<string, string | number> = {
      limit: orderPageSize,
      offset: orderPage * orderPageSize,
    };
    if (selectedBranchId) params.branchId = selectedBranchId;
    if (orderStatusFilter !== 'ALL') params.status = orderStatusFilter;
    if (orderTypeFilter !== 'ALL') params.orderType = orderTypeFilter;
    if (activeRange.from) params.from = activeRange.from;
    if (activeRange.to) params.to = activeRange.to;

    api
      .get<{ items: RecentOrder[]; total: number }>('/orders/history', { params })
      .then(({ data }) => {
        if (active) {
          setOrders(data.items);
          setOrdersTotal(data.total);
        }
      })
      .catch((err: unknown) => {
        if (active) setOrdersError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setOrdersLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeRange, selectedBranchId, orderTypeFilter, orderStatusFilter, orderPage, orderRefreshVersion]);

  const initials = user?.name
    ? user.name
        .split(' ')
        .map((part) => part[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)
    : 'U';

  const firstName = user?.name ? user.name.split(' ')[0] : 'User';

  async function handleLogout() {
    await logout();
    router.push('/login');
  }

  async function handleOrderStatusChange(
    orderId: string,
    status: 'PREPARING' | 'READY' | 'COMPLETED' | 'CANCELLED',
  ) {
    setUpdatingOrderId(orderId);
    setOrdersLoading(true);
    setOrdersError('');
    try {
      const { data } = await api.patch<{ id: string; status: string }>(`/orders/${orderId}/status`, { status });
      setOrders((current) =>
        current.map((order) => (order.id === orderId ? { ...order, status: data.status } : order)),
      );
      setOrderRefreshVersion((version) => version + 1);
      const statsResponse = await api.get<DashboardStats>('/dashboard/stats', {
        params: {
          ...(activeRange.from ? { from: activeRange.from } : {}),
          ...(activeRange.to ? { to: activeRange.to } : {}),
          ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
          ...(orderTypeFilter !== 'ALL' ? { orderType: orderTypeFilter } : {}),
        },
      });
      setStats(statsResponse.data);
      setStatsError('');
    } catch (err) {
      setOrdersError(getErrorMessage(err));
      setOrdersLoading(false);
    } finally {
      setUpdatingOrderId(null);
    }
  }

  function handleResetFilters() {
    setDatePreset('today');
    const today = toLocalIsoDate(new Date());
    setCustomFrom(today);
    setCustomTo(today);
    setSelectedBranchId('');
    setOrderTypeFilter('ALL');
    setOrderStatusFilter('ALL');
    setOrderPage(0);
    setFilterMenuOpen(false);
  }

  const dashboardContent = (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-8 lg:px-10 lg:py-8">
      {/* Header + Working Date & Filter Controls */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#C26D3A]">
            {getGreeting()}, {firstName}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#1F1A17] sm:text-3xl">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-[#78716C]">
            Sales, orders, and restaurant performance for {activeDateLabel.toLowerCase()}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Date Preset Dropdown */}
          <div className="relative" ref={dateMenuRef}>
            <button
              type="button"
              onClick={() => {
                setDateMenuOpen((prev) => !prev);
                setFilterMenuOpen(false);
              }}
              className="flex h-10 items-center gap-2 rounded-xl border border-[#EEE8DF] bg-white px-3.5 text-sm font-medium text-[#1F1A17] transition hover:border-[#C26D3A]/50"
            >
              <Calendar size={15} className="text-[#C26D3A]" />
              <span>{activeDateLabel}</span>
              <ChevronDown size={14} className="text-[#78716C]" />
            </button>

            {dateMenuOpen && (
              <div className="absolute right-0 z-30 mt-2 w-48 rounded-2xl border border-[#EEE8DF] bg-white p-1.5 shadow-lg">
                {DATE_PRESETS.map((preset) => {
                  const selected = datePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setDatePreset(preset.id);
                        setOrderPage(0);
                        setDateMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
                        selected
                          ? 'bg-[#C26D3A]/10 text-[#C26D3A]'
                          : 'text-[#1F1A17] hover:bg-[#FAF7F2]'
                      }`}
                    >
                      <span>{preset.label}</span>
                      {selected && <Check size={14} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Filter Popover */}
          <div className="relative" ref={filterMenuRef}>
            <button
              type="button"
              onClick={() => {
                setFilterMenuOpen((prev) => !prev);
                setDateMenuOpen(false);
              }}
              className="flex h-10 items-center gap-2 rounded-xl bg-[#C26D3A] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#A45527]"
            >
              <Filter size={15} />
              <span>Filter</span>
              {activeFilterCount > 0 && (
                <span className="flex size-5 items-center justify-center rounded-full bg-white text-xs font-bold text-[#C26D3A]">
                  {activeFilterCount}
                </span>
              )}
            </button>

            {filterMenuOpen && (
              <div className="absolute left-0 sm:left-auto sm:right-0 z-30 mt-2 w-[calc(100vw-2rem)] max-w-80 rounded-2xl border border-[#EEE8DF] bg-white p-4 shadow-xl">
                <div className="flex items-center justify-between border-b border-[#EEE8DF] pb-3">
                  <h3 className="text-sm font-semibold text-[#1F1A17]">Filter dashboard</h3>
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="flex items-center gap-1 text-xs font-medium text-[#C26D3A] hover:underline"
                  >
                    <RotateCcw size={12} />
                    Reset
                  </button>
                </div>

                <div className="mt-3 space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#78716C]">Branch</label>
                    <select
                      value={selectedBranchId}
                      onChange={(e) => {
                        setSelectedBranchId(e.target.value);
                        setOrderPage(0);
                      }}
                      className="h-9 w-full rounded-xl border border-[#EEE8DF] bg-[#FAF7F2] px-3 text-xs font-medium text-[#1F1A17] outline-none focus:border-[#C26D3A]"
                    >
                      <option value="">All branches</option>
                      {branches.map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {branch.name} ({branch.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#78716C]">Order type</label>
                    <select
                      value={orderTypeFilter}
                      onChange={(e) => {
                        setOrderTypeFilter(e.target.value as OrderTypeFilter);
                        setOrderPage(0);
                      }}
                      className="h-9 w-full rounded-xl border border-[#EEE8DF] bg-[#FAF7F2] px-3 text-xs font-medium text-[#1F1A17] outline-none focus:border-[#C26D3A]"
                    >
                      <option value="ALL">All order types</option>
                      <option value="DINE_IN">Dine-In</option>
                      <option value="TAKEAWAY">Takeaway</option>
                      <option value="DELIVERY">Delivery</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#78716C]">From</label>
                      <input
                        type="date"
                        value={customFrom}
                        onChange={(e) => {
                          setCustomFrom(e.target.value);
                          setDatePreset('custom');
                          setOrderPage(0);
                        }}
                        className="h-9 w-full rounded-xl border border-[#EEE8DF] bg-[#FAF7F2] px-2.5 text-xs text-[#1F1A17] outline-none focus:border-[#C26D3A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#78716C]">To</label>
                      <input
                        type="date"
                        value={customTo}
                        onChange={(e) => {
                          setCustomTo(e.target.value);
                          setDatePreset('custom');
                          setOrderPage(0);
                        }}
                        className="h-9 w-full rounded-xl border border-[#EEE8DF] bg-[#FAF7F2] px-2.5 text-xs text-[#1F1A17] outline-none focus:border-[#C26D3A]"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setFilterMenuOpen(false)}
                  className="mt-4 w-full rounded-xl bg-[#1F1A17] py-2 text-xs font-semibold text-white transition hover:bg-[#332B26]"
                >
                  Done
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Low Stock Alert */}
      <div className="mt-6">
        <LowStockBanner alerts={inventoryAlerts} />
      </div>

      {statsError && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          Dashboard statistics could not be loaded: {statsError}
        </p>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          title="Active menu items"
          value={statsLoading ? '…' : statsError ? '—' : stats!.activeDishCount.toLocaleString()}
          icon={Utensils}
          tone="bg-[#C26D3A]/10 text-[#C26D3A]"
          subtitle="Available across active menus"
        />
        <StatCard
          title={`Orders (${activeDateLabel})`}
          value={statsLoading ? '…' : statsError ? '—' : stats!.totalOrderCount.toLocaleString()}
          icon={Box}
          tone="bg-amber-50 text-amber-700"
          subtitle="All order statuses"
        />
        <StatCard
          title={`Revenue (${activeDateLabel})`}
          value={statsLoading ? '…' : statsError ? '—' : formatInr(stats!.recordedOrderTotal)}
          icon={Activity}
          tone="bg-sky-50 text-sky-700"
          subtitle="Recorded order total"
        />
        <StatCard
          title="Net profit (P&L)"
          value={
            plSummary?.netProfit != null
              ? formatInr(Number(plSummary.netProfit))
              : statsLoading
                ? '…'
                : '—'
          }
          icon={TrendingUp}
          tone={
            (plSummary?.netProfit ?? 0) >= 0
              ? 'bg-emerald-50 text-emerald-700'
              : 'bg-red-50 text-red-600'
          }
          subtitle={plSummary ? `Margin: ${plSummary.profitMargin}%` : 'Audited P&L'}
        />
      </div>

      {/* Mid Grid */}
      <div className="mt-5 grid gap-4 xl:grid-cols-4">
        <RevenueChart
          monthlyTotals={stats?.monthlyRecordedOrderTotals.map(({ total }) => total) ?? []}
          loading={statsLoading}
          error={statsError}
        />
        <TopSellingWidget products={topProducts} loading={topProductsLoading} />
        <Station
          stats={stats}
          loading={statsLoading}
          error={statsError}
          periodLabel={activeDateLabel}
        />
      </div>

      {/* Bottom Grid */}
      <div className="mt-5 grid gap-4 xl:grid-cols-4">
        <ReportsHubWidget />
        <CustomerInsightsWidget data={customerInsights} loading={false} />
        <RecentOrders
          orders={orders}
          loading={ordersLoading}
          error={ordersError}
          updatingOrderId={updatingOrderId}
          onStatusChange={(orderId, status) => {
            void handleOrderStatusChange(orderId, status);
          }}
          statusFilter={orderStatusFilter}
          onStatusFilterChange={(filter) => {
            setOrdersLoading(true);
            setOrdersError('');
            setOrderPage(0);
            setOrderStatusFilter(filter);
          }}
          total={ordersTotal}
          page={orderPage}
          onPageChange={(page) => {
            setOrdersLoading(true);
            setOrdersError('');
            setOrderPage(page);
          }}
        />
      </div>
    </div>
  );

  if (!standalone) {
    return dashboardContent;
  }

  if (!standalone) {
    return dashboardContent;
  }

  return (
    <main className="min-h-screen bg-[#FAF7F2] text-[#1F1A17]">
      <div className="flex min-h-screen">
        <Sidebar
          open={open}
          onClose={() => setOpen(false)}
          pathname={pathname}
          tablesOpen={tablesOpen}
          onToggleTables={() => setTablesOpen((current) => !current)}
        />

        <div className="min-w-0 flex-1">
          <header className="flex h-20 items-center justify-between border-b border-[#EEE8DF] bg-[#FFFDFA] px-5 sm:px-8 lg:px-10">
            <button
              onClick={() => setOpen(true)}
              aria-label="Open navigation"
              className="mr-3 text-[#57534E] lg:hidden"
            >
              <BarChart3 size={21} />
            </button>

            <div className="relative hidden w-full max-w-[320px] sm:block">
              <Search
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]"
                size={16}
              />
              <input
                aria-label="Search"
                placeholder="Search anything..."
                className="h-10 w-full rounded-xl border border-[#EEE8DF] bg-[#FAF7F2] pl-10 pr-4 text-sm text-[#1F1A17] outline-none placeholder:text-[#A8A29E] focus:border-[#C26D3A]"
              />
            </div>

            <div className="flex items-center gap-5">
              <NotificationBell />

              <div className="flex items-center gap-3 border-l border-[#EEE8DF] pl-5">
                <div className="flex size-9 items-center justify-center rounded-full bg-[#C26D3A] text-xs font-semibold text-white">
                  {initials}
                </div>
                <div className="hidden text-left sm:block">
                  <p className="text-sm font-semibold text-[#1F1A17]">
                    {user?.name || 'User'}
                  </p>
                  <p className="text-xs text-[#78716C]">
                    {user?.email || 'authenticated'}
                  </p>
                </div>
                <button
                  onClick={handleLogout}
                  title="Sign out"
                  className="flex items-center gap-1 rounded-lg border border-[#EEE8DF] bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50"
                >
                  <LogOut size={13} />
                  <span className="hidden md:inline">Logout</span>
                </button>
              </div>
            </div>
          </header>

          {dashboardContent}
        </div>
      </div>
    </main>
  );
}
