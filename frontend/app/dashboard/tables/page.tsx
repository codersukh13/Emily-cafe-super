'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Layers,
  LoaderCircle,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  TableProperties,
  Trash2,
  Users,
  X,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../../src/api/client';
import { StatusBadge } from '../../../src/components/ui/StatusBadge';
import { ConfirmDialog } from '../../../src/components/ui/ConfirmDialog';

type Area = { id: string; name: string; status: 'active' | 'inactive' };
type TableStatus = 'available' | 'occupied' | 'reserved' | 'out_of_service' | 'cleaning';
type RestaurantTable = {
  id: string;
  restaurantId?: string;
  areaId: string;
  areaName: string;
  tableNumber: string;
  capacity: number;
  status: TableStatus;
};

const statusLabels: Record<TableStatus, string> = {
  available: 'Available',
  occupied: 'Occupied',
  reserved: 'Reserved',
  out_of_service: 'Out of service',
  cleaning: 'Cleaning',
};

const statusTones: Record<TableStatus, string> = {
  available: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  occupied: 'border-rose-200 bg-rose-50 text-rose-800',
  reserved: 'border-amber-200 bg-amber-50 text-amber-800',
  out_of_service: 'border-stone-200 bg-stone-100 text-stone-700',
  cleaning: 'border-sky-200 bg-sky-50 text-sky-800',
};

const emptyForm = { areaId: '', tableNumber: '', capacity: '4' };

