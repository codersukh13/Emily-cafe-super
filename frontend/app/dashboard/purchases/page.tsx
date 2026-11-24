'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Filter,
  LoaderCircle,
  Package,
  PackageCheck,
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
  name: string;
  companyName: string | null;
};

type InventoryItem = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
};

type PurchaseOrder = {
  id: string;
  branchId: string;
  branchName: string;
  supplierId: string;
  supplierName: string;
  supplierCompanyName: string | null;
  poNumber: string;
  orderDate: string;
  expectedDeliveryDate: string | null;
  status: 'DRAFT' | 'ORDERED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED';
  paymentStatus: 'UNPAID' | 'PARTIAL' | 'PAID';
  subtotal: number;
  taxTotal: number;
  grandTotal: number;
  paidAmount: number;
  notes: string | null;
  createdByName: string | null;
  itemsCount: number;
  totalOrderedQty: number;
  totalReceivedQty: number;
  createdAt: string;
};

type PurchaseDetails = {
  purchase: PurchaseOrder;
  items: Array<{
    id: string;
    inventoryItemId: string;
    itemName: string;
    sku: string | null;
    unit: string;
    orderedQty: number;
    receivedQty: number;
    unitCost: number;
    taxRate: number;
    lineTotal: number;
  }>;
};

