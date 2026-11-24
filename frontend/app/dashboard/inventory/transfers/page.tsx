'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  Boxes,
  CheckCircle2,
  Clock,
  LoaderCircle,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../../../src/api/client';

type Branch = {
  id: string;
  restaurantId: string;
  restaurantName: string;
  name: string;
  code: string;
};

type InventoryItem = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
};

type StockTransfer = {
  id: string;
  transferNumber: string;
  sourceBranchId: string;
  sourceBranchName: string;
  destinationBranchId: string;
  destinationBranchName: string;
  status: 'REQUESTED' | 'APPROVED' | 'DISPATCHED' | 'RECEIVED' | 'REJECTED' | 'CANCELLED';
  notes: string | null;
  itemsCount: number;
  totalRequestedQty: number;
  requestedByName: string | null;
  approvedByName: string | null;
  dispatchedByName: string | null;
  receivedByName: string | null;
  createdAt: string;
  updatedAt: string;
};

type TransferDetails = {
  transfer: StockTransfer;
  items: Array<{
    id: string;
    inventoryItemId: string;
    itemName: string;
    sku: string | null;
    unit: string;
    requestedQty: number;
    dispatchedQty: number;
    receivedQty: number;
  }>;
};

export default function StockTransfersPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [branches, setBranches] = useState<Branch[]>([]);
  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [transfers, setTransfers] = useState<StockTransfer[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Modals
  const [createModal, setCreateModal] = useState(false);
  const [detailsModal, setDetailsModal] = useState<TransferDetails | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Create form
  const [createForm, setCreateForm] = useState({
    sourceBranchId: '',
    destinationBranchId: '',
    notes: '',
    items: [{ inventoryItemId: '', requestedQty: 10 }],
  });

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!user) return;
    api.get<Branch[]>('/org/branches/accessible')
      .then(async (res) => {
        setBranches(res.data);
        if (res.data.length > 0) {
          const restId = res.data[0].restaurantId;
          setRestaurantId(restId);
          setCreateForm((prev) => ({
            ...prev,
            sourceBranchId: res.data[0].id,
            destinationBranchId: res.data[1]?.id || res.data[0].id,
          }));

          const itemsRes = await api.get<InventoryItem[]>('/inventory/items', {
            params: { restaurantId: restId },
          });
          setInventoryItems(itemsRes.data);
          if (itemsRes.data[0]) {
            setCreateForm((prev) => ({
              ...prev,
              items: [{ inventoryItemId: itemsRes.data[0].id, requestedQty: 10 }],
            }));
          }
        }
      })
      .catch((err) => setError(getErrorMessage(err)));
  }, [user]);

  const loadTransfers = useCallback(async () => {
    if (!restaurantId) return;
    setLoading(true);
    try {
      const res = await api.get<StockTransfer[]>('/inventory/transfers', {
        params: {
          restaurantId,
          status: statusFilter !== 'ALL' ? statusFilter : undefined,
        },
      });
      setTransfers(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [restaurantId, statusFilter]);

  useEffect(() => {
    if (restaurantId) {
      loadTransfers();
    }
  }, [restaurantId, loadTransfers]);

  async function handleCreateTransfer(e: FormEvent) {
    e.preventDefault();
    if (!restaurantId) return;
    if (createForm.sourceBranchId === createForm.destinationBranchId) {
      setError('Source and destination branches cannot be the same!');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await api.post('/inventory/transfers', {
        restaurantId,
        sourceBranchId: createForm.sourceBranchId,
        destinationBranchId: createForm.destinationBranchId,
        notes: createForm.notes || undefined,
        items: createForm.items.map((i) => ({
          inventoryItemId: i.inventoryItemId,
          requestedQty: Number(i.requestedQty),
        })),
      });
      setSuccess('Stock transfer request created successfully!');
      setCreateModal(false);
      loadTransfers();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApprove(transferId: string) {
    try {
      await api.post(`/inventory/transfers/${transferId}/approve`);
      setSuccess('Transfer approved successfully!');
      loadTransfers();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleDispatch(transferId: string) {
    try {
      await api.post(`/inventory/transfers/${transferId}/dispatch`);
      setSuccess('Transfer dispatched and deducted from source branch inventory!');
      loadTransfers();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleReceive(transferId: string) {
    try {
      await api.post(`/inventory/transfers/${transferId}/receive`);
      setSuccess('Transfer received and added to destination branch inventory!');
      loadTransfers();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleCancelOrReject(transferId: string, action: 'cancel' | 'reject') {
    try {
      await api.post(`/inventory/transfers/${transferId}/${action}`);
      setSuccess(`Transfer ${action}led successfully!`);
      loadTransfers();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function openDetails(transferId: string) {
    try {
      const res = await api.get<TransferDetails>(`/inventory/transfers/${transferId}`);
      setDetailsModal(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  const addLineItem = () => {
    const defaultItemId = inventoryItems[0]?.id || '';
    setCreateForm({
      ...createForm,
      items: [...createForm.items, { inventoryItemId: defaultItemId, requestedQty: 10 }],
    });
  };

  const removeLineItem = (index: number) => {
    if (createForm.items.length <= 1) return;
    setCreateForm({
      ...createForm,
      items: createForm.items.filter((_, idx) => idx !== index),
    });
  };

  const statusBadge = (status: string) => {
    switch (status) {
      case 'RECEIVED':
        return 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20';
      case 'DISPATCHED':
        return 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20';
      case 'APPROVED':
        return 'bg-blue-500/10 text-blue-400 border border-blue-500/20';
      case 'REQUESTED':
        return 'bg-amber-500/10 text-amber-400 border border-amber-500/20';
      default:
        return 'bg-slate-700 text-slate-400';
    }
  };

  return (
    <div className="min-h-screen bg-[#070d1e] text-slate-100 antialiased">
      {/* Top Header */}
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-[#0c142b]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard/inventory"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-300 hover:text-white transition"
              title="Return to Inventory"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="h-5 w-5 text-purple-400" />
                <h1 className="text-base font-bold text-white">Inter-Branch Stock Transfers</h1>
              </div>
              <p className="text-xs text-slate-400">Transfer Raw Materials Between Kitchens & Outlets</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/dashboard/inventory"
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition"
            >
              <Boxes className="h-3.5 w-3.5 text-cyan-400" />
              <span>Stock Ledger</span>
            </Link>
            <button
              onClick={() => setCreateModal(true)}
              className="flex items-center gap-1.5 rounded-xl bg-purple-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 shadow-md shadow-purple-500/20 hover:bg-purple-400 transition"
            >
              <Plus className="h-4 w-4" />
              <span>Request Transfer</span>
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

        {/* Filters */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-1.5">
            {(['ALL', 'REQUESTED', 'APPROVED', 'DISPATCHED', 'RECEIVED'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  statusFilter === st
                    ? 'bg-slate-700 text-white'
                    : 'bg-slate-900 text-slate-400 hover:bg-slate-800'
                }`}
              >
                {st === 'ALL' ? 'All Status' : st}
              </button>
            ))}
          </div>

          <button
            onClick={loadTransfers}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>

        {/* Transfers Table */}
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0e1731] shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="border-b border-slate-800 bg-slate-900/60 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">Transfer Number</th>
                  <th className="px-4 py-3 font-semibold">Source Branch</th>
                  <th className="px-4 py-3 font-semibold">Destination Branch</th>
                  <th className="px-4 py-3 font-semibold">Total Materials</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Created</th>
                  <th className="px-4 py-3 font-semibold text-right">Workflow Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {transfers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-500">
                      No stock transfers found matching the filter.
                    </td>
                  </tr>
                ) : (
                  transfers.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="px-4 py-3.5 font-mono font-bold text-purple-400">{t.transferNumber}</td>
                      <td className="px-4 py-3.5 font-medium text-white">{t.sourceBranchName}</td>
                      <td className="px-4 py-3.5 font-medium text-white">{t.destinationBranchName}</td>
                      <td className="px-4 py-3.5">
                        <span className="font-semibold text-white">{t.itemsCount} Items</span>
                        <span className="text-slate-500"> ({t.totalRequestedQty} units)</span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${statusBadge(t.status)}`}>
                          {t.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-slate-400">
                        {new Date(t.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => openDetails(t.id)}
                            className="rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                          >
                            Details
                          </button>

                          {t.status === 'REQUESTED' && (
                            <button
                              onClick={() => handleApprove(t.id)}
                              className="rounded-lg bg-blue-500/10 border border-blue-500/30 px-2.5 py-1 text-[11px] font-semibold text-blue-400 hover:bg-blue-500 hover:text-slate-950 transition"
                            >
                              Approve
                            </button>
                          )}

                          {(t.status === 'REQUESTED' || t.status === 'APPROVED') && (
                            <button
                              onClick={() => handleDispatch(t.id)}
                              className="rounded-lg bg-cyan-500/10 border border-cyan-500/30 px-2.5 py-1 text-[11px] font-semibold text-cyan-400 hover:bg-cyan-500 hover:text-slate-950 transition"
                            >
                              Dispatch
                            </button>
                          )}

                          {t.status === 'DISPATCHED' && (
                            <button
                              onClick={() => handleReceive(t.id)}
                              className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 text-[11px] font-semibold text-emerald-400 hover:bg-emerald-500 hover:text-slate-950 transition"
                            >
                              Receive
                            </button>
                          )}

                          {t.status !== 'RECEIVED' && t.status !== 'CANCELLED' && t.status !== 'REJECTED' && (
                            <button
                              onClick={() => handleCancelOrReject(t.id, 'cancel')}
                              className="rounded-lg px-2 py-1 text-[11px] font-medium text-red-400 hover:bg-red-500/10"
                            >
                              Cancel
                            </button>
                          )}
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

      {/* MODAL 1: CREATE TRANSFER REQUEST */}
      {createModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-800 bg-[#0c142b] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white">Request Inter-Branch Stock Transfer</h2>
              <button onClick={() => setCreateModal(false)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTransfer} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300">Source Branch (From)</label>
                  <select
                    value={createForm.sourceBranchId}
                    onChange={(e) => setCreateForm({ ...createForm, sourceBranchId: e.target.value })}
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
                  <label className="block text-xs font-medium text-slate-300">Destination Branch (To)</label>
                  <select
                    value={createForm.destinationBranchId}
                    onChange={(e) => setCreateForm({ ...createForm, destinationBranchId: e.target.value })}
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
              </div>

              {/* Items */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Transferred Materials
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

                <div className="space-y-2">
                  {createForm.items.map((item, index) => (
                    <div
                      key={index}
                      className="grid grid-cols-12 gap-2 items-center rounded-xl border border-slate-800 bg-slate-900/40 p-2 text-xs"
                    >
                      <div className="col-span-8">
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

                      <div className="col-span-3">
                        <input
                          type="number"
                          step="any"
                          min={0.1}
                          required
                          placeholder="Qty"
                          value={item.requestedQty}
                          onChange={(e) => {
                            const updated = [...createForm.items];
                            updated[index].requestedQty = Number(e.target.value);
                            setCreateForm({ ...createForm, items: updated });
                          }}
                          className="w-full rounded-lg border border-slate-800 bg-[#070d1e] px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-500 font-bold"
                        />
                      </div>

                      <div className="col-span-1 text-center">
                        <button
                          type="button"
                          onClick={() => removeLineItem(index)}
                          className="text-slate-500 hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Transfer Reason / Notes</label>
                <input
                  type="text"
                  value={createForm.notes}
                  onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })}
                  placeholder="e.g. Stock replenishment for high weekend footfall"
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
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
                  className="flex items-center gap-2 rounded-lg bg-purple-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-purple-400 disabled:opacity-50"
                >
                  {submitting && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}
                  <span>Submit Transfer Request</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: TRANSFER DETAILS */}
      {detailsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-800 bg-[#0c142b] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-bold text-white">{detailsModal.transfer.transferNumber}</h2>
                <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                  <span>{detailsModal.transfer.sourceBranchName}</span>
                  <ArrowRight className="h-3 w-3 text-cyan-400" />
                  <span>{detailsModal.transfer.destinationBranchName}</span>
                </div>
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
                      <th className="px-3 py-2">Requested</th>
                      <th className="px-3 py-2">Dispatched</th>
                      <th className="px-3 py-2">Received</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/40">
                    {detailsModal.items.map((item) => (
                      <tr key={item.id}>
                        <td className="px-3 py-2 font-semibold text-white">{item.itemName}</td>
                        <td className="px-3 py-2">{item.requestedQty} {item.unit}</td>
                        <td className="px-3 py-2 font-medium text-cyan-400">
                          {item.dispatchedQty} {item.unit}
                        </td>
                        <td className="px-3 py-2 font-bold text-emerald-400">
                          {item.receivedQty} {item.unit}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-between items-center bg-slate-900/50 p-3 rounded-xl border border-slate-800">
                <div>
                  <span className="text-slate-400">Current Status: </span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${statusBadge(detailsModal.transfer.status)}`}>
                    {detailsModal.transfer.status}
                  </span>
                </div>
                {detailsModal.transfer.notes && (
                  <div className="text-[11px] text-slate-400 italic">
                    &quot;{detailsModal.transfer.notes}&quot;
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

