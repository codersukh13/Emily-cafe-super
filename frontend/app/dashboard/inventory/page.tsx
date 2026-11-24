'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  ArrowUpRight,
  Boxes,
  Calendar,
  CheckCircle2,
  Clock,
  Coins,
  DollarSign,
  Filter,
  History,
  Layers,
  LoaderCircle,
  Package,
  Plus,
  RefreshCw,
  Search,
  Sliders,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAuth } from '../../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../../src/api/client';

type Branch = {
  id: string;
  restaurantId: string;
  restaurantName: string;
  name: string;
  code: string;
  role: string;
};

type StockItem = {
  itemId: string;
  itemName: string;
  sku: string | null;
  unit: string;
  reorderLevel: number;
  allowNegativeStock: boolean;
  onHandQty: number;
  avgUnitCost: number;
  stockValue: number;
  isLowStock: boolean;
  updatedAt: string | null;
};

type BranchStockData = {
  branchId: string;
  totalValuation: number;
  lowStockCount: number;
  itemsCount: number;
  items: StockItem[];
};

type Transaction = {
  id: string;
  inventoryItemId: string;
  itemName: string;
  unit: string;
  movementType: string;
  qtyDelta: number;
  unitCost: number | null;
  referenceType: string | null;
  referenceId: string | null;
  notes: string | null;
  createdByName: string | null;
  createdAt: string;
};

