'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Coins,
  CreditCard,
  DollarSign,
  Download,
  Filter,
  LoaderCircle,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Tag,
  Trash2,
  TrendingDown,
  Wallet,
  X,
  FileText,
  Paperclip,
  Upload,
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

type ExpenseCategory = {
  id: string;
  name: string;
  isActive: boolean;
};

type ExpenseItem = {
  id: string;
  restaurantId: string;
  branchId: string;
  categoryId: string;
  categoryName: string;
  amount: number;
  expenseDate: string;
  paymentMethod: string;
  description: string | null;
  attachmentUrl: string | null;
  status: string;
  createdByName: string;
  createdAt: string;
};

type ExpenseData = {
  branchId: string;
  totalAmount: number;
  count: number;
  categoryBreakdown: Array<{
    categoryId: string;
    categoryName: string;
    amount: number;
    count: number;
  }>;
  items: ExpenseItem[];
};

export default function ExpensesPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranch, setSelectedBranch] = useState<Branch | null>(null);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [expenseData, setExpenseData] = useState<ExpenseData | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState<'THIS_MONTH' | 'LAST_MONTH' | 'LAST_7_DAYS' | 'ALL'>('THIS_MONTH');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [deleteExpenseId, setDeleteExpenseId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Form State
  const [form, setForm] = useState({
    categoryId: '',
    amount: '',
    expenseDate: new Date().toISOString().split('T')[0],
    paymentMethod: 'UPI' as 'CASH' | 'CARD' | 'UPI' | 'BANK_TRANSFER' | 'OTHER',
    description: '',
    attachmentUrl: '',
  });
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingReceipt(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.post<{ url: string }>('/uploads/expense-receipt', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data?.url) {
        setForm((prev) => ({ ...prev, attachmentUrl: res.data.url }));
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setUploadingReceipt(false);
      e.target.value = '';
    }
  };

  // New Category Inline Form State
  const [newCatName, setNewCatName] = useState('');
  const [showNewCatInput, setShowNewCatInput] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  // Load user branches
  const loadBranches = useCallback(async () => {
    try {
      const res = await api.get<Branch[] | { branches: Branch[] }>('/org/branches/accessible');
      const list = Array.isArray(res.data) ? res.data : res.data.branches || [];
      setBranches(list);
      if (list.length > 0 && !selectedBranch) {
        setSelectedBranch(list[0]);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [selectedBranch]);

  useEffect(() => {
    if (user) loadBranches();
  }, [user, loadBranches]);

  // Compute dates based on dateFilter
  const getDateRange = useCallback(() => {
    const now = new Date();
    if (dateFilter === 'THIS_MONTH') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
      const end = now.toISOString().split('T')[0];
      return { startDate: start, endDate: end };
    }
    if (dateFilter === 'LAST_MONTH') {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString().split('T')[0];
      const end = new Date(now.getFullYear(), now.getMonth(), 0).toISOString().split('T')[0];
      return { startDate: start, endDate: end };
    }
    if (dateFilter === 'LAST_7_DAYS') {
      const prev = new Date(now);
      prev.setDate(prev.getDate() - 7);
      return { startDate: prev.toISOString().split('T')[0], endDate: now.toISOString().split('T')[0] };
    }
    if (customStartDate && customEndDate) {
      return { startDate: customStartDate, endDate: customEndDate };
    }
    return {};
  }, [dateFilter, customStartDate, customEndDate]);

  // Load Categories & Expenses
  const loadData = useCallback(async () => {
    if (!selectedBranch) return;
    setLoading(true);
    setError('');
    try {
      const range = getDateRange();
      let queryParams = `branchId=${selectedBranch.id}`;
      if (range.startDate) queryParams += `&startDate=${range.startDate}`;
      if (range.endDate) queryParams += `&endDate=${range.endDate}`;
      if (categoryFilter !== 'ALL') queryParams += `&categoryId=${categoryFilter}`;

      const [catsRes, expRes] = await Promise.all([
        api.get<ExpenseCategory[]>(`/expenses/categories?restaurantId=${selectedBranch.restaurantId}`),
        api.get<ExpenseData>(`/expenses?${queryParams}`),
      ]);

      setCategories(catsRes.data || []);
      setExpenseData(expRes.data || null);

      if (catsRes.data?.length > 0 && !form.categoryId) {
        setForm((prev) => ({ ...prev, categoryId: catsRes.data[0].id }));
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [selectedBranch, categoryFilter, getDateRange, form.categoryId]);

  useEffect(() => {
    if (selectedBranch) loadData();
  }, [selectedBranch, loadData]);

  // Create new category inline
  const handleCreateCategory = async () => {
    if (!newCatName.trim() || !selectedBranch) return;
    try {
      const res = await api.post<ExpenseCategory>('/expenses/categories', {
        restaurantId: selectedBranch.restaurantId,
        name: newCatName.trim(),
      });
      setCategories((prev) => [...prev, res.data]);
      setForm((prev) => ({ ...prev, categoryId: res.data.id }));
      setNewCatName('');
      setShowNewCatInput(false);
      setSuccess(`Category "${res.data.name}" added successfully.`);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  // Submit Expense
  const handleSubmitExpense = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedBranch) return;
    const amountNum = parseFloat(form.amount);
    if (isNaN(amountNum) || amountNum <= 0) {
      setError('Please enter a valid expense amount.');
      return;
    }

    setSubmitting(true);
    setError('');
    setSuccess('');

    try {
      await api.post('/expenses', {
        branchId: selectedBranch.id,
        categoryId: form.categoryId,
        amount: amountNum,
        expenseDate: form.expenseDate,
        paymentMethod: form.paymentMethod,
        description: form.description.trim() || null,
        attachmentUrl: form.attachmentUrl.trim() || null,
      });

      setSuccess('Expense recorded successfully.');
      setShowAddModal(false);
      setForm({
        categoryId: categories[0]?.id || '',
        amount: '',
        expenseDate: new Date().toISOString().split('T')[0],
        paymentMethod: 'UPI',
        description: '',
        attachmentUrl: '',
      });
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  // Soft-Delete Expense
  const handleSoftDelete = async (id: string) => {
    try {
      await api.delete(`/expenses/${id}`);
      setSuccess('Expense record soft-deleted successfully.');
      setDeleteExpenseId(null);
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  // Search filtered items
  const filteredItems = (expenseData?.items || []).filter((item) => {
    const term = search.toLowerCase();
    return (
      item.categoryName.toLowerCase().includes(term) ||
      (item.description && item.description.toLowerCase().includes(term)) ||
      item.createdByName.toLowerCase().includes(term) ||
      item.paymentMethod.toLowerCase().includes(term)
    );
  });

  const totalAmount = expenseData?.totalAmount || 0;
  const count = expenseData?.count || 0;
  const topCategory = expenseData?.categoryBreakdown?.length
    ? [...expenseData.categoryBreakdown].sort((a, b) => b.amount - a.amount)[0]
    : null;
  const avgExpense = count > 0 ? totalAmount / count : 0;

  return (
    <div className="min-h-screen bg-[#fbf9f5] text-[#2c2622]">
      {/* Header */}
      <header className="border-b border-[#eee8df] bg-[#fffdfa] px-6 py-4">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="flex items-center gap-1.5 rounded-lg border border-[#e5ded4] bg-[#fbf9f5] px-3 py-1.5 text-xs font-semibold text-[#665e55] transition-colors hover:border-[#b85c38] hover:text-[#b85c38]"
            >
              <ArrowLeft className="h-4 w-4" />
              Dashboard
            </Link>
            <div className="h-4 w-px bg-[#e5ded4]" />
            <div className="flex items-center gap-2">
              <Receipt className="h-6 w-6 text-[#b85c38]" />
              <div>
                <h1 className="text-xl font-bold tracking-tight text-[#2c2622]">Branch Expenses</h1>
                <p className="text-xs text-[#7d7468]">
                  Track operational overheads, utilities, vendor costs & audit-compliant logs
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Branch Selector */}
            <div className="relative">
              <select
                aria-label="Select Branch"
                value={selectedBranch?.id || ''}
                onChange={(e) => {
                  const b = branches.find((br) => br.id === e.target.value);
                  if (b) setSelectedBranch(b);
                }}
                className="appearance-none rounded-xl border border-[#e5ded4] bg-white px-4 py-2 pr-9 text-xs font-medium text-[#2c2622] shadow-xs focus:border-[#b85c38] focus:outline-hidden"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-[#7d7468]" />
            </div>

            <button
              onClick={loadData}
              disabled={loading}
              className="flex items-center gap-1.5 rounded-xl border border-[#e5ded4] bg-white px-3.5 py-2 text-xs font-medium text-[#665e55] shadow-xs hover:border-[#b85c38] hover:text-[#b85c38] disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>

            <button
              onClick={() => setShowAddModal(true)}
              className="flex items-center gap-2 rounded-xl bg-[#b85c38] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#a04e2e] transition-colors"
            >
              <Plus className="h-4 w-4" />
              Record Expense
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="mx-auto max-w-7xl px-6 py-8">
        {/* Alerts */}
        {error && (
          <div className="mb-6 flex items-center justify-between rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-800">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
            <button onClick={() => setError('')}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {success && (
          <div className="mb-6 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-medium text-emerald-800">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{success}</span>
            </div>
            <button onClick={() => setSuccess('')}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Metrics Row */}
        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#7d7468]">Period Expenses</span>
              <div className="rounded-xl bg-red-50 p-2 text-red-600">
                <Coins className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-[#2c2622]">
              ₹{totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <span className="text-[11px] text-[#7d7468]">Total outflows for branch</span>
          </div>

          <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#7d7468]">Transactions</span>
              <div className="rounded-xl bg-[#b85c38]/10 p-2 text-[#b85c38]">
                <Receipt className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-[#b85c38]">{count}</div>
            <span className="text-[11px] text-[#7d7468]">Logged expense vouchers</span>
          </div>

          <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#7d7468]">Top Category</span>
              <div className="rounded-xl bg-blue-50 p-2 text-blue-600">
                <Tag className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-xl font-bold text-[#2c2622] truncate">
              {topCategory ? topCategory.categoryName : '—'}
            </div>
            <span className="text-[11px] text-blue-600 font-medium">
              {topCategory ? `₹${topCategory.amount.toFixed(2)} (${topCategory.count} entries)` : 'No expenses recorded'}
            </span>
          </div>

          <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#7d7468]">Avg Expense</span>
              <div className="rounded-xl bg-amber-50 p-2 text-amber-600">
                <DollarSign className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-amber-700">
              ₹{avgExpense.toFixed(2)}
            </div>
            <span className="text-[11px] text-[#7d7468]">Average outflow per voucher</span>
          </div>
        </div>

        {/* Filters and Date Bar */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#eee8df] bg-white p-4 shadow-xs">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            {/* Search */}
            <div className="relative min-w-[220px] flex-1 max-w-sm">
              <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#a3988b]" />
              <input
                type="text"
                placeholder="Search description, category, staff..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-xl border border-[#e5ded4] bg-[#fbf9f5] py-2.5 pl-10 pr-4 text-xs font-medium text-[#2c2622] placeholder-[#a3988b] focus:border-[#b85c38] focus:bg-white focus:outline-hidden"
              />
            </div>

            {/* Category Filter */}
            <select
              aria-label="Filter by Category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-xl border border-[#e5ded4] bg-[#fbf9f5] px-3.5 py-2.5 text-xs font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
            >
              <option value="ALL">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Date Range Tabs */}
          <div className="flex items-center gap-1.5 rounded-xl border border-[#e5ded4] bg-[#fbf9f5] p-1">
            <button
              onClick={() => setDateFilter('THIS_MONTH')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                dateFilter === 'THIS_MONTH'
                  ? 'bg-white font-semibold text-[#2c2622] shadow-xs'
                  : 'text-[#7d7468] hover:text-[#2c2622]'
              }`}
            >
              This Month
            </button>
            <button
              onClick={() => setDateFilter('LAST_MONTH')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                dateFilter === 'LAST_MONTH'
                  ? 'bg-white font-semibold text-[#2c2622] shadow-xs'
                  : 'text-[#7d7468] hover:text-[#2c2622]'
              }`}
            >
              Last Month
            </button>
            <button
              onClick={() => setDateFilter('LAST_7_DAYS')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                dateFilter === 'LAST_7_DAYS'
                  ? 'bg-white font-semibold text-[#2c2622] shadow-xs'
                  : 'text-[#7d7468] hover:text-[#2c2622]'
              }`}
            >
              7 Days
            </button>
            <button
              onClick={() => setDateFilter('ALL')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                dateFilter === 'ALL'
                  ? 'bg-white font-semibold text-[#2c2622] shadow-xs'
                  : 'text-[#7d7468] hover:text-[#2c2622]'
              }`}
            >
              All Time
            </button>
          </div>
        </div>

        {/* Expenses Table */}
        <div className="overflow-hidden rounded-2xl border border-[#eee8df] bg-white shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#eee8df] bg-[#fbf9f5] text-[11px] font-semibold uppercase tracking-wider text-[#7d7468]">
              <tr>
                <th className="px-5 py-4">Date</th>
                <th className="px-5 py-4">Category</th>
                <th className="px-5 py-4">Description</th>
                <th className="px-5 py-4">Payment Method</th>
                <th className="px-5 py-4">Recorded By</th>
                <th className="px-5 py-4 text-right">Amount</th>
                <th className="px-5 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eee8df] text-[#2c2622]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[#7d7468]">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <LoaderCircle className="h-6 w-6 animate-spin text-[#b85c38]" />
                      <span>Loading branch expenses...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[#7d7468]">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Receipt className="h-8 w-8 text-[#d1c7bc]" />
                      <span className="font-medium text-[#2c2622]">No expense records found</span>
                      <span className="text-[11px] text-[#7d7468]">
                        Click "Record Expense" to log overheads, utilities or operational vendor costs.
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => (
                  <tr key={item.id} className="transition-colors hover:bg-[#faf7f2]/60">
                    {/* Date */}
                    <td className="px-5 py-4 font-medium text-[#2c2622]">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-[#a3988b]" />
                        {item.expenseDate}
                      </div>
                    </td>

                    {/* Category */}
                    <td className="px-5 py-4">
                      <span className="inline-flex items-center gap-1 rounded-md border border-[#eee8df] bg-[#fbf9f5] px-2.5 py-0.5 text-[11px] font-semibold text-[#665e55]">
                        <Tag className="h-3 w-3 text-[#b85c38]" />
                        {item.categoryName}
                      </span>
                    </td>

                    {/* Description */}
                    <td className="px-5 py-4 max-w-sm">
                      <p className="truncate text-[#665e55]">{item.description || '—'}</p>
                      {item.attachmentUrl && (
                        <a
                          href={item.attachmentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex items-center gap-1 rounded-md bg-[#faf7f2] border border-[#eee8df] px-2 py-0.5 text-[10px] font-semibold text-[#b85c38] hover:bg-[#f3eeea] transition-colors"
                        >
                          <Paperclip className="h-3 w-3" />
                          View Receipt
                        </a>
                      )}
                    </td>

                    {/* Payment Method */}
                    <td className="px-5 py-4">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#fbf9f5] border border-[#e5ded4] px-2.5 py-0.5 text-[10px] font-bold text-[#665e55]">
                        <CreditCard className="h-3 w-3 text-[#7d7468]" />
                        {item.paymentMethod}
                      </span>
                    </td>

                    {/* Recorded By */}
                    <td className="px-5 py-4 text-[#7d7468]">{item.createdByName}</td>

                    {/* Amount */}
                    <td className="px-5 py-4 text-right font-bold text-red-600 text-sm">
                      -₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>

                    {/* Actions */}
                    <td className="px-5 py-4 text-right">
                      <button
                        onClick={() => setDeleteExpenseId(item.id)}
                        className="rounded-lg p-1.5 text-[#7d7468] hover:bg-red-50 hover:text-red-600 transition-colors"
                        title="Soft delete expense"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </main>

      {/* RECORD EXPENSE MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-[#eee8df] bg-white shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[#eee8df] bg-[#fbf9f5] px-6 py-4">
              <div className="flex items-center gap-2">
                <Receipt className="h-5 w-5 text-[#b85c38]" />
                <h2 className="text-base font-bold text-[#2c2622]">Record Branch Expense</h2>
              </div>
              <button
                onClick={() => setShowAddModal(false)}
                className="rounded-xl p-1.5 text-[#7d7468] hover:bg-[#eee8df] hover:text-[#2c2622]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitExpense} className="space-y-4 p-6 text-xs">
              {/* Category */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-[#2c2622]">Expense Category *</label>
                  <button
                    type="button"
                    onClick={() => setShowNewCatInput(!showNewCatInput)}
                    className="text-[10px] text-[#b85c38] font-semibold hover:underline"
                  >
                    {showNewCatInput ? 'Cancel' : '+ New Category'}
                  </button>
                </div>

                {showNewCatInput ? (
                  <div className="flex gap-2 mb-2">
                    <input
                      type="text"
                      placeholder="e.g. Licensing, Water Bill"
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      className="flex-1 rounded-xl border border-[#e5ded4] bg-white px-3 py-2 text-xs font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                    />
                    <button
                      type="button"
                      onClick={handleCreateCategory}
                      className="rounded-xl bg-[#b85c38] px-3 py-2 text-xs font-semibold text-white"
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <select
                    aria-label="Select Category"
                    value={form.categoryId}
                    onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 text-xs font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                    required
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Amount & Date */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#2c2622]">Amount (₹) *</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="0.00"
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 text-xs font-semibold text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#2c2622]">Expense Date *</label>
                  <input
                    type="date"
                    value={form.expenseDate}
                    onChange={(e) => setForm({ ...form, expenseDate: e.target.value })}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 text-xs font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                    required
                  />
                </div>
              </div>

              {/* Payment Method */}
              <div>
                <label className="mb-1 block font-semibold text-[#2c2622]">Payment Method *</label>
                <select
                  aria-label="Select Payment Method"
                  value={form.paymentMethod}
                  onChange={(e) => setForm({ ...form, paymentMethod: e.target.value as any })}
                  className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 text-xs font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                >
                  <option value="UPI">UPI / QR Code</option>
                  <option value="CASH">Cash</option>
                  <option value="CARD">Debit / Credit Card</option>
                  <option value="BANK_TRANSFER">Bank Transfer (NEFT/RTGS)</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              {/* Description */}
              <div>
                <label className="mb-1 block font-semibold text-[#2c2622]">Description / Notes</label>
                <textarea
                  rows={2}
                  placeholder="e.g. October monthly electricity bill payment"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 text-xs font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                />
              </div>

              {/* Receipt / Invoice Attachment */}
              <div>
                <label className="mb-1 block font-semibold text-[#2c2622]">Receipt / Bill Attachment</label>
                {form.attachmentUrl ? (
                  <div className="flex items-center gap-3 rounded-xl border border-[#e5ded4] bg-[#fbf9f5] p-3">
                    {form.attachmentUrl.toLowerCase().endsWith('.pdf') ? (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 border border-red-200">
                        <FileText className="h-5 w-5" />
                      </div>
                    ) : (
                      <img
                        src={form.attachmentUrl}
                        alt="Receipt"
                        className="h-10 w-10 shrink-0 rounded-lg object-cover border border-[#e5ded4]"
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="truncate text-xs font-semibold text-[#2c2622]">Attached document</p>
                      <a
                        href={form.attachmentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="truncate text-[10px] text-[#b85c38] hover:underline block"
                      >
                        {form.attachmentUrl}
                      </a>
                    </div>
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, attachmentUrl: '' }))}
                      className="rounded-lg p-1 text-[#7d7468] hover:bg-red-50 hover:text-red-600 transition-colors"
                      title="Remove attachment"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#e5ded4] bg-white px-3 py-3 text-xs text-[#7d7468] hover:border-[#b85c38] hover:text-[#b85c38] transition-colors">
                    {uploadingReceipt ? (
                      <span className="flex items-center gap-1.5 font-semibold text-[#b85c38]">
                        <LoaderCircle className="h-4 w-4 animate-spin" />
                        Uploading receipt...
                      </span>
                    ) : (
                      <>
                        <Upload className="h-4 w-4" />
                        <span className="font-semibold">Upload receipt / bill</span>
                        <span className="text-[10px] text-[#a3988b]">(JPEG, PNG, WebP, PDF &le; 5MB)</span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      className="hidden"
                      disabled={uploadingReceipt}
                      onChange={handleReceiptUpload}
                    />
                  </label>
                )}
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#eee8df]">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-xl border border-[#e5ded4] bg-white px-4 py-2 font-semibold text-[#665e55]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-1.5 rounded-xl bg-[#b85c38] px-5 py-2 font-semibold text-white shadow-xs hover:bg-[#a04e2e] disabled:opacity-50"
                >
                  {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : 'Record Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SOFT DELETE CONFIRMATION MODAL */}
      {deleteExpenseId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-3xl border border-[#eee8df] bg-white p-6 shadow-2xl text-xs">
            <div className="flex items-center gap-3 text-red-600 mb-3">
              <AlertTriangle className="h-6 w-6" />
              <h3 className="text-base font-bold text-[#2c2622]">Soft Delete Expense?</h3>
            </div>
            <p className="text-[#7d7468] mb-5">
              This expense will be excluded from active reports and totals. In compliance with financial audit rules, the audit history is retained.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                onClick={() => setDeleteExpenseId(null)}
                className="rounded-xl border border-[#e5ded4] px-4 py-2 font-semibold text-[#665e55]"
              >
                Keep Record
              </button>
              <button
                onClick={() => handleSoftDelete(deleteExpenseId)}
                className="rounded-xl bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

