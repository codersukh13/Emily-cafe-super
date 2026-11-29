'use client';

import { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../../src/api/client';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  Legend,
} from 'recharts';
import {
  BarChart3,
  TrendingUp,
  Download,
  Printer,
  Calendar,
  Building2,
  DollarSign,
  ShoppingBag,
  Percent,
  Layers,
  CreditCard,
  Receipt,
  Box,
  Truck,
  Users,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  CheckCircle2,
  ChevronDown,
  RefreshCw,
  ArrowLeft,
} from 'lucide-react';

type TabKey =
  | 'sales'
  | 'products'
  | 'payments'
  | 'profit-loss'
  | 'inventory'
  | 'customers'
  | 'branches';

interface BranchOption {
  id: string;
  name: string;
  code: string;
  restaurantName: string;
}

export default function ReportsPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  // Navigation & Filters state
  const [activeTab, setActiveTab] = useState<TabKey>('sales');
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');
  
  // Date filters
  const [datePreset, setDatePreset] = useState<'today' | '7days' | '30days' | 'thisMonth' | 'custom'>('30days');
  const [fromDate, setFromDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().split('T')[0];
  });
  const [toDate, setToDate] = useState<string>(() => {
    return new Date().toISOString().split('T')[0];
  });

  // Report data states
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [exporting, setExporting] = useState<boolean>(false);

  const [salesData, setSalesData] = useState<any>(null);
  const [productsData, setProductsData] = useState<any>(null);
  const [categoriesData, setCategoriesData] = useState<any>(null);
  const [paymentsData, setPaymentsData] = useState<any>(null);
  const [taxesData, setTaxesData] = useState<any>(null);
  const [expensesData, setExpensesData] = useState<any>(null);
  const [plData, setPlData] = useState<any>(null);
  const [inventoryData, setInventoryData] = useState<any>(null);
  const [purchasesData, setPurchasesData] = useState<any>(null);
  const [customersData, setCustomersData] = useState<any>(null);
  const [branchesCompData, setBranchesCompData] = useState<any[]>([]);

  // Auth protection
  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/login');
    }
  }, [user, authLoading, router]);

  // Load branches
  useEffect(() => {
    let active = true;
    api.get<any[]>('/org/restaurants')
      .then((res) => {
        if (!active) return;
        const branchList: BranchOption[] = [];
        res.data.forEach((r: any) => {
          (r.branches || []).forEach((b: any) => {
            branchList.push({
              id: b.id,
              name: b.name,
              code: b.code,
              restaurantName: r.name,
            });
          });
        });
        setBranches(branchList);
        const saved = window.localStorage.getItem('active_branch_id');
        if (saved && branchList.some((b) => b.id === saved)) {
          setSelectedBranchId(saved);
        } else if (branchList.length === 1) {
          setSelectedBranchId(branchList[0].id);
        }
      })
      .catch((err) => {
        console.error('Failed to load branches', err);
      });

    return () => {
      active = false;
    };
  }, []);

  // Handle Preset Changes
  const handlePresetChange = (preset: 'today' | '7days' | '30days' | 'thisMonth') => {
    setDatePreset(preset);
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    setToDate(todayStr);

    if (preset === 'today') {
      setFromDate(todayStr);
    } else if (preset === '7days') {
      const d = new Date(now);
      d.setDate(d.getDate() - 7);
      setFromDate(d.toISOString().split('T')[0]);
    } else if (preset === '30days') {
      const d = new Date(now);
      d.setDate(d.getDate() - 30);
      setFromDate(d.toISOString().split('T')[0]);
    } else if (preset === 'thisMonth') {
      const d = new Date(now.getFullYear(), now.getMonth(), 1);
      setFromDate(d.toISOString().split('T')[0]);
    }
  };

  // Fetch report data for active tab
  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);
    setError('');

    const params: Record<string, string> = {
      from: fromDate,
      to: toDate,
    };
    if (selectedBranchId) {
      params.branchId = selectedBranchId;
    }

    const fetchTab = async () => {
      try {
        switch (activeTab) {
          case 'sales': {
            const res = await api.get('/reports/sales', { params });
            if (active) setSalesData(res.data);
            break;
          }
          case 'products': {
            const [pRes, cRes] = await Promise.all([
              api.get('/reports/products', { params }),
              api.get('/reports/categories', { params }),
            ]);
            if (active) {
              setProductsData(pRes.data);
              setCategoriesData(cRes.data);
            }
            break;
          }
          case 'payments': {
            const [payRes, taxRes] = await Promise.all([
              api.get('/reports/payments', { params }),
              api.get('/reports/taxes', { params }),
            ]);
            if (active) {
              setPaymentsData(payRes.data);
              setTaxesData(taxRes.data);
            }
            break;
          }
          case 'profit-loss': {
            const [plRes, expRes] = await Promise.all([
              api.get('/reports/profit-loss', { params }),
              api.get('/reports/expenses', { params }),
            ]);
            if (active) {
              setPlData(plRes.data);
              setExpensesData(expRes.data);
            }
            break;
          }
          case 'inventory': {
            const [invRes, purRes] = await Promise.all([
              api.get('/reports/inventory', { params: selectedBranchId ? { branchId: selectedBranchId } : {} }),
              api.get('/reports/purchases', { params }),
            ]);
            if (active) {
              setInventoryData(invRes.data);
              setPurchasesData(purRes.data);
            }
            break;
          }
          case 'customers': {
            const res = await api.get('/reports/customers', { params });
            if (active) setCustomersData(res.data);
            break;
          }
          case 'branches': {
            const res = await api.get('/reports/branches-comparison', { params });
            if (active) setBranchesCompData(res.data);
            break;
          }
        }
      } catch (err) {
        if (active) setError(getErrorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchTab();

    return () => {
      active = false;
    };
  }, [user, activeTab, selectedBranchId, fromDate, toDate]);

  // Export CSV handler
  const handleExport = async (format: 'csv' | 'xlsx') => {
    setExporting(true);
    try {
      const type = activeTab === 'branches' ? 'branches-comparison' : activeTab;
      const params: Record<string, string> = {
        type,
        format,
        from: fromDate,
        to: toDate,
      };
      if (selectedBranchId) params.branchId = selectedBranchId;

      const res = await api.get('/reports/export', {
        params,
        responseType: 'blob',
      });

      const mime =
        format === 'xlsx'
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'text/csv;charset=utf-8;';
      const blob = new Blob([res.data], { type: mime });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `emily_cafe_${type}_${fromDate}_to_${toDate}.${format}`);
      document.body.appendChild(link);
      link.click();
      link.parentNode?.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      alert(`Failed to export ${format.toUpperCase()}: ` + getErrorMessage(err));
    } finally {
      setExporting(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="min-h-screen bg-[#faf7f2] text-[#302a26]">
      {/* Header */}
      <header className="border-b border-[#eee8df] bg-[#fffdfa] px-6 py-4 shadow-sm print:hidden">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="flex size-9 items-center justify-center rounded-xl border border-[#eee8df] bg-[#faf7f2] text-[#817a74] transition hover:bg-[#eee8df]"
              title="Back to Dashboard"
            >
              <ArrowLeft size={17} />
            </Link>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[#2d2925]">
                Reports & Business Analytics
              </h1>
              <p className="text-xs text-[#817a74]">
                Audited financial performance, order metrics, inventory, and branch insights.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Branch Selector */}
            <div className="relative">
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="h-10 rounded-xl border border-[#eee8df] bg-white pl-3 pr-8 text-xs font-medium text-[#443b35] outline-none transition focus:border-[#2563eb]"
              >
                <option value="">Consolidated (All Branches)</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
              <Building2
                size={14}
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#aaa29a]"
              />
            </div>

            {/* Print Button */}
            <button
              onClick={handlePrint}
              className="flex h-10 items-center gap-2 rounded-xl border border-[#eee8df] bg-white px-3.5 text-xs font-medium text-[#443b35] shadow-sm hover:bg-[#f8fafc]"
            >
              <Printer size={15} />
              <span>Print PDF Report</span>
            </button>

            {/* Export Excel (.xlsx) Button */}
            <button
              onClick={() => void handleExport('xlsx')}
              disabled={exporting}
              className="flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
            >
              {exporting ? <RefreshCw size={14} className="animate-spin" /> : <Download size={14} />}
              <span>Export Excel (.xlsx)</span>
            </button>

            {/* Export CSV Button */}
            <button
              onClick={() => void handleExport('csv')}
              disabled={exporting}
              className="flex h-10 items-center gap-2 rounded-xl bg-[#2563eb] px-4 text-xs font-semibold text-white shadow-sm hover:bg-[#1d4ed8] disabled:opacity-50"
            >
              {exporting ? <RefreshCw size={14} className="animate-spin" /> : <Download size={14} />}
              <span>Export CSV</span>
            </button>
          </div>
        </div>
      </header>

      {/* Date Filter Bar */}
      <section className="border-b border-[#eee8df] bg-white px-6 py-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.02)] print:hidden">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          {/* Quick presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-semibold text-[#817a74]">Period:</span>
            {[
              { id: 'today', label: 'Today' },
              { id: '7days', label: 'Last 7 Days' },
              { id: '30days', label: 'Last 30 Days' },
              { id: 'thisMonth', label: 'This Month' },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => handlePresetChange(p.id as any)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  datePreset === p.id
                    ? 'bg-[#eff6ff] text-[#2563eb] font-semibold ring-1 ring-[#bfdbfe]'
                    : 'text-[#817a74] hover:bg-[#f1f5f9]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Custom Date Pickers */}
          <div className="flex items-center gap-2 text-xs text-[#817a74]">
            <span className="font-medium">From:</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setDatePreset('custom');
                setFromDate(e.target.value);
              }}
              className="h-8 rounded-lg border border-[#eee8df] bg-white px-2 text-xs font-medium text-[#443b35] outline-none focus:border-[#2563eb]"
            />
            <span className="font-medium">To:</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setDatePreset('custom');
                setToDate(e.target.value);
              }}
              className="h-8 rounded-lg border border-[#eee8df] bg-white px-2 text-xs font-medium text-[#443b35] outline-none focus:border-[#2563eb]"
            />
          </div>
        </div>
      </section>

      {/* Main Container */}
      <main className="mx-auto max-w-7xl px-6 py-6">
        {/* Navigation Tabs */}
        <div className="flex gap-2 overflow-x-auto border-b border-[#eee8df] pb-px print:hidden">
          {[
            { id: 'sales', label: 'Sales & Revenue', icon: TrendingUp },
            { id: 'products', label: 'Products & Categories', icon: Layers },
            { id: 'payments', label: 'Payments & Taxes', icon: CreditCard },
            { id: 'profit-loss', label: 'Profit & Loss (P&L)', icon: DollarSign },
            { id: 'inventory', label: 'Inventory & Stock', icon: Box },
            { id: 'customers', label: 'Customers & LTV', icon: Users },
            { id: 'branches', label: 'Branch Comparison', icon: Building2 },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as TabKey)}
                className={`flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
                  active
                    ? 'border-[#2563eb] text-[#2563eb]'
                    : 'border-transparent text-[#817a74] hover:border-[#cbd5e1] hover:text-[#443b35]'
                }`}
              >
                <Icon size={15} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Error Alert */}
        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
            {error}
          </div>
        )}

        {/* Loading Spinner */}
        {loading && (
          <div className="flex h-64 items-center justify-center">
            <RefreshCw size={24} className="animate-spin text-[#2563eb]" />
            <span className="ml-3 text-xs font-medium text-[#817a74]">Loading report metrics...</span>
          </div>
        )}

        {!loading && (
          <div className="mt-6">
            {/* TAB 1: SALES & REVENUE */}
            {activeTab === 'sales' && salesData && (
              <div className="space-y-6">
                {/* Metric Cards */}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm">
                    <p className="text-xs font-medium text-[#817a74]">Net Sales Revenue</p>
                    <p className="mt-2 text-2xl font-bold text-[#2d2925]">
                      ₹{salesData.summary.netRevenue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </p>
                    <p className="mt-1 text-[11px] text-[#16a34a]">Completed orders total</p>
                  </div>
                  <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm">
                    <p className="text-xs font-medium text-[#817a74]">Completed Orders</p>
                    <p className="mt-2 text-2xl font-bold text-[#2d2925]">
                      {salesData.summary.completedOrders.toLocaleString()}
                    </p>
                    <p className="mt-1 text-[11px] text-[#817a74]">
                      Total: {salesData.summary.totalOrders} · Cancelled: {salesData.summary.cancelledOrders}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm">
                    <p className="text-xs font-medium text-[#817a74]">Average Order Value (AOV)</p>
                    <p className="mt-2 text-2xl font-bold text-[#2d2925]">
                      ₹{salesData.summary.averageOrderValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </p>
                    <p className="mt-1 text-[11px] text-[#817a74]">Per completed order</p>
                  </div>
                  <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm">
                    <p className="text-xs font-medium text-[#817a74]">Discounts & Taxes</p>
                    <p className="mt-2 text-2xl font-bold text-[#2d2925]">
                      ₹{salesData.summary.taxesTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </p>
                    <p className="mt-1 text-[11px] text-[#817a74]">
                      Discounts given: ₹{salesData.summary.discountsTotal.toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>

                {/* Daily Trend Chart (Recharts) */}
                <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-[#2d2925]">Daily Net Revenue Trend</h3>
                  <p className="mt-0.5 text-xs text-[#817a74]">Interactive daily revenue collection within period</p>

                  <div className="mt-4 h-64 w-full">
                    {salesData.dailyTrend.length === 0 ? (
                      <div className="flex h-full items-center justify-center text-xs text-[#aaa29a]">
                        No orders recorded in this date range.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={salesData.dailyTrend} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                          <defs>
                            <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#C26D3A" stopOpacity={0.35} />
                              <stop offset="95%" stopColor="#C26D3A" stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="#eee8df" />
                          <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#817a74' }} tickFormatter={(v) => String(v).slice(5)} />
                          <YAxis tick={{ fontSize: 10, fill: '#817a74' }} />
                          <Tooltip formatter={(val: any) => [`₹${Number(val || 0).toFixed(2)}`, 'Net Sales']} />
                          <Area type="monotone" dataKey="netSales" stroke="#C26D3A" strokeWidth={2.5} fillOpacity={1} fill="url(#revGrad)" />
                        </AreaChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>

                {/* Order Type Distribution */}
                <div className="grid gap-4 sm:grid-cols-3">
                  {salesData.orderTypeBreakdown.map((t: any) => (
                    <div key={t.orderType} className="rounded-xl border border-[#eee8df] bg-white p-4 shadow-sm">
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#817a74]">
                        {t.orderType.replace('_', ' ')}
                      </p>
                      <p className="mt-1 text-xl font-bold text-[#2d2925]">
                        ₹{t.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </p>
                      <p className="mt-1 text-xs text-[#817a74]">{t.count} orders</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 2: PRODUCTS & CATEGORIES */}
            {activeTab === 'products' && productsData && categoriesData && (
              <div className="grid gap-6 lg:grid-cols-3">
                {/* Top Selling Products */}
                <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm lg:col-span-2">
                  <h3 className="text-sm font-bold text-[#2d2925]">Top-Selling Menu Items</h3>
                  <p className="text-xs text-[#817a74]">Ranked by units sold & gross revenue</p>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#eee8df] text-[#817a74]">
                          <th className="pb-2 font-semibold">Item</th>
                          <th className="pb-2 font-semibold">Category</th>
                          <th className="pb-2 text-right font-semibold">Qty Sold</th>
                          <th className="pb-2 text-right font-semibold">Gross Revenue</th>
                          <th className="pb-2 text-right font-semibold">Est. Profit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#f1ece6]">
                        {productsData.products.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-6 text-center text-[#aaa29a]">
                              No dish sales recorded yet.
                            </td>
                          </tr>
                        ) : (
                          productsData.products.map((p: any) => (
                            <tr key={p.menuItemId} className="hover:bg-[#faf7f2]">
                              <td className="py-2.5 font-medium text-[#2d2925]">{p.itemName}</td>
                              <td className="py-2.5 text-[#817a74]">{p.categoryName}</td>
                              <td className="py-2.5 text-right font-semibold">{p.quantitySold}</td>
                              <td className="py-2.5 text-right font-semibold text-[#16a34a]">
                                ₹{p.grossRevenue.toLocaleString('en-IN')}
                              </td>
                              <td className="py-2.5 text-right text-[#2563eb] font-medium">
                                ₹{p.estimatedProfit.toLocaleString('en-IN')}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Category Revenue Distribution */}
                <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-[#2d2925]">Category Breakdown</h3>
                  <p className="text-xs text-[#817a74]">Revenue share per menu category</p>

                  <div className="mt-5 space-y-4">
                    {categoriesData.categories.map((c: any) => (
                      <div key={c.categoryId}>
                        <div className="flex justify-between text-xs font-medium">
                          <span className="text-[#2d2925]">{c.categoryName}</span>
                          <span className="text-[#817a74]">
                            ₹{c.totalRevenue.toLocaleString('en-IN')} ({c.percentageOfTotal}%)
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#f1ece6]">
                          <div
                            className="h-full rounded-full bg-[#3b82f6]"
                            style={{ width: `${c.percentageOfTotal}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: PAYMENTS & TAXES */}
            {activeTab === 'payments' && paymentsData && taxesData && (
              <div className="grid gap-6 lg:grid-cols-2">
                {/* Payment Methods */}
                <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-[#2d2925]">Payment Methods Split</h3>
                  <p className="text-xs text-[#817a74]">Collected payments by tender type</p>

                  {paymentsData.methods.length > 0 && (
                    <div className="mt-4 h-52 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={paymentsData.methods}
                            dataKey="totalAmount"
                            nameKey="method"
                            cx="50%"
                            cy="50%"
                            innerRadius={48}
                            outerRadius={78}
                            paddingAngle={3}
                          >
                            {paymentsData.methods.map((_: any, idx: number) => (
                              <Cell key={idx} fill={['#16a34a', '#2563eb', '#C26D3A', '#78716c'][idx % 4]} />
                            ))}
                          </Pie>
                          <Tooltip formatter={(val: any) => `₹${Number(val || 0).toFixed(2)}`} />
                          <Legend wrapperStyle={{ fontSize: '11px' }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  <div className="mt-5 space-y-4">
                    {paymentsData.methods.map((m: any) => (
                      <div key={m.method} className="rounded-xl border border-[#eee8df] p-3.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-wider text-[#2d2925]">
                            {m.method}
                          </span>
                          <span className="text-xs font-semibold text-[#16a34a]">
                            ₹{m.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                        <div className="mt-2 flex items-center justify-between text-[11px] text-[#817a74]">
                          <span>{m.count} transactions</span>
                          <span>{m.percentage}% of total</span>
                        </div>
                        <div className="mt-2 h-1.5 w-full rounded-full bg-[#f1ece6]">
                          <div
                            className="h-full rounded-full bg-[#16a34a]"
                            style={{ width: `${m.percentage}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Taxes Collected */}
                <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-[#2d2925]">Taxes Collected Summary</h3>
                  <p className="text-xs text-[#817a74]">GST/VAT breakdown for tax compliance</p>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#eee8df] text-[#817a74]">
                          <th className="pb-2 font-semibold">Tax Name</th>
                          <th className="pb-2 font-semibold">Rate (%)</th>
                          <th className="pb-2 text-right font-semibold">Orders Count</th>
                          <th className="pb-2 text-right font-semibold">Tax Collected</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#f1ece6]">
                        {taxesData.taxes.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-6 text-center text-[#aaa29a]">
                              No tax records found for this period.
                            </td>
                          </tr>
                        ) : (
                          taxesData.taxes.map((t: any) => (
                            <tr key={t.taxName + t.rate} className="hover:bg-[#faf7f2]">
                              <td className="py-2.5 font-medium text-[#2d2925]">{t.taxName}</td>
                              <td className="py-2.5">{t.rate}%</td>
                              <td className="py-2.5 text-right font-medium">{t.ordersCount}</td>
                              <td className="py-2.5 text-right font-bold text-[#2d2925]">
                                ₹{t.totalTaxCollected.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="mt-6 rounded-xl bg-[#eff6ff] p-4 text-xs">
                    <div className="flex justify-between font-bold text-[#1d4ed8]">
                      <span>Total Tax Liability:</span>
                      <span>₹{taxesData.totalTaxCollected.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: PROFIT & LOSS */}
            {activeTab === 'profit-loss' && plData && expensesData && (
              <div className="space-y-6">
                {/* P&L Statement Banner */}
                <div className="rounded-2xl border border-[#eee8df] bg-white p-6 shadow-sm">
                  <h3 className="text-sm font-bold text-[#2d2925]">Consolidated Profit & Loss (P&L) Statement</h3>
                  <p className="text-xs text-[#817a74]">Audited net margins based on sales, COGS, and operating expenses</p>

                  <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                    <div className="rounded-xl border border-[#eee8df] p-4">
                      <p className="text-xs text-[#817a74]">1. Total Revenue</p>
                      <p className="mt-1 text-xl font-bold text-[#2d2925]">
                        ₹{plData.revenue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#eee8df] p-4">
                      <p className="text-xs text-[#817a74]">2. COGS (Estimated)</p>
                      <p className="mt-1 text-xl font-bold text-[#dc2626]">
                        - ₹{plData.cogs.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#eee8df] p-4">
                      <p className="text-xs text-[#817a74]">3. Gross Profit</p>
                      <p className="mt-1 text-xl font-bold text-[#2563eb]">
                        ₹{plData.grossProfit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#eee8df] p-4">
                      <p className="text-xs text-[#817a74]">4. Operating Expenses</p>
                      <p className="mt-1 text-xl font-bold text-[#dc2626]">
                        - ₹{plData.operatingExpenses.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                    <div className={`rounded-xl border p-4 ${plData.netProfit >= 0 ? 'bg-[#f0fdf4] border-emerald-200' : 'bg-red-50 border-red-200'}`}>
                      <p className="text-xs font-semibold text-[#817a74]">5. Net Profit</p>
                      <p className={`mt-1 text-xl font-extrabold ${plData.netProfit >= 0 ? 'text-[#16a34a]' : 'text-[#dc2626]'}`}>
                        ₹{plData.netProfit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </p>
                      <span className="mt-1 inline-block text-[11px] font-bold">
                        Margin: {plData.profitMargin}%
                      </span>
                    </div>
                  </div>
                </div>

                {/* Operating Expenses Breakdown Table */}
                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm">
                    <h3 className="text-sm font-bold text-[#2d2925]">Operating Expenses by Category</h3>
                    <p className="text-xs text-[#817a74]">Breakdown of store disbursements</p>

                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#eee8df] text-[#817a74]">
                            <th className="pb-2 font-semibold">Category</th>
                            <th className="pb-2 text-right font-semibold">Count</th>
                            <th className="pb-2 text-right font-semibold">Total Amount</th>
                            <th className="pb-2 text-right font-semibold">Share</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#f1ece6]">
                          {expensesData.categories.map((c: any) => (
                            <tr key={c.categoryId} className="hover:bg-[#faf7f2]">
                              <td className="py-2.5 font-medium text-[#2d2925]">{c.categoryName}</td>
                              <td className="py-2.5 text-right">{c.count}</td>
                              <td className="py-2.5 text-right font-semibold text-[#dc2626]">
                                ₹{c.totalAmount.toLocaleString('en-IN')}
                              </td>
                              <td className="py-2.5 text-right text-[#817a74]">{c.percentage}%</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Branch-wise P&L Table */}
                  <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm">
                    <h3 className="text-sm font-bold text-[#2d2925]">Branch-wise P&L</h3>
                    <p className="text-xs text-[#817a74]">Profit margins per outlet</p>

                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#eee8df] text-[#817a74]">
                            <th className="pb-2 font-semibold">Branch</th>
                            <th className="pb-2 text-right font-semibold">Revenue</th>
                            <th className="pb-2 text-right font-semibold">Expenses</th>
                            <th className="pb-2 text-right font-semibold">Net Profit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#f1ece6]">
                          {plData.branches.map((b: any) => (
                            <tr key={b.branchId} className="hover:bg-[#faf7f2]">
                              <td className="py-2.5 font-medium text-[#2d2925]">{b.branchName}</td>
                              <td className="py-2.5 text-right font-semibold text-[#16a34a]">
                                ₹{b.revenue.toLocaleString('en-IN')}
                              </td>
                              <td className="py-2.5 text-right text-[#dc2626]">
                                ₹{b.operatingExpenses.toLocaleString('en-IN')}
                              </td>
                              <td className={`py-2.5 text-right font-bold ${b.netProfit >= 0 ? 'text-[#16a34a]' : 'text-red-600'}`}>
                                ₹{b.netProfit.toLocaleString('en-IN')}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: INVENTORY & STOCK */}
            {activeTab === 'inventory' && inventoryData && purchasesData && (
              <div className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm">
                    <p className="text-xs font-medium text-[#817a74]">Total Tracked Items</p>
                    <p className="mt-2 text-2xl font-bold text-[#2d2925]">{inventoryData.totalItems}</p>
                    <p className="mt-1 text-[11px] text-[#817a74]">Active SKUs in branches</p>
                  </div>
                  <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm">
                    <p className="text-xs font-medium text-[#817a74]">Total Stock Valuation</p>
                    <p className="mt-2 text-2xl font-bold text-[#2563eb]">
                      ₹{inventoryData.totalValuation.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </p>
                    <p className="mt-1 text-[11px] text-[#817a74]">On-hand inventory asset value</p>
                  </div>
                  <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm">
                    <p className="text-xs font-medium text-[#817a74]">Low-Stock Alerts</p>
                    <p className="mt-2 text-2xl font-bold text-[#dc2626]">{inventoryData.lowStockCount}</p>
                    <p className="mt-1 text-[11px] text-[#dc2626]">Items at or below reorder level</p>
                  </div>
                </div>

                {/* Low Stock Alerts Table */}
                {inventoryData.lowStockAlerts.length > 0 && (
                  <div className="rounded-2xl border border-red-200 bg-red-50/40 p-5 shadow-sm">
                    <div className="flex items-center gap-2">
                      <AlertTriangle size={18} className="text-red-600" />
                      <h3 className="text-sm font-bold text-red-900">Critical Stock Depletion Warning</h3>
                    </div>
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-red-200 text-red-800">
                            <th className="pb-2 font-semibold">Item</th>
                            <th className="pb-2 font-semibold">Branch</th>
                            <th className="pb-2 text-right font-semibold">On-Hand Qty</th>
                            <th className="pb-2 text-right font-semibold">Reorder Level</th>
                            <th className="pb-2 text-right font-semibold">Deficit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-red-100">
                          {inventoryData.lowStockAlerts.map((a: any) => (
                            <tr key={a.itemId + a.branchId}>
                              <td className="py-2 font-medium text-red-900">{a.itemName} ({a.unit})</td>
                              <td className="py-2 text-red-800">{a.branchName}</td>
                              <td className="py-2 text-right font-bold text-red-600">{a.onHandQty}</td>
                              <td className="py-2 text-right text-red-800">{a.reorderLevel}</td>
                              <td className="py-2 text-right font-extrabold text-red-700">-{a.deficit}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Purchases by Supplier */}
                <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-[#2d2925]">Purchases by Supplier</h3>
                  <p className="text-xs text-[#817a74]">Procurement totals for the period</p>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#eee8df] text-[#817a74]">
                          <th className="pb-2 font-semibold">Supplier Name</th>
                          <th className="pb-2 text-right font-semibold">PO Count</th>
                          <th className="pb-2 text-right font-semibold">Total Purchased</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#f1ece6]">
                        {purchasesData.suppliers.length === 0 ? (
                          <tr>
                            <td colSpan={3} className="py-6 text-center text-[#aaa29a]">
                              No supplier purchases recorded yet.
                            </td>
                          </tr>
                        ) : (
                          purchasesData.suppliers.map((s: any) => (
                            <tr key={s.supplierId} className="hover:bg-[#faf7f2]">
                              <td className="py-2.5 font-medium text-[#2d2925]">{s.supplierName}</td>
                              <td className="py-2.5 text-right font-semibold">{s.poCount}</td>
                              <td className="py-2.5 text-right font-bold text-[#16a34a]">
                                ₹{s.totalPurchased.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 6: CUSTOMERS & LTV */}
            {activeTab === 'customers' && customersData && (
              <div className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-4">
                  <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm">
                    <p className="text-xs font-medium text-[#817a74]">Total Registered</p>
                    <p className="mt-2 text-2xl font-bold text-[#2d2925]">{customersData.totalCustomers}</p>
                  </div>
                  <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm">
                    <p className="text-xs font-medium text-[#817a74]">New Customers</p>
                    <p className="mt-2 text-2xl font-bold text-[#2563eb]">{customersData.newCustomers}</p>
                    <p className="mt-1 text-[11px] text-[#817a74]">Acquired in date range</p>
                  </div>
                  <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm">
                    <p className="text-xs font-medium text-[#817a74]">Repeat Diners</p>
                    <p className="mt-2 text-2xl font-bold text-[#16a34a]">{customersData.repeatCustomers}</p>
                    <p className="mt-1 text-[11px] text-[#817a74]">Dined 2+ times</p>
                  </div>
                  <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm">
                    <p className="text-xs font-medium text-[#817a74]">Repeat Diner Rate</p>
                    <p className="mt-2 text-2xl font-bold text-[#2d2925]">{customersData.repeatRate}%</p>
                    <p className="mt-1 text-[11px] text-[#16a34a]">Retention strength</p>
                  </div>
                </div>

                {/* Top Customers Leaderboard */}
                <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-[#2d2925]">Top Customers by Lifetime Value (LTV)</h3>
                  <p className="text-xs text-[#817a74]">Highest spending diners</p>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#eee8df] text-[#817a74]">
                          <th className="pb-2 font-semibold">Customer</th>
                          <th className="pb-2 font-semibold">Contact</th>
                          <th className="pb-2 text-right font-semibold">Completed Orders</th>
                          <th className="pb-2 text-right font-semibold">AOV</th>
                          <th className="pb-2 text-right font-semibold">Total Spend (LTV)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#f1ece6]">
                        {customersData.topCustomers.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-6 text-center text-[#aaa29a]">
                              No customer order history available in this period.
                            </td>
                          </tr>
                        ) : (
                          customersData.topCustomers.map((c: any) => (
                            <tr key={c.customerId} className="hover:bg-[#faf7f2]">
                              <td className="py-2.5 font-medium text-[#2d2925]">{c.name}</td>
                              <td className="py-2.5 text-[#817a74]">{c.mobile}</td>
                              <td className="py-2.5 text-right font-medium">{c.totalOrders}</td>
                              <td className="py-2.5 text-right text-[#817a74]">
                                ₹{c.averageOrderValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                              <td className="py-2.5 text-right font-bold text-[#16a34a]">
                                ₹{c.totalSpend.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 7: BRANCH COMPARISON */}
            {activeTab === 'branches' && (
              <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-sm space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-[#2d2925]">Multi-Branch Performance Comparison</h3>
                  <p className="text-xs text-[#817a74]">Head-to-head comparison across all outlets</p>
                </div>

                {branchesCompData.length > 0 && (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={branchesCompData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#eee8df" />
                        <XAxis dataKey="branchName" tick={{ fontSize: 11, fill: '#817a74' }} />
                        <YAxis tick={{ fontSize: 10, fill: '#817a74' }} />
                        <Tooltip formatter={(val: any) => `₹${Number(val || 0).toLocaleString('en-IN')}`} />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar dataKey="totalRevenue" name="Revenue" fill="#16a34a" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="totalExpenses" name="Expenses" fill="#dc2626" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="netProfit" name="Net Profit" fill="#2563eb" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}

                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#eee8df] text-[#817a74]">
                        <th className="pb-2 font-semibold">Branch Name</th>
                        <th className="pb-2 font-semibold">Code</th>
                        <th className="pb-2 text-right font-semibold">Orders</th>
                        <th className="pb-2 text-right font-semibold">Revenue</th>
                        <th className="pb-2 text-right font-semibold">Expenses</th>
                        <th className="pb-2 text-right font-semibold">Net Profit</th>
                        <th className="pb-2 text-right font-semibold">AOV</th>
                        <th className="pb-2 text-right font-semibold">Staff</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f1ece6]">
                      {branchesCompData.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-6 text-center text-[#aaa29a]">
                            No branch comparison data available.
                          </td>
                        </tr>
                      ) : (
                        branchesCompData.map((b: any) => (
                          <tr key={b.branchId} className="hover:bg-[#faf7f2]">
                            <td className="py-2.5 font-bold text-[#2d2925]">{b.branchName}</td>
                            <td className="py-2.5 text-[#817a74]">{b.branchCode}</td>
                            <td className="py-2.5 text-right">{b.totalOrders}</td>
                            <td className="py-2.5 text-right font-semibold text-[#16a34a]">
                              ₹{b.totalRevenue.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 text-right text-[#dc2626]">
                              ₹{b.totalExpenses.toLocaleString('en-IN')}
                            </td>
                            <td className={`py-2.5 text-right font-extrabold ${b.netProfit >= 0 ? 'text-[#16a34a]' : 'text-red-600'}`}>
                              ₹{b.netProfit.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 text-right text-[#817a74]">
                              ₹{b.averageOrderValue.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 text-right font-medium">{b.activeStaffCount}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