export default function InventoryPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranch, setSelectedBranch] = useState<Branch | null>(null);
  const [stockData, setStockData] = useState<BranchStockData | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [activeTab, setActiveTab] = useState<'stock' | 'ledger'>('stock');

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Modals
  const [newItemModal, setNewItemModal] = useState(false);
  const [adjustModal, setAdjustModal] = useState<StockItem | null | 'GENERAL'>(null);
  const [submitting, setSubmitting] = useState(false);

  // Forms
  const [newItemForm, setNewItemForm] = useState({
    name: '',
    sku: '',
    unit: 'kg' as 'kg' | 'g' | 'l' | 'ml' | 'pcs',
    reorderLevel: 10,
    allowNegativeStock: false,
  });

  const [adjustForm, setAdjustForm] = useState({
    itemId: '',
    movementType: 'ADJUSTMENT' as 'OPENING' | 'ADJUSTMENT' | 'WASTAGE',
    qtyDelta: 0,
    unitCost: 0,
    notes: '',
  });

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  // Load accessible branches
  useEffect(() => {
    if (!user) return;
    api.get<Branch[]>('/org/branches/accessible')
      .then((res) => {
        setBranches(res.data);
        const stored = typeof window !== 'undefined' ? localStorage.getItem('active_branch_id') : null;
        const matched = res.data.find((b) => b.id === stored) || res.data[0];
        if (matched) setSelectedBranch(matched);
      })
      .catch((err) => setError(getErrorMessage(err)));
  }, [user]);

  const loadStock = useCallback(async () => {
    if (!selectedBranch) return;
    setLoading(true);
    try {
      const res = await api.get<BranchStockData>(`/inventory/branches/${selectedBranch.id}/stock`, {
        params: {
          search: search || undefined,
          lowStock: lowStockOnly ? 'true' : undefined,
        },
      });
      setStockData(res.data);

      if (activeTab === 'ledger') {
        const txRes = await api.get<Transaction[]>(`/inventory/branches/${selectedBranch.id}/movements`, {
          params: { limit: 100 },
        });
        setTransactions(txRes.data);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [selectedBranch, search, lowStockOnly, activeTab]);

  useEffect(() => {
    if (selectedBranch) {
      loadStock();
    }
  }, [selectedBranch, loadStock]);

  const handleBranchChange = (branchId: string) => {
    const b = branches.find((x) => x.id === branchId);
    if (b) {
      setSelectedBranch(b);
      if (typeof window !== 'undefined') localStorage.setItem('active_branch_id', b.id);
    }
  };

  async function handleCreateItem(e: FormEvent) {
    e.preventDefault();
    if (!selectedBranch) return;
    setSubmitting(true);
    setError('');
    try {
      await api.post('/inventory/items', {
        restaurantId: selectedBranch.restaurantId,
        name: newItemForm.name,
        sku: newItemForm.sku || undefined,
        unit: newItemForm.unit,
        reorderLevel: Number(newItemForm.reorderLevel),
        allowNegativeStock: newItemForm.allowNegativeStock,
      });
      setSuccess(`Inventory item "${newItemForm.name}" created successfully!`);
      setNewItemModal(false);
      setNewItemForm({
        name: '',
        sku: '',
        unit: 'kg',
        reorderLevel: 10,
        allowNegativeStock: false,
      });
      loadStock();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordAdjustment(e: FormEvent) {
    e.preventDefault();
    if (!selectedBranch) return;
    setSubmitting(true);
    setError('');
    try {
      const payload: any = {
        inventoryItemId: adjustForm.itemId,
        movementType: adjustForm.movementType,
        qtyDelta: Number(adjustForm.qtyDelta),
        notes: adjustForm.notes || undefined,
      };
      if (adjustForm.unitCost > 0) {
        payload.unitCost = Number(adjustForm.unitCost);
      }

      await api.post(`/inventory/branches/${selectedBranch.id}/movements`, payload);
      setSuccess('Stock adjustment recorded successfully in ledger!');
      setAdjustModal(null);
      setAdjustForm({
        itemId: '',
        movementType: 'ADJUSTMENT',
        qtyDelta: 0,
        unitCost: 0,
        notes: '',
      });
      loadStock();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  const movementBadge = (type: string) => {
    switch (type) {
      case 'PURCHASE_IN':
      case 'TRANSFER_IN':
      case 'OPENING':
        return 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20';
      case 'TRANSFER_OUT':
      case 'WASTAGE':
      case 'SALE_DEDUCTION':
        return 'bg-red-500/10 text-red-400 border border-red-500/20';
      default:
        return 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20';
    }
  };

  return (
    <div className="min-h-screen bg-[#070d1e] text-slate-100 antialiased">
      {/* Top Header */}
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-[#0c142b]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-300 hover:text-white transition"
              title="Return to Dashboard"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <Boxes className="h-5 w-5 text-cyan-400" />
                <h1 className="text-base font-bold text-white">Branch Inventory Ledger</h1>
              </div>
              <p className="text-xs text-slate-400">Real-Time Stock Levels & Weighted Valuation</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {branches.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400 hidden sm:inline">Active Branch:</span>
                <select
                  value={selectedBranch?.id || ''}
                  onChange={(e) => handleBranchChange(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-[#070d1e] px-3 py-1.5 text-xs text-white outline-none focus:border-cyan-500"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <Link
              href="/dashboard/inventory/transfers"
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition"
            >
              <ArrowRightLeft className="h-3.5 w-3.5 text-purple-400" />
              <span className="hidden sm:inline">Transfers</span>
            </Link>
            <Link
              href="/dashboard/purchases"
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition"
            >
              <Package className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Purchases</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
        {/* Alerts */}
        {error && (
          <div className="flex items-center justify-between rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-300">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
            <button onClick={() => setError('')} className="text-red-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {success && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-300">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{success}</span>
            </div>
            <button onClick={() => setSuccess('')} className="text-emerald-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Summary Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-4 shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-medium">Tracked Items</span>
              <Boxes className="h-4 w-4 text-cyan-400" />
            </div>
            <div className="text-2xl font-bold text-white">{stockData?.itemsCount ?? 0} Items</div>
            <div className="mt-1 text-[11px] text-slate-400">Registered raw materials in branch</div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-4 shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-medium">Low Stock Alerts</span>
              <AlertTriangle className="h-4 w-4 text-amber-400" />
            </div>
            <div className="text-2xl font-bold text-amber-400">{stockData?.lowStockCount ?? 0} Alerts</div>
            <div className="mt-1 text-[11px] text-slate-400">At or below configured reorder level</div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-4 shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-medium">Branch Inventory Valuation</span>
              <Coins className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="text-2xl font-bold text-emerald-400">
              ₹{(stockData?.totalValuation ?? 0).toLocaleString('en-IN')}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">Moving Weighted Average Cost</div>
          </div>
        </div>

        {/* Tabs & Actions */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('stock')}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
                activeTab === 'stock'
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-white'
              }`}
            >
              Current On-Hand Stock
            </button>
            <button
              onClick={() => setActiveTab('ledger')}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
                activeTab === 'ledger'
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-white'
              }`}
            >
              Ledger Audit Log
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={loadStock}
              disabled={loading}
              className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 transition"
              title="Refresh"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              onClick={() => {
                setAdjustForm({
                  itemId: stockData?.items[0]?.itemId || '',
                  movementType: 'ADJUSTMENT',
                  qtyDelta: 0,
                  unitCost: 0,
                  notes: '',
                });
                setAdjustModal('GENERAL');
              }}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition"
            >
              <Sliders className="h-3.5 w-3.5 text-cyan-400" />
              <span>Stock Adjustment</span>
            </button>

            <button
              onClick={() => setNewItemModal(true)}
              className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 shadow-md shadow-cyan-500/20 hover:bg-cyan-400 transition"
            >
              <Plus className="h-4 w-4" />
              <span>New Material</span>
            </button>
          </div>
        </div>

        {/* TAB 1: ON-HAND STOCK */}
        {activeTab === 'stock' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search materials or SKU..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full rounded-xl border border-slate-800 bg-[#0e1731] py-2 pl-10 pr-4 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-cyan-500"
                />
              </div>

              <div className="flex items-center gap-2">
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lowStockOnly}
                    onChange={(e) => setLowStockOnly(e.target.checked)}
                    className="rounded border-slate-700 bg-[#0e1731] text-amber-500 focus:ring-0"
                  />
                  <span>Show Low Stock Only ({stockData?.lowStockCount ?? 0})</span>
                </label>
              </div>
            </div>

            {/* Stock Table */}
            <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0e1731] shadow-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="border-b border-slate-800 bg-slate-900/60 text-[11px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Material / Item</th>
                      <th className="px-4 py-3 font-semibold">SKU</th>
                      <th className="px-4 py-3 font-semibold">Unit</th>
                      <th className="px-4 py-3 font-semibold">On-Hand Qty</th>
                      <th className="px-4 py-3 font-semibold">Reorder Level</th>
                      <th className="px-4 py-3 font-semibold">Avg Cost</th>
                      <th className="px-4 py-3 font-semibold">Valuation</th>
                      <th className="px-4 py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {!stockData || stockData.items.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-slate-500">
                          No inventory items found. Add raw materials using the &quot;New Material&quot; button.
                        </td>
                      </tr>
                    ) : (
                      stockData.items.map((item) => (
                        <tr key={item.itemId} className="hover:bg-slate-800/30 transition-colors">
                          <td className="px-4 py-3.5 font-semibold text-white">
                            <div className="flex items-center gap-2">
                              <span>{item.itemName}</span>
                              {item.isLowStock && (
                                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-400 border border-amber-500/30">
                                  LOW
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-slate-400">{item.sku || '—'}</td>
                          <td className="px-4 py-3.5 font-medium uppercase text-slate-300">{item.unit}</td>
                          <td className="px-4 py-3.5 font-bold">
                            <span className={item.onHandQty <= 0 ? 'text-red-400' : item.isLowStock ? 'text-amber-400' : 'text-emerald-400'}>
                              {item.onHandQty} {item.unit}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-slate-400">{item.reorderLevel} {item.unit}</td>
                          <td className="px-4 py-3.5 text-slate-300">₹{item.avgUnitCost.toFixed(2)}</td>
                          <td className="px-4 py-3.5 font-semibold text-white">₹{item.stockValue.toLocaleString('en-IN')}</td>
                          <td className="px-4 py-3.5 text-right">
                            <button
                              onClick={() => {
                                setAdjustForm({
                                  itemId: item.itemId,
                                  movementType: 'ADJUSTMENT',
                                  qtyDelta: 0,
                                  unitCost: item.avgUnitCost,
                                  notes: '',
                                });
                                setAdjustModal(item);
                              }}
                              className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-medium text-cyan-400 hover:bg-cyan-500/10 hover:border-cyan-500/40 transition"
                            >
                              Adjust / Waste
                            </button>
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

        {/* TAB 2: INVENTORY LEDGER AUDIT LOG */}
        {activeTab === 'ledger' && (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0e1731] shadow-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="border-b border-slate-800 bg-slate-900/60 text-[11px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Timestamp</th>
                      <th className="px-4 py-3">Item</th>
                      <th className="px-4 py-3">Movement Type</th>
                      <th className="px-4 py-3">Qty Delta</th>
                      <th className="px-4 py-3">Unit Cost</th>
                      <th className="px-4 py-3">Reference / Notes</th>
                      <th className="px-4 py-3 text-right">Recorded By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {transactions.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-slate-500">
                          No ledger movements recorded yet for this branch.
                        </td>
                      </tr>
                    ) : (
                      transactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-slate-800/30">
                          <td className="px-4 py-3.5 text-slate-400">
                            {new Date(tx.createdAt).toLocaleString()}
                          </td>
                          <td className="px-4 py-3.5 font-semibold text-white">{tx.itemName}</td>
                          <td className="px-4 py-3.5">
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${movementBadge(tx.movementType)}`}>
                              {tx.movementType}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 font-bold">
                            <span className={tx.qtyDelta > 0 ? 'text-emerald-400' : 'text-red-400'}>
                              {tx.qtyDelta > 0 ? `+${tx.qtyDelta}` : tx.qtyDelta} {tx.unit}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-slate-300">
                            {tx.unitCost !== null ? `₹${tx.unitCost.toFixed(2)}` : '—'}
                          </td>
                          <td className="px-4 py-3.5 text-slate-300">
                            <div>{tx.notes || '—'}</div>
                            {tx.referenceType && (
                              <div className="text-[10px] text-slate-500">
                                Ref: {tx.referenceType}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right text-slate-400">
                            {tx.createdByName || 'System'}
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
      </main>

      {/* MODAL 1: CREATE INVENTORY ITEM */}
      {newItemModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0c142b] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white">Create Raw Material Item</h2>
              <button onClick={() => setNewItemModal(false)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateItem} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300">Item Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Organic Pizza Flour"
                  value={newItemForm.name}
                  onChange={(e) => setNewItemForm({ ...newItemForm, name: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300">SKU (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. FLOUR-001"
                    value={newItemForm.sku}
                    onChange={(e) => setNewItemForm({ ...newItemForm, sku: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Unit of Measure</label>
                  <select
                    value={newItemForm.unit}
                    onChange={(e) => setNewItemForm({ ...newItemForm, unit: e.target.value as any })}
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  >
                    <option value="kg">kg (Kilograms)</option>
                    <option value="g">g (Grams)</option>
                    <option value="l">l (Liters)</option>
                    <option value="ml">ml (Milliliters)</option>
                    <option value="pcs">pcs (Pieces / Units)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Reorder Level Threshold</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  required
                  value={newItemForm.reorderLevel}
                  onChange={(e) => setNewItemForm({ ...newItemForm, reorderLevel: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                />
                <p className="mt-1 text-[11px] text-slate-500">Triggers low-stock warning when stock drops to or below this quantity.</p>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="allowNeg"
                  checked={newItemForm.allowNegativeStock}
                  onChange={(e) => setNewItemForm({ ...newItemForm, allowNegativeStock: e.target.checked })}
                  className="rounded border-slate-700 bg-[#070d1e] text-cyan-500 focus:ring-0"
                />
                <label htmlFor="allowNeg" className="text-xs text-slate-300 cursor-pointer">
                  Allow negative inventory (allow sales/deductions even if balance reaches 0)
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setNewItemModal(false)}
                  className="rounded-lg border border-slate-800 px-4 py-2 text-xs text-slate-400 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                >
                  {submitting && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}
                  <span>Save Material</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: ADJUST STOCK / WASTAGE */}
      {adjustModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0c142b] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white">Record Stock Adjustment / Wastage</h2>
              <button onClick={() => setAdjustModal(null)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleRecordAdjustment} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300">Material Item</label>
                <select
                  value={adjustForm.itemId}
                  onChange={(e) => setAdjustForm({ ...adjustForm, itemId: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  required
                >
                  <option value="">Select an Item</option>
                  {stockData?.items.map((i) => (
                    <option key={i.itemId} value={i.itemId}>
                      {i.itemName} (On-hand: {i.onHandQty} {i.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300">Movement Type</label>
                  <select
                    value={adjustForm.movementType}
                    onChange={(e) => setAdjustForm({ ...adjustForm, movementType: e.target.value as any })}
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  >
                    <option value="ADJUSTMENT">Stock Adjustment (+/-)</option>
                    <option value="WASTAGE">Wastage / Spoiled (-)</option>
                    <option value="OPENING">Opening Stock (+)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300">
                    Quantity Delta <span className="text-slate-500">(Use - for deduction)</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    placeholder="e.g. 10 or -5"
                    value={adjustForm.qtyDelta}
                    onChange={(e) => setAdjustForm({ ...adjustForm, qtyDelta: Number(e.target.value) })}
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Unit Cost (₹) [Optional for incoming]</label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={adjustForm.unitCost}
                  onChange={(e) => setAdjustForm({ ...adjustForm, unitCost: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Reason / Notes</label>
                <textarea
                  rows={2}
                  required
                  placeholder="e.g. Expired dairy batch, physical inventory count correction..."
                  value={adjustForm.notes}
                  onChange={(e) => setAdjustForm({ ...adjustForm, notes: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500 resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setAdjustModal(null)}
                  className="rounded-lg border border-slate-800 px-4 py-2 text-xs text-slate-400 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                >
                  {submitting && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}
                  <span>Commit Ledger Transaction</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