export default function TablesPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [branchId, setBranchId] = useState<string | null>(null);
  const [branchReady, setBranchReady] = useState(false);
  const [areas, setAreas] = useState<Area[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tableToDelete, setTableToDelete] = useState<RestaurantTable | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [areaFilter, setAreaFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [qrModal, setQrModal] = useState<{ tableNumber: string; areaName: string; image: string; targetUrl: string } | null>(null);
  const [copiedQr, setCopiedQr] = useState(false);

  const openTableQr = async (table: RestaurantTable) => {
    const restId = table.restaurantId || user?.branches?.find((b) => b.id === branchId)?.restaurantId || '';
    if (!restId) {
      setError('Restaurant ID not found for QR generation.');
      return;
    }
    const targetUrl = `${window.location.origin}/table-menu?restaurantId=${encodeURIComponent(restId)}&branchId=${encodeURIComponent(branchId || '')}&tableId=${encodeURIComponent(table.id)}&table=${encodeURIComponent(table.tableNumber)}&area=${encodeURIComponent(table.areaName)}`;
    const image = await QRCode.toDataURL(targetUrl, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#211c18', light: '#ffffff' },
    });
    setCopiedQr(false);
    setQrModal({ tableNumber: table.tableNumber, areaName: table.areaName, image, targetUrl });
  };

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  useEffect(() => {
    if (authLoading || !user) return;
    const timer = window.setTimeout(() => {
      setBranchId(window.localStorage.getItem('active_branch_id'));
      setBranchReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [authLoading, user]);

  const loadData = useCallback(async () => {
    if (!branchId) return;
    setLoadingData(true);
    setError('');
    try {
      const [areaResponse, tableResponse] = await Promise.all([
        api.get<{ areas: Area[] }>(`/tables/branches/${encodeURIComponent(branchId)}/areas`),
        api.get<{ tables: RestaurantTable[] }>(`/tables/branches/${encodeURIComponent(branchId)}/tables`),
      ]);
      setAreas(areaResponse.data.areas ?? []);
      setTables(tableResponse.data.tables ?? []);
      setForm((current) => ({
        ...current,
        areaId: current.areaId || areaResponse.data.areas?.find((area) => area.status === 'active')?.id || '',
      }));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoadingData(false);
    }
  }, [branchId]);

  useEffect(() => {
    if (!branchReady || !branchId) return;
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [branchReady, branchId, loadData]);

  const filteredTables = useMemo(() => {
    return tables.filter(
      (table) =>
        (areaFilter === 'all' || table.areaId === areaFilter) &&
        (statusFilter === 'all' || table.status === statusFilter),
    );
  }, [tables, areaFilter, statusFilter]);

  const counts = useMemo(
    () =>
      tables.reduce<Record<TableStatus, number>>(
        (result, table) => {
          result[table.status] = (result[table.status] || 0) + 1;
          return result;
        },
        { available: 0, occupied: 0, reserved: 0, out_of_service: 0, cleaning: 0 },
      ),
    [tables],
  );

  function resetForm() {
    setEditingId(null);
    setForm({ ...emptyForm, areaId: areas.find((area) => area.status === 'active')?.id ?? '' });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!branchId) return;
    setSaving(true);
    setError('');
    setNotice('');
    const payload = {
      areaId: form.areaId,
      tableNumber: form.tableNumber.trim(),
      capacity: Number(form.capacity),
    };
    try {
      if (editingId) {
        await api.patch(
          `/tables/branches/${encodeURIComponent(branchId)}/tables/${encodeURIComponent(editingId)}`,
          payload,
        );
        setNotice('Table updated successfully.');
      } else {
        await api.post(`/tables/branches/${encodeURIComponent(branchId)}/tables`, payload);
        setNotice('Table added to floor.');
      }
      resetForm();
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function startEditing(table: RestaurantTable) {
    setEditingId(table.id);
    setForm({ areaId: table.areaId, tableNumber: table.tableNumber, capacity: String(table.capacity) });
    setError('');
    setNotice('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function updateStatus(tableId: string, status: TableStatus) {
    if (!branchId) return;
    setError('');
    setNotice('');
    const previousTables = tables;
    setTables((current) =>
      current.map((table) => (table.id === tableId ? { ...table, status } : table)),
    );
    try {
      await api.patch(
        `/tables/branches/${encodeURIComponent(branchId)}/tables/${encodeURIComponent(tableId)}`,
        { status },
      );
    } catch (err) {
      setTables(previousTables);
      setError(getErrorMessage(err));
    }
  }

  async function confirmDeleteTable() {
    if (!branchId || !tableToDelete) return;
    setDeleting(true);
    setError('');
    setNotice('');
    try {
      await api.delete(
        `/tables/branches/${encodeURIComponent(branchId)}/tables/${encodeURIComponent(tableToDelete.id)}`,
      );
      if (editingId === tableToDelete.id) resetForm();
      setTables((current) => current.filter((item) => item.id !== tableToDelete.id));
      setNotice(`Table ${tableToDelete.tableNumber} deleted.`);
      setTableToDelete(null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  if (authLoading || !branchReady) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-[#78716C]">
        <LoaderCircle className="mr-2 animate-spin text-[#C26D3A]" size={18} /> Loading floor tables...
      </div>
    );
  }
  if (!user) return null;

  if (!branchId) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-[#E7E2DA] bg-white p-8 text-center shadow-xs">
        <TableProperties size={32} className="mx-auto text-[#A8A29E]" />
        <h1 className="mt-4 text-xl font-bold text-[#1F1A17]">Select or add a branch</h1>
        <p className="mt-2 text-xs text-[#78716C]">
          Dining tables belong to a specific branch. Choose a branch from the topbar or create one to set up its floor plan.
        </p>
        <Link
          href="/branch-details"
          className="mt-6 inline-flex rounded-xl bg-[#C26D3A] px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[#b05f2f]"
        >
          Add a branch
        </Link>
      </section>
    );
  }

  const selectableAreas = areas.filter((area) => area.status === 'active' || area.id === form.areaId);
  const effectiveRole = user?.branches?.find((b) => b.id === branchId)?.role || user?.branches?.[0]?.role || user?.role;
  const canManageTables = effectiveRole === 'OWNER' || effectiveRole === 'BRANCH_MANAGER';

  return (
    <div className="mx-auto max-w-[1600px] pb-10">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-lg bg-[#C26D3A]/10 text-[#C26D3A]">
              <TableProperties size={16} />
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[#1F1A17]">Dining Floor Plan & Tables</h1>
          </div>
          <p className="mt-1 text-xs text-[#78716C]">
            Live floor seating map, occupancy status, and capacity management.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/dashboard/tables/qr-code"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#C26D3A]/30 bg-[#C26D3A]/10 px-4 py-2.5 text-xs font-semibold text-[#C26D3A] shadow-xs transition hover:bg-[#C26D3A]/20"
          >
            <QrCode size={14} /> Table QR Codes
          </Link>
          {canManageTables && (
            <Link
              href="/dashboard/tables/areas"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E7E2DA] bg-white px-4 py-2.5 text-xs font-semibold text-[#1F1A17] shadow-xs transition hover:bg-[#FAF7F2]"
            >
              <Layers size={14} className="text-[#C26D3A]" /> Dining Areas
            </Link>
          )}
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loadingData}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E7E2DA] bg-white px-4 py-2.5 text-xs font-semibold text-[#1F1A17] shadow-xs transition hover:bg-[#FAF7F2] disabled:opacity-50"
          >
            <RefreshCw size={14} className={loadingData ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {notice && (
        <div role="status" className="mb-5 flex items-center justify-between rounded-xl bg-emerald-50 px-4 py-3 text-xs text-emerald-800 border border-emerald-200">
          <span className="flex items-center gap-1.5 font-medium"><CheckCircle2 size={14} /> {notice}</span>
          <button type="button" onClick={() => setNotice('')} className="p-1 hover:text-emerald-950"><X size={13} /></button>
        </div>
      )}

      {error && (
        <div role="alert" className="mb-5 flex items-center justify-between rounded-xl bg-rose-50 px-4 py-3 text-xs text-rose-800 border border-rose-200">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="p-1 hover:text-rose-950"><X size={13} /></button>
        </div>
      )}

      {/* Status Counters Strip */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {(['available', 'occupied', 'reserved', 'cleaning', 'out_of_service'] as TableStatus[]).map((status) => (
          <div key={status} className="rounded-2xl border border-[#E7E2DA] bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#78716C]">{statusLabels[status]}</span>
              <span className={`size-2.5 rounded-full ${status === 'available' ? 'bg-emerald-500' : status === 'occupied' ? 'bg-rose-500' : status === 'reserved' ? 'bg-amber-500' : status === 'cleaning' ? 'bg-sky-500' : 'bg-stone-400'}`} />
            </div>
            <p className="mt-2 font-mono text-2xl font-extrabold text-[#1F1A17]">{counts[status] ?? 0}</p>
          </div>
        ))}
      </div>

      {/* Main Grid: Add/Edit Form + Floor Plan */}
      <div className={`grid gap-6 ${canManageTables ? 'xl:grid-cols-[340px_minmax(0,1fr)]' : ''}`}>
        {/* Left Form */}
        {canManageTables && (
        <section className="h-fit rounded-2xl border border-[#E7E2DA] bg-white p-5 shadow-xs">
          <div className="flex items-start justify-between gap-3 border-b border-[#F2EDE4] pb-4">
            <div>
              <h2 className="font-bold text-sm text-[#1F1A17]">{editingId ? 'Edit Table' : 'Add New Table'}</h2>
              <p className="mt-0.5 text-xs text-[#78716C]">Assign to an active area with seating capacity.</p>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg p-1 text-[#78716C] hover:bg-[#FAF7F2]"
              >
                <X size={16} />
              </button>
            )}
          </div>

          {selectableAreas.length === 0 ? (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              <p className="font-semibold">No dining areas configured yet.</p>
              <p className="mt-1">Create an area (e.g. Main Dining, Patio, Bar) before adding tables.</p>
              <Link href="/dashboard/tables/areas" className="mt-2 inline-block font-bold text-[#C26D3A] underline">
                Manage Areas →
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#1F1A17]">Dining Area</label>
                <select
                  required
                  value={form.areaId}
                  onChange={(event) => setForm((current) => ({ ...current, areaId: event.target.value }))}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3 py-2 text-xs font-semibold text-[#1F1A17] outline-none focus:border-[#C26D3A] focus:bg-white"
                >
                  <option value="" disabled>Select area...</option>
                  {selectableAreas.map((area) => (
                    <option key={area.id} value={area.id}>
                      {area.name} {area.status === 'inactive' ? '(inactive)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F1A17]">Table Name / Number</label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  placeholder="e.g. Table 01, Patio 4"
                  value={form.tableNumber}
                  onChange={(event) => setForm((current) => ({ ...current, tableNumber: event.target.value }))}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2 text-xs font-semibold text-[#1F1A17] outline-none focus:border-[#C26D3A] focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F1A17]">Seating Capacity</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  required
                  value={form.capacity}
                  onChange={(event) => setForm((current) => ({ ...current, capacity: event.target.value }))}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2 text-xs font-mono font-semibold text-[#1F1A17] outline-none focus:border-[#C26D3A] focus:bg-white"
                />
              </div>

              <button
                type="submit"
                disabled={saving || !form.areaId || !form.tableNumber.trim()}
                className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#C26D3A] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#b05f2f] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {saving ? (
                  <LoaderCircle size={15} className="animate-spin" />
                ) : editingId ? (
                  <Pencil size={14} />
                ) : (
                  <Plus size={15} />
                )}
                {saving ? 'Saving...' : editingId ? 'Update Table' : 'Add Table'}
              </button>
            </form>
          )}
        </section>
        )}

        {/* Right Floor Plan Section */}
        <section className="rounded-2xl border border-[#E7E2DA] bg-white p-5 shadow-xs">
          {/* Filters Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F2EDE4] pb-4">
            <div>
              <h2 className="font-bold text-sm text-[#1F1A17]">Floor Seating Grid</h2>
              <p className="text-xs text-[#78716C]">
                Showing {filteredTables.length} of {tables.length} tables
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter tables by area"
                value={areaFilter}
                onChange={(event) => setAreaFilter(event.target.value)}
                className="min-h-[38px] rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-[#1F1A17] outline-none focus:border-[#C26D3A]"
              >
                <option value="all">All Dining Areas</option>
                {areas.map((area) => (
                  <option key={area.id} value={area.id}>
                    {area.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter tables by status"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="min-h-[38px] rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-[#1F1A17] outline-none focus:border-[#C26D3A]"
              >
                <option value="all">All Statuses</option>
                {Object.entries(statusLabels).map(([status, label]) => (
                  <option key={status} value={status}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loadingData ? (
            <div className="flex min-h-[300px] items-center justify-center text-xs text-[#78716C]">
              <LoaderCircle size={18} className="mr-2 animate-spin text-[#C26D3A]" /> Loading floor tables...
            </div>
          ) : filteredTables.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E7E2DA] p-12 text-center my-6">
              <TableProperties size={32} className="mx-auto text-[#A8A29E]" />
              <p className="mt-3 text-sm font-bold text-[#1F1A17]">
                {tables.length ? 'No tables match the selected filters' : 'No tables added yet'}
              </p>
              <p className="mt-1 text-xs text-[#78716C]">
                {tables.length ? 'Try choosing a different area or status filter.' : 'Use the form on the left to add your first table.'}
              </p>
            </div>
          ) : (
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredTables.map((table) => (
                <article
                  key={table.id}
                  className="flex flex-col justify-between rounded-2xl border border-[#E7E2DA] bg-white p-4 shadow-xs transition hover:border-[#D6CEBE] hover:shadow-md"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#FAF7F2] text-[#C26D3A]">
                        <TableProperties size={20} />
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate font-mono text-base font-bold text-[#1F1A17]">{table.tableNumber}</h3>
                        <p className="truncate text-[11px] font-medium text-[#78716C]">{table.areaName}</p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void openTableQr(table)}
                        aria-label={`QR Code for ${table.tableNumber}`}
                        title="Generate Table QR"
                        className="rounded-lg p-1.5 text-[#C26D3A] hover:bg-[#C26D3A]/10"
                      >
                        <QrCode size={15} />
                      </button>
                      {canManageTables && (
                        <>
                          <button
                            type="button"
                            onClick={() => startEditing(table)}
                            aria-label={`Edit ${table.tableNumber}`}
                            className="rounded-lg p-1.5 text-[#78716C] hover:bg-[#FAF7F2] hover:text-[#1F1A17]"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setTableToDelete(table)}
                            aria-label={`Delete ${table.tableNumber}`}
                            className="rounded-lg p-1.5 text-[#78716C] hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#F2EDE4] pt-3">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#78716C]">
                      <Users size={13} /> {table.capacity} seats
                    </span>

                    {/* Quick 1-Click Status Dropdown */}
                    <select
                      aria-label={`Status for ${table.tableNumber}`}
                      value={table.status}
                      onChange={(event) => void updateStatus(table.id, event.target.value as TableStatus)}
                      className={`min-h-[32px] rounded-lg border px-2.5 py-1 text-xs font-semibold outline-none transition cursor-pointer ${statusTones[table.status]}`}
                    >
                      {Object.entries(statusLabels).map(([status, label]) => (
                        <option key={status} value={status}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Table QR Code Modal */}
      {qrModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setQrModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-[#E7E2DA] bg-white p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#F2EDE4] pb-3 text-left">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#C26D3A]">{qrModal.areaName}</p>
                <h3 className="text-lg font-bold text-[#1F1A17]">Table {qrModal.tableNumber} QR Menu</h3>
              </div>
              <button
                type="button"
                onClick={() => setQrModal(null)}
                className="rounded-lg p-1.5 text-[#78716C] hover:bg-[#FAF7F2]"
                aria-label="Close QR modal"
              >
                <X size={18} />
              </button>
            </div>

            <img
              src={qrModal.image}
              alt={`QR Code for Table ${qrModal.tableNumber}`}
              className="mx-auto mt-5 size-56 rounded-2xl border border-[#EEE8DF] p-2"
            />
            <p className="mt-2 text-xs text-[#78716C]">
              Scan to open the live menu and place dine-in orders for Table {qrModal.tableNumber}.
            </p>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <a
                href={qrModal.image}
                download={`table-${qrModal.tableNumber.replace(/[^a-z0-9_-]+/gi, '-')}-qr.png`}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2B1D14] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#3F2B1E] transition"
              >
                <Download size={14} /> Download PNG
              </a>
              <a
                href={qrModal.targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3 py-2.5 text-xs font-semibold text-[#1F1A17] hover:border-[#C26D3A] transition"
              >
                <ExternalLink size={14} /> Open Menu
              </a>
            </div>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(qrModal.targetUrl);
                setCopiedQr(true);
              }}
              className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#E7E2DA] px-3 py-2 text-xs font-medium text-[#57534E] hover:bg-[#FAF7F2]"
            >
              <Copy size={13} /> {copiedQr ? 'Menu Link Copied!' : 'Copy Menu Link'}
            </button>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(tableToDelete)}
        title="Delete Dining Table?"
        description={`Are you sure you want to remove table "${tableToDelete?.tableNumber}" from the floor plan? Active orders will lose table association.`}
        confirmLabel="Delete Table"
        cancelLabel="Keep Table"
        tone="danger"
        loading={deleting}
        onClose={() => setTableToDelete(null)}
        onConfirm={() => void confirmDeleteTable()}
      />
    </div>
  );
}
