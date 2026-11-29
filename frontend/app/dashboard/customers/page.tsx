'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  History,
  IndianRupee,
  LoaderCircle,
  Pencil,
  Phone,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../../src/api/client';

type Customer = {
  id: string;
  restaurantId: string;
  branchId: string | null;
  name: string;
  mobile: string;
  email: string | null;
  address: string | null;
  dob: string | null;
  notes: string | null;
  totalOrders: number;
  totalSpent: number;
  pointsBalance?: number;
  lastOrderDate: string | null;
  createdAt: string;
  updatedAt: string;
};

type CustomerOrder = {
  id: string;
  orderNumber: string;
  orderType: string;
  status: string;
  paymentStatus: string;
  invoiceNumber: string | null;
  subtotal: number;
  grandTotal: number;
  tableNumber: string | null;
  branchName: string;
  itemsSummary: string;
  createdAt: string;
};

type CustomerReservation = {
  id: string;
  reservationAt: string;
  guests: number;
  status: string;
  specialRequest: string | null;
  tableNumber: string | null;
  branchName: string;
  createdAt: string;
};

type CustomerHistoryData = {
  customer: Customer;
  orders: CustomerOrder[];
  reservations: CustomerReservation[];
};

const emptyForm = {
  name: '',
  mobile: '',
  email: '',
  address: '',
  dob: '',
  notes: '',
};

