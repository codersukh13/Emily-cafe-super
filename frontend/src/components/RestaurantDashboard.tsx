'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '../auth/AuthContext';
import { api, getErrorMessage } from '../api/client';
import { NotificationBell } from './NotificationBell';
import {
  Activity,
  BarChart3,
  Bell,
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  FileText,
  Filter,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  MoreHorizontal,
  Search,
  Settings,
  ShoppingBag,
  SlidersHorizontal,
  TrendingUp,
  Users,
  Utensils,
  X,
  UtensilsCrossed,
  Layers,
  TableProperties,
  QrCode,
  CalendarDays,
  Truck,
  ArrowLeftRight,
  Receipt,
  UserCheck,
  Globe,
  ShieldCheck,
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
        className={`fixed inset-y-0 left-0 z-40 flex w-[250px] flex-col border-r border-[#eee8df] bg-[#fffdfa] px-5 py-7 transition-transform lg:static lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="mb-12 flex items-center justify-between px-2">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-xl bg-[#3b82f6] text-white">
              <Utensils size={19} />
            </div>
            <span className="text-[19px] font-semibold tracking-tight text-[#2d2925]">
              Emily Cafe
            </span>
          </div>
          <button onClick={onClose} className="text-[#aaa29a] lg:hidden" aria-label="Close menu">
            <X size={18} />
          </button>
        </div>

        <nav className="min-h-0 flex-1 overflow-y-auto pr-1">
          <p className="mb-4 px-3 text-[10px] font-semibold uppercase tracking-[.18em] text-[#aaa29a]">
            Menu
          </p>
          <div className="flex flex-col gap-1.5">
            {navItems.map(({ label, icon: Icon, badge, href }) => (
              <Link
                key={label}
                href={href}
                className={`flex h-11 items-center gap-3 rounded-xl px-3 text-[13px] font-medium transition-colors ${
                  pathname === href
                    ? 'bg-[#eff6ff] text-[#2563eb]'
                    : 'text-[#817a74] hover:bg-[#f1f5f9]'
                }`}
              >
                <Icon size={17} strokeWidth={1.8} />
                <span>{label}</span>
                {badge && (
                  <span className="ml-auto rounded-full bg-[#2563eb] px-1.5 py-0.5 text-[10px] font-bold text-white">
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
              className={`flex h-11 items-center gap-3 rounded-xl px-3 text-left text-[13px] font-medium transition-colors ${
                pathname?.startsWith('/dashboard/tables')
                  ? 'bg-[#eff6ff] text-[#2563eb]'
                  : 'text-[#817a74] hover:bg-[#f1f5f9]'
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
              <div id="tables-navigation" className="ml-5 flex flex-col gap-1 border-l border-[#eee8df] pl-3">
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
                          ? 'bg-[#eff6ff] text-[#2563eb]'
                          : 'text-[#817a74] hover:bg-[#f1f5f9]'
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

          <p className="mb-4 mt-10 px-3 text-[10px] font-semibold uppercase tracking-[.18em] text-[#aaa29a]">
            Account
          </p>
          <div className="flex flex-col gap-1.5">
            {[
              { label: 'Reports & Export', icon: FileText, href: '/dashboard/reports' },
              { label: 'Settings', icon: Settings, href: '#settings' },
            ].map(({ label, icon: Icon, href }) => (
              <Link
                key={label}
                href={href}
                className="flex h-11 items-center gap-3 rounded-xl px-3 text-[13px] font-medium text-[#817a74] hover:bg-[#f1f5f9]"
              >
                <Icon size={17} strokeWidth={1.8} />
                <span>{label}</span>
              </Link>
            ))}
          </div>
        </nav>

        <div className="relative overflow-hidden rounded-2xl bg-[#eff6ff] p-4">
          <div className="mb-3 flex size-9 items-center justify-center rounded-xl bg-white text-[#2563eb]">
            <CircleHelp size={19} />
          </div>
          <p className="text-sm font-semibold text-[#342d28]">Upgrade to Pro</p>
          <p className="mt-1 text-[11px] leading-4 text-[#64748b]">
            Unlock multi-branch analytics for your cafe.
          </p>
          <button className="mt-4 w-full rounded-lg bg-[#2563eb] py-2 text-[11px] font-semibold text-white shadow-sm hover:bg-[#1d4ed8]">
            Upgrade now
          </button>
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
  badge,
  badgeTone,
}: {
  title: string;
  value: string;
  icon: typeof Box;
  tone: string;
  badge: string;
  badgeTone: string;
}) {
  return (
    <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-[0_2px_12px_rgba(72,45,25,.025)]">
      <div className="flex items-start justify-between">
        <p className="text-xs font-medium text-[#928b84]">{title}</p>
        <div className={`flex size-9 items-center justify-center rounded-xl ${tone}`}>
          <Icon size={18} />
        </div>
      </div>
      <p className="mt-5 text-[25px] font-semibold tracking-[-.03em] text-[#2e2925]">{value}</p>
      <div className="mt-3 flex items-center gap-1.5 text-[10px] font-semibold">
        <span className={`rounded-md px-1.5 py-1 ${badgeTone}`}>{badge}</span>
      </div>
    </div>
  );
}

function RevenueChart({ monthlyTotals, loading, error }: {
  monthlyTotals: number[];
  loading: boolean;
  error: string;
}) {
  const highestTotal = Math.max(...monthlyTotals, 0);

  return (
    <section className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-[0_2px_12px_rgba(72,45,25,.025)] lg:col-span-2">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-[15px] font-semibold text-[#302a26]">Recorded order totals</h2>
          <p className="mt-1 text-[11px] text-[#aaa29a]">Monthly totals across all order statuses</p>
        </div>
        <button aria-label="Chart settings" className="text-[#aaa29a]">
          <MoreHorizontal size={18} />
        </button>
      </div>
      <div className="mt-7 flex h-[170px] items-end gap-2.5 sm:gap-4">
        {loading ? (
          <p className="mb-8 w-full text-center text-xs text-[#aaa29a]">Loading monthly totals...</p>
        ) : error ? (
          <p role="alert" className="mb-8 w-full text-center text-xs text-red-500">Monthly totals could not be loaded.</p>
        ) : months.map((month, index) => {
          const total = monthlyTotals[index] ?? 0;
          const height = highestTotal > 0 ? (total / highestTotal) * 100 : 0;
          const formattedTotal = total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

          return (
            <div key={month} className="flex h-full flex-1 flex-col items-center justify-end gap-2" title={`${month}: ${formattedTotal}`}>
              <div
                className={`w-full max-w-[18px] rounded-t-md ${
                  total === highestTotal && highestTotal > 0 ? 'bg-[#2563eb]' : 'bg-[#bfdbfe]'
                }`}
                style={{ height: `${height}%` }}
              />
              <span className="text-[9px] text-[#aaa29a]">{month}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function TopSellingWidget({ products, loading }: { products: any[]; loading: boolean }) {
  return (
    <section className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-[0_2px_12px_rgba(72,45,25,.025)]">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-[15px] font-semibold text-[#302a26]">Top-selling items</h2>
          <p className="mt-1 text-[11px] text-[#aaa29a]">Highest sales volume</p>
        </div>
        <Link
          href="/dashboard/reports?tab=products"
          className="text-xs font-semibold text-[#2563eb] hover:underline"
        >
          View all &rarr;
        </Link>
      </div>

      <div className="mt-4 flex flex-col gap-2.5">
        {loading ? (
          <p className="py-6 text-center text-xs text-[#aaa29a]">Loading items...</p>
        ) : products.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#aaa29a]">No sales recorded yet.</p>
        ) : (
          products.slice(0, 4).map((p: any) => (
            <div key={p.menuItemId} className="flex items-center justify-between rounded-xl bg-[#fdfbf8] p-2.5 text-xs">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-[#443b35]">{p.itemName}</p>
                <p className="text-[10px] text-[#817a74]">{p.categoryName} · {p.quantitySold} sold</p>
              </div>
              <span className="font-bold text-[#16a34a]">
                ₹{Number(p.grossRevenue).toLocaleString('en-IN')}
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
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50/60 p-4 shadow-sm">
      <div className="flex items-center gap-3">
        <div className="flex size-9 items-center justify-center rounded-xl bg-red-500 text-white">
          <Box size={18} />
        </div>
        <div>
          <p className="text-xs font-bold text-red-900">
            {alerts.length} Item{alerts.length > 1 ? 's' : ''} critically low in stock!
          </p>
          <p className="text-[11px] text-red-700">
            {alerts.slice(0, 3).map((a) => `${a.itemName} (${a.onHandQty} ${a.unit})`).join(', ')}
            {alerts.length > 3 ? ` and ${alerts.length - 3} more...` : ''}
          </p>
        </div>
      </div>
      <Link
        href="/dashboard/reports?tab=inventory"
        className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-red-700"
      >
        Reorder in Inventory &rarr;
      </Link>
    </div>
  );
}

function ReportsHubWidget() {
  return (
    <section id="reports" className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-[0_2px_12px_rgba(72,45,25,.025)]">
      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-semibold text-[#302a26]">Business Reports Hub</h2>
        <Link href="/dashboard/reports" className="text-xs font-semibold text-[#2563eb] hover:underline">
          Full Portal &rarr;
        </Link>
      </div>
      <p className="mt-1 text-[11px] text-[#aaa29a]">Financial, inventory, and diner audits</p>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <Link
          href="/dashboard/reports?tab=sales"
          className="rounded-xl border border-[#eee8df] bg-[#faf7f2] p-2.5 text-center text-xs font-medium text-[#443b35] transition hover:bg-[#eff6ff] hover:text-[#2563eb]"
        >
          📈 Sales & Revenue
        </Link>
        <Link
          href="/dashboard/reports?tab=profit-loss"
          className="rounded-xl border border-[#eee8df] bg-[#faf7f2] p-2.5 text-center text-xs font-medium text-[#443b35] transition hover:bg-[#eff6ff] hover:text-[#2563eb]"
        >
          💰 Profit & Loss
        </Link>
        <Link
          href="/dashboard/reports?tab=inventory"
          className="rounded-xl border border-[#eee8df] bg-[#faf7f2] p-2.5 text-center text-xs font-medium text-[#443b35] transition hover:bg-[#eff6ff] hover:text-[#2563eb]"
        >
          📦 Inventory Valuation
        </Link>
        <Link
          href="/dashboard/reports?tab=branches"
          className="rounded-xl border border-[#eee8df] bg-[#faf7f2] p-2.5 text-center text-xs font-medium text-[#443b35] transition hover:bg-[#eff6ff] hover:text-[#2563eb]"
        >
          🏢 Branch Leaderboard
        </Link>
      </div>
    </section>
  );
}

function CustomerInsightsWidget({ data, loading }: { data: any; loading: boolean }) {
  return (
    <section id="customers" className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-[0_2px_12px_rgba(72,45,25,.025)]">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-[15px] font-semibold text-[#302a26]">Diner Retention</h2>
          <p className="mt-1 text-[11px] text-[#aaa29a]">Loyalty & repeat orders</p>
        </div>
        <Link href="/dashboard/reports?tab=customers" className="text-xs font-semibold text-[#2563eb] hover:underline">
          View &rarr;
        </Link>
      </div>

      <div className="mt-4 space-y-3">
        {loading ? (
          <p className="py-4 text-center text-xs text-[#aaa29a]">Loading diners...</p>
        ) : !data ? (
          <p className="py-4 text-center text-xs text-[#aaa29a]">No diner records found.</p>
        ) : (
          <>
            <div className="flex justify-between items-center rounded-xl bg-[#faf7f2] p-3 text-xs">
              <div>
                <p className="font-semibold text-[#443b35]">Repeat Diners Rate</p>
                <p className="text-[10px] text-[#817a74]">{data.repeatCustomers} of {data.totalCustomers} total diners</p>
              </div>
              <span className="text-base font-bold text-[#16a34a]">{data.repeatRate}%</span>
            </div>
            {data.topCustomers?.[0] && (
              <div className="rounded-xl border border-[#eee8df] p-2.5 text-xs">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#817a74]">Top VIP Diner</p>
                <p className="mt-0.5 font-bold text-[#2d2925]">{data.topCustomers[0].name}</p>
                <p className="text-[11px] text-[#16a34a] font-semibold">
                  Lifetime Value: ₹{data.topCustomers[0].totalSpend?.toLocaleString('en-IN')}
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
function Station({ stats, loading, error }: {
  stats: DashboardStats | null;
  loading: boolean;
  error: string;
}) {
  return (
    <section className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-[0_2px_12px_rgba(72,45,25,.025)]">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-[15px] font-semibold text-[#302a26]">Station management</h2>
          <p className="mt-1 text-[11px] text-[#aaa29a]">
            More <span className="text-[#2563eb]">&rarr;</span> management features
          </p>
        </div>
        <SlidersHorizontal size={17} className="text-[#aaa29a]" />
      </div>
      <div className="mt-7 grid grid-cols-3 gap-2">
        <div className="rounded-xl bg-[#2563eb] p-3 text-white">
          <strong className="text-xl font-semibold">{loading ? '…' : error ? '—' : stats!.todayOrderCount.toLocaleString()}</strong>
          <p className="mt-1 text-[10px] opacity-75">Today's order</p>
        </div>
        <div className="rounded-xl bg-[#dbeafe] p-3 text-[#1d4ed8]">
          <strong className="text-xl font-semibold">{loading ? '…' : error ? '—' : stats!.todayCompletedOrderCount.toLocaleString()}</strong>
          <p className="mt-1 text-[10px] opacity-75">Completed</p>
        </div>
        <div className="rounded-xl bg-[#f4f0ed] p-3 text-[#8b8179]">
          <strong className="text-xl font-semibold">{loading ? '…' : error ? '—' : stats!.todayPendingOrderCount.toLocaleString()}</strong>
          <p className="mt-1 text-[10px] opacity-75">Pending</p>
        </div>
      </div>
      <div className="mt-8 rounded-lg bg-[#f8fafc] p-3 text-[10px] text-[#928b84]">
        Today's total includes orders in every status.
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

type OrderStatusFilter = 'ALL' | 'PENDING' | 'PREPARING' | 'READY' | 'COMPLETED' | 'CANCELLED';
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

function RecentOrders({ orders, loading, error, updatingOrderId, onStatusChange, statusFilter, onStatusFilterChange, total, page, onPageChange }: {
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
    <section id="orders" className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-[0_2px_12px_rgba(72,45,25,.025)] lg:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-[#302a26]">Orders</h2>
          <p className="mt-1 text-[11px] text-[#aaa29a]">{total} orders</p>
        </div>
        <label className="flex items-center gap-2 text-[11px] font-medium text-[#817a74]">
          Status
          <select
            aria-label="Filter orders by status"
            value={statusFilter}
            onChange={(event) => onStatusFilterChange(event.target.value as OrderStatusFilter)}
            className="rounded-lg border border-[#eee8df] bg-white px-2.5 py-2 text-xs text-[#443b35] outline-none focus:border-[#8bb6ff]"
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
      <div className="mt-5 flex flex-col gap-3">
        {loading ? (
          <p className="py-4 text-center text-xs text-[#aaa29a]">Loading orders...</p>
        ) : error ? (
          <p role="alert" className="py-4 text-center text-xs text-red-500">{error}</p>
        ) : orders.length === 0 ? (
          <p className="py-4 text-center text-xs text-[#aaa29a]">
            {statusFilter === 'ALL' ? 'No orders yet.' : 'No orders match this status.'}
          </p>
        ) : orders.map((order) => {
          const status = order.status.toUpperCase();
          const statusTone = status === 'COMPLETED'
            ? 'bg-[#e5f4e8] text-[#4b9a67]'
            : status === 'PENDING'
              ? 'bg-[#fff0d8] text-[#be8740]'
              : status === 'READY'
                ? 'bg-[#eff6ff] text-[#2563eb]'
                : 'bg-[#f1ebe5] text-[#817a74]';
          const nextAction = status === 'PENDING'
            ? { status: 'PREPARING' as const, label: 'Start prep' }
            : status === 'PREPARING'
              ? { status: 'READY' as const, label: 'Mark ready' }
              : status === 'READY'
                ? { status: 'COMPLETED' as const, label: 'Complete' }
                : null;

          return (
            <div key={order.id} className="flex items-center gap-3 rounded-xl bg-[#fdfbf8] p-2.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#eff6ff] text-[#2563eb]">
                <Utensils size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-semibold text-[#443b35]">{order.title}</p>
                <p className="mt-1 text-[10px] text-[#aaa29a]">
                  #{order.orderNumber}{order.tableNumber ? ` · Table ${order.tableNumber}` : ''} · {new Date(order.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[12px] font-semibold text-[#443b35]">
                  {order.grandTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
                <span className={`mt-1 inline-block rounded-md px-1.5 py-1 text-[9px] font-semibold ${statusTone}`}>
                  {formatOrderStatus(order.status)}
                </span>
                {nextAction && (
                  <div className="mt-2 flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => onStatusChange(order.id, nextAction.status)}
                      disabled={updatingOrderId === order.id}
                      className="rounded-md bg-[#eff6ff] px-2 py-1 text-[10px] font-semibold text-[#2563eb] hover:bg-[#dbeafe] disabled:opacity-50"
                    >
                      {updatingOrderId === order.id ? 'Saving…' : nextAction.label}
                    </button>
                    <button
                      type="button"
                      onClick={() => onStatusChange(order.id, 'CANCELLED')}
                      disabled={updatingOrderId === order.id}
                      className="rounded-md px-2 py-1 text-[10px] font-medium text-[#928b84] hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {!loading && !error && total > orderPageSize && (
        <div className="mt-4 flex items-center justify-between border-t border-[#f1ece6] pt-3">
          <p className="text-[11px] text-[#928b84]">
            {page * orderPageSize + 1}–{Math.min((page + 1) * orderPageSize, total)} of {total}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              aria-label="Previous orders"
              disabled={page === 0}
              onClick={() => onPageChange(page - 1)}
              className="rounded-lg border border-[#eee8df] p-2 text-[#817a74] disabled:opacity-40"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              aria-label="Next orders"
              disabled={(page + 1) * orderPageSize >= total}
              onClick={() => onPageChange(page + 1)}
              className="rounded-lg border border-[#eee8df] p-2 text-[#817a74] disabled:opacity-40"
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
    pathname?.startsWith('/dashboard/tables') || pathname?.startsWith('/tables') || false
  );
  const { user, logout } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('Items');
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

  useEffect(() => {
    let active = true;

    api.get<DashboardStats>('/dashboard/stats')
      .then(({ data }) => {
        if (active) setStats(data);
      })
      .catch((err: unknown) => {
        if (active) setStatsError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setStatsLoading(false);
      });

    // Load Live Analytics from Reports Module
    api.get('/reports/products', { params: { limit: 4 } })
      .then((res) => { if (active) setTopProducts(res.data.products || []); })
      .catch(() => {})
      .finally(() => { if (active) setTopProductsLoading(false); });

    api.get('/reports/profit-loss')
      .then((res) => { if (active) setPlSummary(res.data); })
      .catch(() => {});

    api.get('/reports/inventory')
      .then((res) => { if (active) setInventoryAlerts(res.data.lowStockAlerts || []); })
      .catch(() => {});

    api.get('/reports/customers')
      .then((res) => { if (active) setCustomerInsights(res.data); })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const branchId = window.localStorage.getItem('active_branch_id');

    api.get<{ items: RecentOrder[]; total: number }>('/orders/history', {
      params: {
        ...(branchId ? { branchId } : {}),
        ...(orderStatusFilter !== 'ALL' ? { status: orderStatusFilter } : {}),
        limit: orderPageSize,
        offset: orderPage * orderPageSize,
      },
    })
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
  }, [orderStatusFilter, orderPage, orderRefreshVersion]);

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
      setOrders((current) => current.map((order) => order.id === orderId ? { ...order, status: data.status } : order));
      setOrderRefreshVersion((version) => version + 1);
      const statsResponse = await api.get<DashboardStats>('/dashboard/stats');
      setStats(statsResponse.data);
      setStatsError('');
    } catch (err) {
      setOrdersError(getErrorMessage(err));
      setOrdersLoading(false);
    } finally {
      setUpdatingOrderId(null);
    }
  }

  const dashboardContent = (
    <div className="mx-auto max-w-[1450px] px-5 py-7 sm:px-8 lg:px-10 lg:py-9">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-[11px] font-medium uppercase tracking-[.16em] text-[#C26D3A]">
            Good morning, {firstName}
          </p>
          <h1 className="text-[30px] font-semibold tracking-[-.04em] text-[#1F1A17]">
            My dashboard
          </h1>
          <p className="mt-2 text-xs text-[#78716C]">
            Your recent transaction activity and all insights.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button className="flex h-10 items-center gap-2 rounded-xl border border-[#eee8df] bg-white px-3.5 text-xs font-medium text-[#6e665f]">
            <span>Today</span>
            <ChevronDown size={14} />
          </button>
          <button className="flex h-10 items-center gap-2 rounded-xl bg-[#C26D3A] px-3.5 text-xs font-semibold text-white shadow-sm hover:bg-[#b05f2f]">
            <Filter size={14} />
            Filter
          </button>
        </div>
      </div>

            {/* Tabs */}
            <div className="mt-7 flex items-center justify-between border-b border-[#eee8df]">
              <div className="flex gap-6">
                {['Items', 'Customer'].map((item) => (
                  <button
                    key={item}
                    onClick={() => setTab(item)}
                    className={`relative pb-3 text-xs font-semibold ${
                      tab === item ? 'text-[#2563eb]' : 'text-[#aaa29a]'
                    }`}
                  >
                    {item}
                    {tab === item && (
                      <span className="absolute -bottom-px left-0 right-0 h-0.5 rounded-full bg-[#2563eb]" />
                    )}
                  </button>
                ))}
              </div>
              <span className="hidden text-[10px] text-[#aaa29a] sm:block">
                Role: <strong>{user?.role || 'USER'}</strong>
              </span>
            </div>

            {/* Stat Cards & Low Stock Banner */}
            <div className="mt-6">
              <LowStockBanner alerts={inventoryAlerts} />
            </div>

            {statsError && (
              <p role="alert" className="mt-4 text-xs text-red-500">
                Dashboard statistics could not be loaded: {statsError}
              </p>
            )}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                title="Available dishes"
                value={statsLoading ? 'Loading…' : statsError ? '—' : stats!.activeDishCount.toLocaleString()}
                icon={Utensils}
                tone="bg-[#fff0e8] text-[#2563eb]"
                badge="Active items"
                badgeTone="bg-[#fff0e8] text-[#2563eb]"
              />
              <StatCard
                title="Total order"
                value={statsLoading ? 'Loading…' : statsError ? '—' : stats!.totalOrderCount.toLocaleString()}
                icon={Box}
                tone="bg-[#f0eafa] text-[#8f70c1]"
                badge="All statuses"
                badgeTone="bg-[#f0eafa] text-[#8f70c1]"
              />
              <StatCard
                title="Recorded order total"
                value={statsLoading
                  ? 'Loading…'
                  : statsError
                    ? '—'
                    : stats!.recordedOrderTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                icon={Activity}
                tone="bg-[#eaf3fb] text-[#659bc7]"
                badge="Recorded totals"
                badgeTone="bg-[#eaf3fb] text-[#659bc7]"
              />
              <StatCard
                title="Net profit (P&L)"
                value={plSummary?.netProfit != null ? `₹${Number(plSummary.netProfit).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : statsLoading ? 'Loading…' : '—'}
                icon={TrendingUp}
                tone={plSummary?.netProfit >= 0 ? "bg-[#e8f5eb] text-[#16a34a]" : "bg-red-50 text-red-600"}
                badge={plSummary ? `Margin: ${plSummary.profitMargin}%` : "Audited P&L"}
                badgeTone={plSummary?.netProfit >= 0 ? "bg-[#e8f5eb] text-[#16a34a]" : "bg-red-50 text-red-600"}
              />
            </div>

            {/* Mid Grid */}
            <div className="mt-4 grid gap-4 xl:grid-cols-4">
              <RevenueChart
                monthlyTotals={stats?.monthlyRecordedOrderTotals.map(({ total }) => total) ?? []}
                loading={statsLoading}
                error={statsError}
              />
              <TopSellingWidget products={topProducts} loading={topProductsLoading} />
              <Station stats={stats} loading={statsLoading} error={statsError} />
            </div>

            {/* Bottom Grid */}
            <div className="mt-4 grid gap-4 xl:grid-cols-4">
              <ReportsHubWidget />
              <CustomerInsightsWidget data={customerInsights} loading={false} />
              <RecentOrders
                orders={orders}
                loading={ordersLoading}
                error={ordersError}
                updatingOrderId={updatingOrderId}
                onStatusChange={(orderId, status) => { void handleOrderStatusChange(orderId, status); }}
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
          <header className="flex h-[86px] items-center justify-between border-b border-[#eee8df] bg-[#fffdfa] px-5 sm:px-8 lg:px-10">
            <button
              onClick={() => setOpen(true)}
              aria-label="Open navigation"
              className="mr-3 text-[#615951] lg:hidden"
            >
              <BarChart3 size={21} />
            </button>

            <div className="relative hidden w-full max-w-[320px] sm:block">
              <Search
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#aaa29a]"
                size={16}
              />
              <input
                aria-label="Search"
                placeholder="Search anything..."
                className="h-10 w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] pl-10 pr-4 text-xs text-[#443b35] outline-none placeholder:text-[#b4ada5] focus:border-[#C26D3A]"
              />
            </div>

            <div className="flex items-center gap-5">
              <NotificationBell />

              <div className="flex items-center gap-3 border-l border-[#eee8df] pl-5">
                <div className="flex size-9 items-center justify-center rounded-full bg-[#C26D3A] text-xs font-semibold text-white">
                  {initials}
                </div>
                <div className="hidden text-left sm:block">
                  <p className="text-xs font-semibold text-[#443b35]">
                    {user?.name || 'User'}
                  </p>
                  <p className="mt-0.5 text-[10px] text-[#aaa29a]">
                    {user?.email || 'authenticated'}
                  </p>
                </div>
                <button
                  onClick={handleLogout}
                  title="Sign out"
                  className="flex items-center gap-1 rounded-lg border border-[#eee8df] bg-white px-2 py-1 text-[11px] font-medium text-[#ef4444] transition-colors hover:bg-[#fef2f2]"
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
