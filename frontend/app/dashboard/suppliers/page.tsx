'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Coins,
  Edit,
  ExternalLink,
  FileText,
  History,
  LoaderCircle,
  Mail,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Truck,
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
};

type Supplier = {
  id: string;
  restaurantId: string;
  name: string;
  companyName: string | null;
  mobile: string | null;
  email: string | null;
  address: string | null;
  gstNumber: string | null;
  paymentTerms: string | null;
  openingBalance: number;
  status: string;
  totalPurchases: number;
  totalPaid: number;
  outstandingBalance: number;
  createdAt: string;
  updatedAt: string;
};

type SupplierDetails = Supplier & {
  purchases: Array<{
    id: string;
    poNumber: string;
    branchName: string;
    orderDate: string;
    status: string;
    paymentStatus: string;
    grandTotal: number;
    paidAmount: number;
  }>;
};

export default function SuppliersPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Modals
  const [showModal, setShowModal] = useState<Supplier | null | 'NEW'>(null);
  const [viewDetails, setViewDetails] = useState<SupplierDetails | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    companyName: '',
    mobile: '',
    email: '',
    address: '',
    gstNumber: '',
    paymentTerms: 'Net 30 Days',
    openingBalance: 0,
  });

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  // Load restaurantId from accessible branches
  useEffect(() => {
    if (!user) return;
    api.get<Branch[]>('/org/branches/accessible')
      .then((res) => {
        if (res.data.length > 0) {
          setRestaurantId(res.data[0].restaurantId);
        }
      })
      .catch((err) => setError(getErrorMessage(err)));
  }, [user]);

  const loadSuppliers = useCallback(async () => {
    if (!restaurantId) return;
    setLoading(true);
    try {
      const res = await api.get<Supplier[]>('/suppliers', {
        params: { restaurantId },
      });
      setSuppliers(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [restaurantId]);

  useEffect(() => {
    if (restaurantId) {
      loadSuppliers();
    }
  }, [restaurantId, loadSuppliers]);

  async function handleSaveSupplier(e: FormEvent) {
    e.preventDefault();
    if (!restaurantId) return;
    setSubmitting(true);
    setError('');
    try {
      if (showModal === 'NEW') {
        await api.post('/suppliers', {
          restaurantId,
          ...formData,
          openingBalance: Number(formData.openingBalance),
        });
        setSuccess(`Supplier "${formData.name}" added successfully!`);
      } else if (showModal && typeof showModal === 'object') {
        await api.patch(`/suppliers/${showModal.id}`, {
          restaurantId,
          ...formData,
          openingBalance: Number(formData.openingBalance),
        });
        setSuccess(`Supplier "${formData.name}" updated successfully!`);
      }
      setShowModal(null);
      loadSuppliers();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleViewDetails(supplierId: string) {
    if (!restaurantId) return;
    try {
      const res = await api.get<SupplierDetails>(`/suppliers/${supplierId}`, {
        params: { restaurantId },
      });
      setViewDetails(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  const filteredSuppliers = suppliers.filter((s) => {
    const q = search.toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      (s.companyName && s.companyName.toLowerCase().includes(q)) ||
      (s.mobile && s.mobile.includes(q)) ||
      (s.gstNumber && s.gstNumber.toLowerCase().includes(q))
    );
  });

  const totalOutstanding = suppliers.reduce((acc, s) => acc + s.outstandingBalance, 0);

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
                <Truck className="h-5 w-5 text-cyan-400" />
                <h1 className="text-base font-bold text-white">Vendors & Suppliers</h1>
              </div>
              <p className="text-xs text-slate-400">Supplier Ledger & Outstanding Payables</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/dashboard/purchases"
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition"
            >
              <FileText className="h-3.5 w-3.5 text-emerald-400" />
              <span>Purchase Orders</span>
            </Link>
            <button
              onClick={() => {
                setFormData({
                  name: '',
                  companyName: '',
                  mobile: '',
                  email: '',
                  address: '',
                  gstNumber: '',
                  paymentTerms: 'Net 30 Days',
                  openingBalance: 0,
                });
                setShowModal('NEW');
              }}
              className="flex items-center gap-1.5 rounded-xl bg-cyan-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 shadow-md shadow-cyan-500/20 hover:bg-cyan-400 transition"
            >
              <Plus className="h-4 w-4" />
              <span>Add Supplier</span>
            </button>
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

        {/* Financial KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-4 shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-medium">Active Suppliers</span>
              <Building2 className="h-4 w-4 text-cyan-400" />
            </div>
            <div className="text-2xl font-bold text-white">{suppliers.length} Vendors</div>
            <div className="mt-1 text-[11px] text-slate-400">Total registered food & beverage partners</div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-4 shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-medium">Total Lifetime Purchases</span>
              <FileText className="h-4 w-4 text-blue-400" />
            </div>
            <div className="text-2xl font-bold text-white">
              ₹{suppliers.reduce((a, s) => a + s.totalPurchases, 0).toLocaleString('en-IN')}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">Across all completed purchase orders</div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-4 shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-medium">Total Outstanding Payables</span>
              <Coins className="h-4 w-4 text-amber-400" />
            </div>
            <div className="text-2xl font-bold text-amber-400">
              ₹{totalOutstanding.toLocaleString('en-IN')}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">Current unpaid supplier balance</div>
          </div>
        </div>

        {/* Search */}
        <div className="flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search vendor name, company, phone, or GST..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-slate-800 bg-[#0e1731] py-2 pl-10 pr-4 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-cyan-500"
            />
          </div>

          <button
            onClick={loadSuppliers}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>

        {/* Suppliers Table */}
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0e1731] shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="border-b border-slate-800 bg-slate-900/60 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">Vendor / Company</th>
                  <th className="px-4 py-3 font-semibold">Contact Info</th>
                  <th className="px-4 py-3 font-semibold">GST Number</th>
                  <th className="px-4 py-3 font-semibold">Payment Terms</th>
                  <th className="px-4 py-3 font-semibold">Total Purchases</th>
                  <th className="px-4 py-3 font-semibold">Outstanding Balance</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredSuppliers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-500">
                      No suppliers found. Click &quot;Add Supplier&quot; to register your vendors.
                    </td>
                  </tr>
                ) : (
                  filteredSuppliers.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-white">{s.name}</div>
                        {s.companyName && <div className="text-[11px] text-slate-400">{s.companyName}</div>}
                      </td>
                      <td className="px-4 py-3.5">
                        {s.mobile && <div className="text-slate-200">{s.mobile}</div>}
                        {s.email && <div className="text-[11px] text-slate-400">{s.email}</div>}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-slate-300">{s.gstNumber || '—'}</td>
                      <td className="px-4 py-3.5 text-slate-300">{s.paymentTerms || 'Standard'}</td>
                      <td className="px-4 py-3.5 font-medium text-white">
                        ₹{s.totalPurchases.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`font-bold ${
                            s.outstandingBalance > 0 ? 'text-amber-400' : 'text-emerald-400'
                          }`}
                        >
                          ₹{s.outstandingBalance.toLocaleString('en-IN')}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleViewDetails(s.id)}
                            className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 transition"
                          >
                            History
                          </button>
                          <button
                            onClick={() => {
                              setFormData({
                                name: s.name,
                                companyName: s.companyName || '',
                                mobile: s.mobile || '',
                                email: s.email || '',
                                address: s.address || '',
                                gstNumber: s.gstNumber || '',
                                paymentTerms: s.paymentTerms || 'Net 30 Days',
                                openingBalance: s.openingBalance,
                              });
                              setShowModal(s);
                            }}
                            className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-medium text-cyan-400 hover:bg-cyan-500/10 hover:border-cyan-500/40 transition"
                          >
                            Edit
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
      </main>

      {/* MODAL: ADD / EDIT SUPPLIER */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-[#0c142b] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white">
                {showModal === 'NEW' ? 'Register New Supplier' : 'Edit Supplier Details'}
              </h2>
              <button onClick={() => setShowModal(null)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSupplier} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300">Contact / Rep Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Ramesh Kumar"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Company Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Dairy & Grain Wholesale"
                    value={formData.companyName}
                    onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300">Mobile Phone</label>
                  <input
                    type="text"
                    placeholder="+91 9876543210"
                    value={formData.mobile}
                    onChange={(e) => setFormData({ ...formData, mobile: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Email Address</label>
                  <input
                    type="email"
                    placeholder="orders@vendor.com"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300">GST Number</label>
                  <input
                    type="text"
                    placeholder="29ABCDE1234F1Z5"
                    value={formData.gstNumber}
                    onChange={(e) => setFormData({ ...formData, gstNumber: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Payment Terms</label>
                  <input
                    type="text"
                    placeholder="e.g. Net 15, Net 30, COD"
                    value={formData.paymentTerms}
                    onChange={(e) => setFormData({ ...formData, paymentTerms: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Opening Balance (₹)</label>
                <input
                  type="number"
                  step="any"
                  value={formData.openingBalance}
                  onChange={(e) => setFormData({ ...formData, openingBalance: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Address / Warehouse Location</label>
                <textarea
                  rows={2}
                  placeholder="Street, City, State, Pincode"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500 resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowModal(null)}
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
                  <span>Save Supplier</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DRAWER: SUPPLIER PURCHASE HISTORY */}
      {viewDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-800 bg-[#0c142b] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-bold text-white">{viewDetails.name}</h2>
                <p className="text-xs text-slate-400">{viewDetails.companyName || 'Vendor Purchase History'}</p>
              </div>
              <button onClick={() => setViewDetails(null)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
                  <span className="text-slate-400">Total Invoiced</span>
                  <div className="font-semibold text-white mt-1">₹{viewDetails.totalPurchases.toLocaleString('en-IN')}</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
                  <span className="text-slate-400">Total Paid</span>
                  <div className="font-semibold text-emerald-400 mt-1">₹{viewDetails.totalPaid.toLocaleString('en-IN')}</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
                  <span className="text-slate-400">Current Outstanding</span>
                  <div className="font-semibold text-amber-400 mt-1">₹{viewDetails.outstandingBalance.toLocaleString('en-IN')}</div>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">Recent Purchase Orders</h3>
                <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/30 text-xs">
                  <table className="w-full text-left">
                    <thead className="border-b border-slate-800 bg-slate-900/80 text-[10px] uppercase text-slate-400">
                      <tr>
                        <th className="px-3 py-2">PO Number</th>
                        <th className="px-3 py-2">Branch</th>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Amount</th>
                        <th className="px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/40">
                      {viewDetails.purchases.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-500">
                            No purchases recorded for this supplier.
                          </td>
                        </tr>
                      ) : (
                        viewDetails.purchases.map((p) => (
                          <tr key={p.id}>
                            <td className="px-3 py-2 font-mono text-cyan-400">{p.poNumber}</td>
                            <td className="px-3 py-2 text-white">{p.branchName}</td>
                            <td className="px-3 py-2 text-slate-400">{new Date(p.orderDate).toLocaleDateString()}</td>
                            <td className="px-3 py-2 font-semibold text-white">₹{p.grandTotal.toLocaleString('en-IN')}</td>
                            <td className="px-3 py-2">
                              <span className="rounded bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-bold text-cyan-400">
                                {p.status}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