export default function CustomersPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [branchId, setBranchId] = useState<string | null>(null);
  const [branchReady, setBranchReady] = useState(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Modal states
  const [showModal, setShowModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [form, setForm] = useState(emptyForm);

  // History Drawer states
  const [historyCustomer, setHistoryCustomer] = useState<Customer | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyData, setHistoryData] = useState<CustomerHistoryData | null>(null);

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  useEffect(() => {
    if (authLoading || !user) return;
    const stored = window.localStorage.getItem('active_branch_id');
    setBranchId(stored || null);
    setBranchReady(true);
  }, [authLoading, user]);

  const loadCustomers = useCallback(async () => {
    setLoadingData(true);
    setError('');
    try {
      const params: Record<string, string> = {};
      if (branchId) params.branchId = branchId;
      if (search.trim()) params.search = search.trim();
      const res = await api.get('/api/customers', { params });
      setCustomers(res.data.items || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoadingData(false);
    }
  }, [branchId, search]);

  useEffect(() => {
    if (!branchReady) return;
    const timer = setTimeout(() => {
      loadCustomers();
    }, 250);
    return () => clearTimeout(timer);
  }, [branchReady, loadCustomers]);

  const openCreateModal = () => {
    setEditingCustomer(null);
    setForm(emptyForm);
    setError('');
    setShowModal(true);
  };

  const openEditModal = (c: Customer) => {
    setEditingCustomer(c);
    setForm({
      name: c.name,
      mobile: c.mobile,
      email: c.email || '',
      address: c.address || '',
      dob: c.dob ? c.dob.slice(0, 10) : '',
      notes: c.notes || '',
    });
    setError('');
    setShowModal(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editingCustomer) {
        await api.patch(`/api/customers/${editingCustomer.id}`, {
          name: form.name.trim(),
          mobile: form.mobile.trim(),
          email: form.email.trim() || null,
          address: form.address.trim() || null,
          dob: form.dob || null,
          notes: form.notes.trim() || null,
        });
        setNotice('Customer updated successfully');
      } else {
        await api.post('/api/customers', {
          branchId: branchId || undefined,
          name: form.name.trim(),
          mobile: form.mobile.trim(),
          email: form.email.trim() || null,
          address: form.address.trim() || null,
          dob: form.dob || null,
          notes: form.notes.trim() || null,
        });
        setNotice('Customer created successfully');
      }
      setShowModal(false);
      loadCustomers();
      setTimeout(() => setNotice(''), 3000);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const openHistoryDrawer = async (c: Customer) => {
    setHistoryCustomer(c);
    setHistoryLoading(true);
    setHistoryData(null);
    try {
      const res = await api.get(`/api/customers/${c.id}/history`);
      setHistoryData(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setHistoryLoading(false);
    }
  };

  const totalCustomers = customers.length;
  const totalSpend = customers.reduce((sum, c) => sum + Number(c.totalSpent || 0), 0);
  const totalOrders = customers.reduce((sum, c) => sum + Number(c.totalOrders || 0), 0);
  const avgSpend = totalCustomers > 0 ? Math.round(totalSpend / totalCustomers) : 0;

  return (
    <div className="min-h-screen bg-[#faf8f5] text-stone-800">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Top Header */}
        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-stone-500">
              <Link href="/dashboard" className="inline-flex items-center gap-1 hover:text-stone-800">
                <ArrowLeft size={13} /> Dashboard
              </Link>
              <span>/</span>
              <span>CRM</span>
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl">
              Customer Directory
            </h1>
            <p className="mt-1 text-sm text-stone-600">
              Manage client records, view total lifetime spend, orders, and reservation history.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => loadCustomers()}
              disabled={loadingData}
              className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm font-medium text-stone-700 shadow-xs hover:bg-stone-50"
            >
              <RefreshCw size={15} className={loadingData ? 'animate-spin' : ''} /> Refresh
            </button>
            <button
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-blue-700"
            >
              <Plus size={16} /> Add Customer
            </button>
          </div>
        </div>

        {/* Notices */}
        {notice && (
          <div className="mb-6 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <CheckCircle2 size={16} /> {notice}
          </div>
        )}
        {error && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        {/* Metrics Row */}
        <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">Total Customers</span>
              <Users size={18} className="text-blue-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-stone-900">{totalCustomers}</p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">Total Revenue</span>
              <IndianRupee size={18} className="text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-stone-900">₹{totalSpend.toLocaleString('en-IN')}</p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">Total Orders</span>
              <ShoppingBag size={18} className="text-purple-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-stone-900">{totalOrders}</p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">Avg Spend</span>
              <Receipt size={18} className="text-amber-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-stone-900">₹{avgSpend.toLocaleString('en-IN')}</p>
          </div>
        </div>

        {/* Search Bar */}
        <div className="mb-6 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <div className="relative">
            <Search size={18} className="absolute left-3.5 top-3 text-stone-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, phone number or email..."
              className="w-full rounded-xl border border-stone-200 bg-stone-50/50 py-2.5 pl-10 pr-4 text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
            />
          </div>
        </div>

        {/* Customers Table */}
        <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-stone-700">
              <thead className="border-b border-stone-200 bg-stone-50/75 text-xs font-semibold uppercase tracking-wider text-stone-600">
                <tr>
                  <th className="px-6 py-4">Customer</th>
                  <th className="px-6 py-4">Contact</th>
                  <th className="px-6 py-4 text-center">Orders</th>
                  <th className="px-6 py-4 text-right">Lifetime Spend</th>
                  <th className="px-6 py-4">Last Visit</th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {loadingData ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-stone-500">
                      <div className="inline-flex items-center gap-2">
                        <LoaderCircle size={18} className="animate-spin text-blue-600" /> Loading customers...
                      </div>
                    </td>
                  </tr>
                ) : customers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-stone-500">
                      No customers found. Click <strong>Add Customer</strong> to add your first guest.
                    </td>
                  </tr>
                ) : (
                  customers.map((c) => (
                    <tr key={c.id} className="hover:bg-stone-50/60 transition">
                      <td className="px-6 py-4">
                        <div className="font-semibold text-stone-900">{c.name}</div>
                        {c.notes && <div className="text-xs text-stone-400 truncate max-w-xs">{c.notes}</div>}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-1.5 font-mono text-xs text-stone-800">
                          <Phone size={12} className="text-stone-400" /> {c.mobile}
                        </div>
                        {c.email && <div className="text-xs text-stone-500">{c.email}</div>}
                      </td>
                      <td className="px-6 py-4 text-center">
                        <span className="inline-flex items-center rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-800">
                          {c.totalOrders}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right font-medium text-stone-900">
                        <div>₹{Number(c.totalSpent).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                        <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          {Number(c.pointsBalance ?? 0)} pts
                        </span>
                      </td>
                      <td className="px-6 py-4 text-xs text-stone-600">
                        {c.lastOrderDate ? (
                          new Date(c.lastOrderDate).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })
                        ) : (
                          <span className="text-stone-400">No orders yet</span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => openHistoryDrawer(c)}
                            title="View Order & Reservation History"
                            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 shadow-2xs hover:bg-stone-50"
                          >
                            <History size={13} /> History
                          </button>
                          <button
                            onClick={() => openEditModal(c)}
                            title="Edit Customer"
                            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 shadow-2xs hover:bg-stone-50"
                          >
                            <Pencil size={13} /> Edit
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-4">
              <h2 className="text-lg font-bold text-stone-900">
                {editingCustomer ? 'Edit Customer' : 'Add New Customer'}
              </h2>
              <button onClick={() => setShowModal(false)} className="text-stone-400 hover:text-stone-600">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-stone-600">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. John Doe"
                  className="mt-1.5 w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-stone-600">
                    Mobile Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={form.mobile}
                    onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                    placeholder="e.g. 9876543210"
                    className="mt-1.5 w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-stone-600">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="e.g. john@example.com"
                    className="mt-1.5 w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-stone-600">
                    Date of Birth
                  </label>
                  <input
                    type="date"
                    value={form.dob}
                    onChange={(e) => setForm({ ...form, dob: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-stone-600">
                    Address / Area
                  </label>
                  <input
                    type="text"
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    placeholder="City, locality..."
                    className="mt-1.5 w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-stone-600">
                  Notes / Preferences
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="VIP, allergy information, table preferences..."
                  className="mt-1.5 w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div className="mt-6 flex justify-end gap-3 pt-4 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl border border-stone-200 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-sm font-medium text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
                >
                  {saving && <LoaderCircle size={15} className="animate-spin" />}
                  {editingCustomer ? 'Update Customer' : 'Create Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* History Drawer */}
      {historyCustomer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs">
          <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
            {/* Drawer Header */}
            <div className="flex items-center justify-between border-b border-stone-200 p-5">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-stone-400">Customer Profile</span>
                <h2 className="text-xl font-bold text-stone-900">{historyCustomer.name}</h2>
                <div className="flex items-center gap-3 text-xs text-stone-500 mt-0.5">
                  <span>📱 {historyCustomer.mobile}</span>
                  {historyCustomer.email && <span>✉️ {historyCustomer.email}</span>}
                </div>
              </div>
              <button
                onClick={() => setHistoryCustomer(null)}
                className="rounded-lg p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-600"
              >
                <X size={20} />
              </button>
            </div>

            {/* Quick Stats banner */}
            <div className="grid grid-cols-3 gap-2 border-b border-stone-100 bg-stone-50 p-4 text-center">
              <div>
                <span className="text-[11px] font-medium text-stone-500 uppercase">Lifetime Spend</span>
                <p className="text-lg font-bold text-emerald-700">₹{Number(historyCustomer.totalSpent).toFixed(2)}</p>
                <p className="text-[11px] font-bold text-amber-700">{Number(historyCustomer.pointsBalance ?? 0)} Loyalty Pts</p>
              </div>
              <div>
                <span className="text-[11px] font-medium text-stone-500 uppercase">Total Orders</span>
                <p className="text-lg font-bold text-stone-800">{historyCustomer.totalOrders}</p>
              </div>
              <div>
                <span className="text-[11px] font-medium text-stone-500 uppercase">Customer Since</span>
                <p className="text-xs font-semibold text-stone-700 mt-1">
                  {new Date(historyCustomer.createdAt).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}
                </p>
              </div>
            </div>

            {/* Content Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {historyLoading ? (
                <div className="py-20 text-center text-stone-400">
                  <LoaderCircle size={24} className="animate-spin mx-auto text-blue-600 mb-2" />
                  Loading history...
                </div>
              ) : historyData ? (
                <>
                  {/* Orders Section */}
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-stone-700 mb-3">
                      <ShoppingBag size={15} className="text-blue-600" /> Recent Orders ({historyData.orders.length})
                    </h3>
                    {historyData.orders.length === 0 ? (
                      <p className="text-xs text-stone-400 py-3">No recorded orders for this customer yet.</p>
                    ) : (
                      <div className="space-y-3">
                        {historyData.orders.map((ord) => (
                          <div key={ord.id} className="rounded-xl border border-stone-200 bg-white p-3.5 shadow-2xs">
                            <div className="flex items-start justify-between">
                              <div>
                                <span className="font-mono text-xs font-bold text-stone-800">{ord.orderNumber}</span>
                                {ord.invoiceNumber && (
                                  <span className="ml-2 font-mono text-[11px] text-stone-500">
                                    ({ord.invoiceNumber})
                                  </span>
                                )}
                                <div className="text-xs text-stone-600 mt-0.5">{ord.itemsSummary}</div>
                              </div>
                              <div className="text-right">
                                <span className="font-bold text-sm text-stone-900">₹{Number(ord.grandTotal).toFixed(2)}</span>
                                <div>
                                  <span
                                    className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                      ord.paymentStatus === 'PAID'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : ord.paymentStatus === 'PARTIAL'
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-red-100 text-red-800'
                                    }`}
                                  >
                                    {ord.paymentStatus}
                                  </span>
                                </div>
                              </div>
                            </div>
                            <div className="mt-2.5 flex items-center justify-between border-t border-stone-100 pt-2 text-[11px] text-stone-400">
                              <span>
                                {ord.orderType} {ord.tableNumber ? `• Table ${ord.tableNumber}` : ''} •{' '}
                                {new Date(ord.createdAt).toLocaleString('en-IN', {
                                  day: 'numeric',
                                  month: 'short',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                              <Link
                                href={`/dashboard/orders/${ord.id}/invoice`}
                                target="_blank"
                                className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline"
                              >
                                View Invoice <ExternalLink size={11} />
                              </Link>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Reservations Section */}
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-stone-700 mb-3">
                      <Calendar size={15} className="text-purple-600" /> Table Reservations ({historyData.reservations.length})
                    </h3>
                    {historyData.reservations.length === 0 ? (
                      <p className="text-xs text-stone-400 py-3">No table reservations on record.</p>
                    ) : (
                      <div className="space-y-3">
                        {historyData.reservations.map((res) => (
                          <div key={res.id} className="rounded-xl border border-stone-200 bg-white p-3.5 shadow-2xs">
                            <div className="flex items-center justify-between">
                              <div>
                                <span className="font-semibold text-xs text-stone-900">
                                  {new Date(res.reservationAt).toLocaleString('en-IN', {
                                    weekday: 'short',
                                    day: 'numeric',
                                    month: 'short',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                                <div className="text-xs text-stone-500">
                                  {res.guests} Guests {res.tableNumber ? `• Table ${res.tableNumber}` : ''}
                                </div>
                              </div>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  res.status === 'SEATED'
                                    ? 'bg-blue-100 text-blue-800'
                                    : res.status === 'CONFIRMED'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : res.status === 'COMPLETED'
                                    ? 'bg-stone-100 text-stone-700'
                                    : 'bg-red-100 text-red-800'
                                }`}
                              >
                                {res.status}
                              </span>
                            </div>
                            {res.specialRequest && (
                              <div className="mt-2 text-xs text-stone-500 italic bg-stone-50 p-2 rounded-lg">
                                &ldquo;{res.specialRequest}&rdquo;
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