export default function PurchasesPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>('ALL');
  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [purchases, setPurchases] = useState<PurchaseOrder[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Modals
  const [createModal, setCreateModal] = useState(false);
  const [receiveModal, setReceiveModal] = useState<PurchaseDetails | null>(null);
  const [paymentModal, setPaymentModal] = useState<PurchaseOrder | null>(null);
  const [detailsModal, setDetailsModal] = useState<PurchaseDetails | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Form states
  const [createForm, setCreateForm] = useState({
    branchId: '',
    supplierId: '',
    orderDate: new Date().toISOString().slice(0, 10),
    expectedDeliveryDate: '',
    notes: '',
    items: [{ inventoryItemId: '', orderedQty: 10, unitCost: 100, taxRate: 5 }],
  });

  const [receiveForm, setReceiveForm] = useState<{
    notes: string;
    items: Array<{ purchaseItemId: string; receivedQty: number; unitCost: number }>;
  }>({
    notes: '',
    items: [],
  });

  const [paymentForm, setPaymentForm] = useState({
    amount: 0,
    notes: '',
  });

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  // Load branches, suppliers & items
  useEffect(() => {
    if (!user) return;
    api.get<Branch[]>('/org/branches/accessible')
      .then(async (res) => {
        setBranches(res.data);
        if (res.data.length > 0) {
          const restId = res.data[0].restaurantId;
          setRestaurantId(restId);
          setCreateForm((prev) => ({ ...prev, branchId: res.data[0].id }));

          const [suppRes, itemRes] = await Promise.all([
            api.get<Supplier[]>('/suppliers', { params: { restaurantId: restId } }),
            api.get<InventoryItem[]>('/inventory/items', { params: { restaurantId: restId } }),
          ]);
          setSuppliers(suppRes.data);
          setInventoryItems(itemRes.data);
          if (suppRes.data[0]) {
            setCreateForm((prev) => ({ ...prev, supplierId: suppRes.data[0].id }));
          }
          if (itemRes.data[0]) {
            setCreateForm((prev) => ({
              ...prev,
              items: [{ inventoryItemId: itemRes.data[0].id, orderedQty: 10, unitCost: 100, taxRate: 5 }],
            }));
          }
        }
      })
      .catch((err) => setError(getErrorMessage(err)));
  }, [user]);

  const loadPurchases = useCallback(async () => {
    if (!restaurantId) return;
    setLoading(true);
    try {
      const res = await api.get<PurchaseOrder[]>('/purchases', {
        params: {
          restaurantId,
          branchId: selectedBranchId !== 'ALL' ? selectedBranchId : undefined,
          status: statusFilter !== 'ALL' ? statusFilter : undefined,
        },
      });
      setPurchases(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [restaurantId, selectedBranchId, statusFilter]);

  useEffect(() => {
    if (restaurantId) {
      loadPurchases();
    }
  }, [restaurantId, loadPurchases]);

  async function handleCreatePO(e: FormEvent) {
    e.preventDefault();
    if (!restaurantId) return;
    setSubmitting(true);
    setError('');
    try {
      await api.post('/purchases', {
        restaurantId,
        branchId: createForm.branchId,
        supplierId: createForm.supplierId,
        orderDate: createForm.orderDate,
        expectedDeliveryDate: createForm.expectedDeliveryDate || undefined,
        notes: createForm.notes || undefined,
        items: createForm.items.map((i) => ({
          inventoryItemId: i.inventoryItemId,
          orderedQty: Number(i.orderedQty),
          unitCost: Number(i.unitCost),
          taxRate: Number(i.taxRate),
        })),
      });
      setSuccess('Purchase Order created successfully!');
      setCreateModal(false);
      loadPurchases();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function openReceiveModal(purchaseId: string) {
    try {
      const res = await api.get<PurchaseDetails>(`/purchases/${purchaseId}`);
      setReceiveModal(res.data);
      setReceiveForm({
        notes: 'Delivery received and verified',
        items: res.data.items.map((i) => ({
          purchaseItemId: i.id,
          receivedQty: Math.max(0, i.orderedQty - i.receivedQty),
          unitCost: i.unitCost,
        })),
      });
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleConfirmReceive(e: FormEvent) {
    e.preventDefault();
    if (!receiveModal) return;
    setSubmitting(true);
    setError('');
    try {
      await api.post(`/purchases/${receiveModal.purchase.id}/receive`, {
        notes: receiveForm.notes || undefined,
        items: receiveForm.items.filter((i) => i.receivedQty > 0),
      });
      setSuccess('Items received successfully and stock added to branch inventory!');
      setReceiveModal(null);
      loadPurchases();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordPayment(e: FormEvent) {
    e.preventDefault();
    if (!paymentModal) return;
    setSubmitting(true);
    setError('');
    try {
      await api.post(`/purchases/${paymentModal.id}/payment`, {
        amount: Number(paymentForm.amount),
        notes: paymentForm.notes || undefined,
      });
      setSuccess('Payment recorded against Purchase Order successfully!');
      setPaymentModal(null);
      loadPurchases();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function openDetailsModal(purchaseId: string) {
    try {
      const res = await api.get<PurchaseDetails>(`/purchases/${purchaseId}`);
      setDetailsModal(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  const addLineItem = () => {
    const defaultItemId = inventoryItems[0]?.id || '';
    setCreateForm({
      ...createForm,
      items: [...createForm.items, { inventoryItemId: defaultItemId, orderedQty: 10, unitCost: 100, taxRate: 5 }],
    });
  };

  const removeLineItem = (index: number) => {
    if (createForm.items.length <= 1) return;
    setCreateForm({
      ...createForm,
      items: createForm.items.filter((_, idx) => idx !== index),
    });
  };

  const computedSubtotal = createForm.items.reduce(
    (acc, i) => acc + (Number(i.orderedQty) || 0) * (Number(i.unitCost) || 0),
    0,
  );
  const computedTax = createForm.items.reduce(
    (acc, i) => acc + (Number(i.orderedQty) || 0) * (Number(i.unitCost) || 0) * ((Number(i.taxRate) || 0) / 100),
    0,
  );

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
                <Package className="h-5 w-5 text-cyan-400" />
                <h1 className="text-base font-bold text-white">Purchase Orders & Receiving</h1>
              </div>
              <p className="text-xs text-slate-400">Procurement & Automated Stock-In</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/dashboard/suppliers"
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition"
            >
              <Truck className="h-3.5 w-3.5 text-cyan-400" />
              <span>Vendors</span>
            </Link>
            <button
              onClick={() => setCreateModal(true)}
              className="flex items-center gap-1.5 rounded-xl bg-cyan-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 shadow-md shadow-cyan-500/20 hover:bg-cyan-400 transition"
            >
              <Plus className="h-4 w-4" />
              <span>New Purchase Order</span>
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

        {/* Filter bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">Branch:</span>
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="rounded-xl border border-slate-700 bg-[#070d1e] px-3 py-1.5 text-xs text-white outline-none focus:border-cyan-500"
              >
                <option value="ALL">All Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1">
              {(['ALL', 'ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    statusFilter === st
                      ? 'bg-slate-700 text-white'
                      : 'bg-slate-900 text-slate-400 hover:bg-slate-800'
                  }`}
                >
                  {st === 'ALL' ? 'All Status' : st.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={loadPurchases}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>

        {/* Purchase Orders Table */}
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0e1731] shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="border-b border-slate-800 bg-slate-900/60 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">PO Number</th>
                  <th className="px-4 py-3 font-semibold">Branch</th>
                  <th className="px-4 py-3 font-semibold">Supplier</th>
                  <th className="px-4 py-3 font-semibold">Order Date</th>
                  <th className="px-4 py-3 font-semibold">Grand Total</th>
                  <th className="px-4 py-3 font-semibold">Receipt Progress</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Payment</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {purchases.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-500">
                      No purchase orders found matching current filter.
                    </td>
                  </tr>
                ) : (
                  purchases.map((po) => {
                    const isFullyReceived = po.status === 'RECEIVED';
                    const isFullyPaid = po.paymentStatus === 'PAID';

                    return (
                      <tr key={po.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="px-4 py-3.5 font-mono font-bold text-cyan-400">{po.poNumber}</td>
                        <td className="px-4 py-3.5 font-medium text-white">{po.branchName}</td>
                        <td className="px-4 py-3.5">
                          <div className="font-semibold text-white">{po.supplierName}</div>
                          {po.supplierCompanyName && (
                            <div className="text-[11px] text-slate-400">{po.supplierCompanyName}</div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-slate-400">
                          {new Date(po.orderDate).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3.5 font-bold text-white">
                          ₹{po.grandTotal.toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="font-medium text-slate-200">{po.totalReceivedQty}</span>
                          <span className="text-slate-500"> / {po.totalOrderedQty} units</span>
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              po.status === 'RECEIVED'
                                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                : po.status === 'PARTIALLY_RECEIVED'
                                ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20'
                                : po.status === 'ORDERED'
                                ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                                : 'bg-slate-700 text-slate-400'
                            }`}
                          >
                            {po.status}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              isFullyPaid
                                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                : po.paymentStatus === 'PARTIAL'
                                ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20'
                                : 'bg-red-500/10 text-red-400 border border-red-500/20'
                            }`}
                          >
                            {po.paymentStatus}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => openDetailsModal(po.id)}
                              className="rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                            >
                              Details
                            </button>
                            {!isFullyReceived && (
                              <button
                                onClick={() => openReceiveModal(po.id)}
                                className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 text-[11px] font-semibold text-emerald-400 hover:bg-emerald-500 hover:text-slate-950 transition"
                              >
                                Receive
                              </button>
                            )}
                            {!isFullyPaid && (
                              <button
                                onClick={() => {
                                  setPaymentModal(po);
                                  setPaymentForm({
                                    amount: Math.max(0, po.grandTotal - po.paidAmount),
                                    notes: 'Payment towards PO ' + po.poNumber,
                                  });
                                }}
                                className="rounded-lg bg-cyan-500/10 border border-cyan-500/30 px-2.5 py-1 text-[11px] font-semibold text-cyan-400 hover:bg-cyan-500 hover:text-slate-950 transition"
                              >
                                Pay
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* MODAL 1: CREATE PURCHASE ORDER */}
      {createModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-800 bg-[#0c142b] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white">Create Purchase Order</h2>
              <button onClick={() => setCreateModal(false)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePO} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300">Receiving Branch</label>
                  <select
                    value={createForm.branchId}
                    onChange={(e) => setCreateForm({ ...createForm, branchId: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                    required
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300">Supplier / Vendor</label>
                  <select
                    value={createForm.supplierId}
                    onChange={(e) => setCreateForm({ ...createForm, supplierId: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                    required
                  >
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} {s.companyName ? `(${s.companyName})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300">Order Date</label>
                  <input
                    type="date"
                    required
                    value={createForm.orderDate}
                    onChange={(e) => setCreateForm({ ...createForm, orderDate: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Expected Delivery Date (Optional)</label>
                  <input
                    type="date"
                    value={createForm.expectedDeliveryDate}
                    onChange={(e) => setCreateForm({ ...createForm, expectedDeliveryDate: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              {/* Line items */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Ordered Materials & Pricing
                  </span>
                  <button
                    type="button"
                    onClick={addLineItem}
                    className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] text-cyan-400 hover:bg-slate-700"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Add Item</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {createForm.items.map((item, index) => (
                    <div
                      key={index}
                      className="grid grid-cols-12 gap-2 items-center rounded-xl border border-slate-800 bg-slate-900/40 p-2.5 text-xs"
                    >
                      <div className="col-span-5">
                        <label className="block text-[10px] text-slate-400 mb-1">Item</label>
                        <select
                          value={item.inventoryItemId}
                          onChange={(e) => {
                            const updated = [...createForm.items];
                            updated[index].inventoryItemId = e.target.value;
                            setCreateForm({ ...createForm, items: updated });
                          }}
                          className="w-full rounded-lg border border-slate-800 bg-[#070d1e] px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-500"
                          required
                        >
                          {inventoryItems.map((inv) => (
                            <option key={inv.id} value={inv.id}>
                              {inv.name} ({inv.unit})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="col-span-2">
                        <label className="block text-[10px] text-slate-400 mb-1">Qty</label>
                        <input
                          type="number"
                          step="any"
                          min={0.1}
                          required
                          value={item.orderedQty}
                          onChange={(e) => {
                            const updated = [...createForm.items];
                            updated[index].orderedQty = Number(e.target.value);
                            setCreateForm({ ...createForm, items: updated });
                          }}
                          className="w-full rounded-lg border border-slate-800 bg-[#070d1e] px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-500"
                        />
                      </div>

                      <div className="col-span-2">
                        <label className="block text-[10px] text-slate-400 mb-1">Rate (₹)</label>
                        <input
                          type="number"
                          step="any"
                          min={0}
                          required
                          value={item.unitCost}
                          onChange={(e) => {
                            const updated = [...createForm.items];
                            updated[index].unitCost = Number(e.target.value);
                            setCreateForm({ ...createForm, items: updated });
                          }}
                          className="w-full rounded-lg border border-slate-800 bg-[#070d1e] px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-500"
                        />
                      </div>

                      <div className="col-span-2">
                        <label className="block text-[10px] text-slate-400 mb-1">Tax %</label>
                        <input
                          type="number"
                          step="any"
                          min={0}
                          max={100}
                          value={item.taxRate}
                          onChange={(e) => {
                            const updated = [...createForm.items];
                            updated[index].taxRate = Number(e.target.value);
                            setCreateForm({ ...createForm, items: updated });
                          }}
                          className="w-full rounded-lg border border-slate-800 bg-[#070d1e] px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-500"
                        />
                      </div>

                      <div className="col-span-1 pt-4 text-center">
                        <button
                          type="button"
                          onClick={() => removeLineItem(index)}
                          className="text-slate-500 hover:text-red-400"
                          title="Remove item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-3 flex justify-end gap-6 text-xs border-t border-slate-800 pt-3">
                  <div>
                    <span className="text-slate-400">Subtotal: </span>
                    <span className="font-semibold text-white">₹{computedSubtotal.toFixed(2)}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">Tax Total: </span>
                    <span className="font-semibold text-white">₹{computedTax.toFixed(2)}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">Grand Total: </span>
                    <span className="font-bold text-emerald-400">
                      ₹{(computedSubtotal + computedTax).toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Notes / Instructions</label>
                <textarea
                  rows={2}
                  value={createForm.notes}
                  onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })}
                  placeholder="Special storage instructions, gate entry details..."
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500 resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setCreateModal(false)}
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
                  <span>Issue Purchase Order</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: RECEIVE ITEMS */}
      {receiveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-[#0c142b] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-bold text-white">Receive Purchase Order Items</h2>
                <p className="text-xs text-slate-400">
                  {receiveModal.purchase.poNumber} • {receiveModal.purchase.supplierName}
                </p>
              </div>
              <button onClick={() => setReceiveModal(null)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmReceive} className="mt-4 space-y-4">
              <p className="text-xs text-slate-400">
                Verify the delivered quantities below. Received items will be automatically credited to branch inventory ledger.
              </p>

              <div className="space-y-3">
                {receiveModal.items.map((item, idx) => {
                  const formItem = receiveForm.items.find((i) => i.purchaseItemId === item.id);
                  const remaining = Math.max(0, item.orderedQty - item.receivedQty);

                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-white">{item.itemName}</div>
                        <div className="text-[11px] text-slate-400">
                          Ordered: {item.orderedQty} {item.unit} • Already Received: {item.receivedQty} {item.unit}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-slate-400">Receive:</span>
                        <input
                          type="number"
                          step="any"
                          min={0}
                          max={remaining * 1.5}
                          value={formItem?.receivedQty ?? 0}
                          onChange={(e) => {
                            const updated = [...receiveForm.items];
                            const targetIdx = updated.findIndex((i) => i.purchaseItemId === item.id);
                            if (targetIdx >= 0) {
                              updated[targetIdx].receivedQty = Number(e.target.value);
                              setReceiveForm({ ...receiveForm, items: updated });
                            }
                          }}
                          className="w-24 rounded-lg border border-slate-700 bg-[#070d1e] px-2.5 py-1 text-xs text-white outline-none focus:border-cyan-500 font-bold"
                        />
                        <span className="text-slate-400">{item.unit}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Receiving Inspection Notes</label>
                <input
                  type="text"
                  value={receiveForm.notes}
                  onChange={(e) => setReceiveForm({ ...receiveForm, notes: e.target.value })}
                  placeholder="e.g. Quality check passed, stored in cold room"
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setReceiveModal(null)}
                  className="rounded-lg border border-slate-800 px-4 py-2 text-xs text-slate-400 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {submitting && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}
                  <span>Confirm Stock Receipt</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: RECORD PAYMENT */}
      {paymentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0c142b] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-bold text-white">Record PO Payment</h2>
                <p className="text-xs text-slate-400">{paymentModal.poNumber}</p>
              </div>
              <button onClick={() => setPaymentModal(null)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleRecordPayment} className="mt-4 space-y-4">
              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-400">Grand Total:</span>
                  <span className="font-semibold text-white">₹{paymentModal.grandTotal.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Already Paid:</span>
                  <span className="font-semibold text-emerald-400">₹{paymentModal.paidAmount.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Balance Due:</span>
                  <span className="font-bold text-amber-400">
                    ₹{Math.max(0, paymentModal.grandTotal - paymentModal.paidAmount).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Payment Amount (₹)</label>
                <input
                  type="number"
                  step="any"
                  min={1}
                  required
                  value={paymentForm.amount}
                  onChange={(e) => setPaymentForm({ ...paymentForm, amount: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500 font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Payment Method / Note</label>
                <input
                  type="text"
                  value={paymentForm.notes}
                  onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                  placeholder="e.g. Bank Transfer Ref / Cheque No."
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setPaymentModal(null)}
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
                  <span>Record Payment</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: VIEW DETAILS */}
      {detailsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-800 bg-[#0c142b] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-bold text-white">{detailsModal.purchase.poNumber}</h2>
                <p className="text-xs text-slate-400">
                  {detailsModal.purchase.supplierName} • {detailsModal.purchase.branchName}
                </p>
              </div>
              <button onClick={() => setDetailsModal(null)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/30">
                <table className="w-full text-left">
                  <thead className="border-b border-slate-800 bg-slate-900/80 text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Item</th>
                      <th className="px-3 py-2">Ordered</th>
                      <th className="px-3 py-2">Received</th>
                      <th className="px-3 py-2">Rate</th>
                      <th className="px-3 py-2">Tax</th>
                      <th className="px-3 py-2 text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/40">
                    {detailsModal.items.map((item) => (
                      <tr key={item.id}>
                        <td className="px-3 py-2 font-semibold text-white">{item.itemName}</td>
                        <td className="px-3 py-2">{item.orderedQty} {item.unit}</td>
                        <td className="px-3 py-2 font-bold text-emerald-400">
                          {item.receivedQty} {item.unit}
                        </td>
                        <td className="px-3 py-2">₹{item.unitCost.toFixed(2)}</td>
                        <td className="px-3 py-2">{item.taxRate}%</td>
                        <td className="px-3 py-2 text-right font-semibold text-white">
                          ₹{item.lineTotal.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-between items-center bg-slate-900/50 p-3 rounded-xl border border-slate-800">
                <div>
                  <span className="text-slate-400">Status: </span>
                  <span className="font-bold text-cyan-400">{detailsModal.purchase.status}</span>
                </div>
                <div className="text-right">
                  <div className="text-slate-400">Grand Total:</div>
                  <div className="text-base font-extrabold text-emerald-400">
                    ₹{detailsModal.purchase.grandTotal.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

