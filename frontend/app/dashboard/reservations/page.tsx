'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Calendar,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Filter,
  LoaderCircle,
  Phone,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  Utensils,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../../src/api/client';

type ReservationStatus = 'PENDING' | 'CONFIRMED' | 'SEATED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';

type Reservation = {
  id: string;
  restaurantId: string;
  branchId: string;
  customerId: string | null;
  customerName: string;
  mobile: string;
  tableId: string | null;
  tableNumber: string | null;
  areaName: string | null;
  tableCapacity: number | null;
  reservationAt: string;
  guests: number;
  specialRequest: string | null;
  status: ReservationStatus;
  createdByName: string | null;
  createdAt: string;
};

type BranchTable = {
  id: string;
  tableNumber: string;
  areaName: string;
  capacity: number;
  status: string;
};

const statusStyles: Record<ReservationStatus, { bg: string; text: string; border: string }> = {
  PENDING: { bg: 'bg-amber-50', text: 'text-amber-800', border: 'border-amber-200' },
  CONFIRMED: { bg: 'bg-emerald-50', text: 'text-emerald-800', border: 'border-emerald-200' },
  SEATED: { bg: 'bg-blue-50', text: 'text-blue-800', border: 'border-blue-200' },
  COMPLETED: { bg: 'bg-stone-100', text: 'text-stone-700', border: 'border-stone-200' },
  CANCELLED: { bg: 'bg-red-50', text: 'text-red-800', border: 'border-red-200' },
  NO_SHOW: { bg: 'bg-purple-50', text: 'text-purple-800', border: 'border-purple-200' },
};

export default function ReservationsPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [branchId, setBranchId] = useState<string | null>(null);
  const [branchReady, setBranchReady] = useState(false);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [tables, setTables] = useState<BranchTable[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  // Filters
  const [selectedDate, setSelectedDate] = useState(() => {
    const today = new Date();
    return today.toISOString().slice(0, 10);
  });
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Create Modal
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalForm, setModalForm] = useState({
    customerName: '',
    mobile: '',
    tableId: '',
    reservationDate: new Date().toISOString().slice(0, 10),
    reservationTime: '19:00',
    guests: '2',
    specialRequest: '',
    status: 'CONFIRMED' as ReservationStatus,
  });

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  useEffect(() => {
    if (authLoading || !user) return;
    const stored = window.localStorage.getItem('active_branch_id');
    setBranchId(stored || null);
    setBranchReady(true);
  }, [authLoading, user]);

  const loadTables = useCallback(async (bId: string) => {
    try {
      const res = await api.get('/api/tables', { params: { branchId: bId } });
      setTables(res.data.tables || []);
    } catch {
      // ignore
    }
  }, []);

  const loadReservations = useCallback(async () => {
    if (!branchId) return;
    setLoadingData(true);
    setError('');
    try {
      const params: Record<string, string> = { branchId };
      if (selectedDate) params.date = selectedDate;
      if (statusFilter !== 'ALL') params.status = statusFilter;
      const res = await api.get('/api/reservations', { params });
      setReservations(res.data.items || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoadingData(false);
    }
  }, [branchId, selectedDate, statusFilter]);

  useEffect(() => {
    if (!branchReady || !branchId) return;
    loadTables(branchId);
    loadReservations();
  }, [branchReady, branchId, loadTables, loadReservations]);

  const handleStatusUpdate = async (reservationId: string, newStatus: ReservationStatus) => {
    setActionLoadingId(reservationId);
    setError('');
    try {
      await api.patch(`/api/reservations/${reservationId}`, { status: newStatus });
      setNotice(`Reservation status changed to ${newStatus}`);
      loadReservations();
      setTimeout(() => setNotice(''), 3000);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!branchId) return;
    setSaving(true);
    setError('');
    try {
      const reservationAt = `${modalForm.reservationDate}T${modalForm.reservationTime}:00`;
      await api.post('/api/reservations', {
        branchId,
        customerName: modalForm.customerName.trim(),
        mobile: modalForm.mobile.trim(),
        tableId: modalForm.tableId || null,
        reservationAt,
        guests: parseInt(modalForm.guests, 10),
        specialRequest: modalForm.specialRequest.trim() || null,
        status: modalForm.status,
      });
      setNotice('Reservation booked successfully!');
      setShowModal(false);
      loadReservations();
      setTimeout(() => setNotice(''), 3000);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const counts = {
    all: reservations.length,
    confirmed: reservations.filter((r) => r.status === 'CONFIRMED').length,
    seated: reservations.filter((r) => r.status === 'SEATED').length,
    pending: reservations.filter((r) => r.status === 'PENDING').length,
  };

  return (
    <div className="min-h-screen bg-[#faf8f5] text-stone-800">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-stone-500">
              <Link href="/dashboard" className="inline-flex items-center gap-1 hover:text-stone-800">
                <ArrowLeft size={13} /> Dashboard
              </Link>
              <span>/</span>
              <span>Front Desk</span>
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl">
              Table Reservations
            </h1>
            <p className="mt-1 text-sm text-stone-600">
              Manage dining reservations, allocate tables, and seat guests with live conflict prevention.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => loadReservations()}
              disabled={loadingData}
              className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm font-medium text-stone-700 shadow-xs hover:bg-stone-50"
            >
              <RefreshCw size={15} className={loadingData ? 'animate-spin' : ''} /> Refresh
            </button>
            <button
              onClick={() => {
                setModalForm({
                  customerName: '',
                  mobile: '',
                  tableId: '',
                  reservationDate: selectedDate || new Date().toISOString().slice(0, 10),
                  reservationTime: '19:00',
                  guests: '2',
                  specialRequest: '',
                  status: 'CONFIRMED',
                });
                setShowModal(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-blue-700"
            >
              <Plus size={16} /> New Reservation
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

        {/* Summary Badges */}
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-2xs">
            <span className="text-xs font-semibold uppercase text-stone-400">Total Bookings</span>
            <p className="mt-1 text-xl font-bold text-stone-900">{counts.all}</p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-2xs">
            <span className="text-xs font-semibold uppercase text-emerald-700">Confirmed</span>
            <p className="mt-1 text-xl font-bold text-emerald-800">{counts.confirmed}</p>
          </div>
          <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 shadow-2xs">
            <span className="text-xs font-semibold uppercase text-blue-700">Currently Seated</span>
            <p className="mt-1 text-xl font-bold text-blue-800">{counts.seated}</p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 shadow-2xs">
            <span className="text-xs font-semibold uppercase text-amber-700">Pending</span>
            <p className="mt-1 text-xl font-bold text-amber-800">{counts.pending}</p>
          </div>
        </div>

        {/* Filter Toolbar */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Calendar size={16} className="text-stone-400" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-800 outline-none focus:border-blue-500 focus:bg-white"
              />
              {selectedDate && (
                <button
                  onClick={() => setSelectedDate('')}
                  title="Clear date filter"
                  className="text-xs text-stone-400 hover:text-stone-600"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="h-5 w-px bg-stone-200" />

            <div className="flex items-center gap-1.5 overflow-x-auto">
              {(['ALL', 'PENDING', 'CONFIRMED', 'SEATED', 'COMPLETED', 'CANCELLED'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    statusFilter === st
                      ? 'bg-stone-900 text-white'
                      : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Reservations List */}
        <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
          {loadingData ? (
            <div className="py-16 text-center text-stone-400">
              <LoaderCircle size={22} className="animate-spin mx-auto text-blue-600 mb-2" />
              Loading reservations...
            </div>
          ) : reservations.length === 0 ? (
            <div className="py-16 text-center text-stone-500">
              No reservations found for the selected date and filter.
            </div>
          ) : (
            <div className="divide-y divide-stone-100">
              {reservations.map((res) => {
                const style = statusStyles[res.status] || statusStyles.CONFIRMED;
                const isLoading = actionLoadingId === res.id;
                const timeStr = new Date(res.reservationAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                });
                const dateStr = new Date(res.reservationAt).toLocaleDateString([], {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                });

                return (
                  <div key={res.id} className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between hover:bg-stone-50/60 transition">
                    <div className="flex items-start gap-4">
                      {/* Time pill */}
                      <div className="flex flex-col items-center justify-center rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-center min-w-[72px]">
                        <span className="text-xs font-bold text-stone-900">{timeStr}</span>
                        <span className="text-[10px] text-stone-500">{dateStr}</span>
                      </div>

                      {/* Guest details */}
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-bold text-stone-900">{res.customerName}</h3>
                          <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${style.bg} ${style.text} ${style.border}`}>
                            {res.status}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-stone-500">
                          <span className="flex items-center gap-1 font-mono">
                            <Phone size={11} className="text-stone-400" /> {res.mobile}
                          </span>
                          <span>•</span>
                          <span className="flex items-center gap-1 font-medium text-stone-700">
                            <Users size={12} className="text-stone-400" /> {res.guests} Guests
                          </span>
                          <span>•</span>
                          <span className="font-semibold text-blue-700">
                            {res.tableNumber ? `Table ${res.tableNumber} (${res.areaName || 'General'})` : 'No table assigned'}
                          </span>
                        </div>
                        {res.specialRequest && (
                          <div className="mt-1.5 text-xs text-stone-500 italic bg-stone-50 px-2 py-1 rounded-md">
                            &ldquo;{res.specialRequest}&rdquo;
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Quick status actions */}
                    <div className="flex flex-wrap items-center gap-2 self-end sm:self-center">
                      {isLoading && <LoaderCircle size={16} className="animate-spin text-stone-400" />}

                      {res.status === 'PENDING' && (
                        <button
                          onClick={() => handleStatusUpdate(res.id, 'CONFIRMED')}
                          disabled={isLoading}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white shadow-2xs hover:bg-emerald-700"
                        >
                          Confirm
                        </button>
                      )}

                      {res.status === 'CONFIRMED' && (
                        <button
                          onClick={() => handleStatusUpdate(res.id, 'SEATED')}
                          disabled={isLoading}
                          className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white shadow-2xs hover:bg-blue-700"
                        >
                          Seat Guest
                        </button>
                      )}

                      {res.status === 'SEATED' && (
                        <button
                          onClick={() => handleStatusUpdate(res.id, 'COMPLETED')}
                          disabled={isLoading}
                          className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 shadow-2xs hover:bg-stone-50"
                        >
                          Mark Completed
                        </button>
                      )}

                      {(res.status === 'PENDING' || res.status === 'CONFIRMED') && (
                        <>
                          <button
                            onClick={() => handleStatusUpdate(res.id, 'NO_SHOW')}
                            disabled={isLoading}
                            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
                          >
                            No Show
                          </button>
                          <button
                            onClick={() => handleStatusUpdate(res.id, 'CANCELLED')}
                            disabled={isLoading}
                            className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* New Reservation Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-4">
              <h2 className="text-lg font-bold text-stone-900">New Table Reservation</h2>
              <button onClick={() => setShowModal(false)} className="text-stone-400 hover:text-stone-600">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreate} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-stone-600">
                    Guest Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={modalForm.customerName}
                    onChange={(e) => setModalForm({ ...modalForm, customerName: e.target.value })}
                    placeholder="Guest name"
                    className="mt-1.5 w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-stone-600">
                    Mobile Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={modalForm.mobile}
                    onChange={(e) => setModalForm({ ...modalForm, mobile: e.target.value })}
                    placeholder="Mobile number"
                    className="mt-1.5 w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-stone-600">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={modalForm.reservationDate}
                    onChange={(e) => setModalForm({ ...modalForm, reservationDate: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-stone-600">
                    Time *
                  </label>
                  <input
                    type="time"
                    required
                    value={modalForm.reservationTime}
                    onChange={(e) => setModalForm({ ...modalForm, reservationTime: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-stone-600">
                    Guests *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    required
                    value={modalForm.guests}
                    onChange={(e) => setModalForm({ ...modalForm, guests: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-stone-600">
                  Assign Table (Optional)
                </label>
                <select
                  value={modalForm.tableId}
                  onChange={(e) => setModalForm({ ...modalForm, tableId: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                >
                  <option value="">No table assigned yet</option>
                  {tables.map((t) => (
                    <option key={t.id} value={t.id}>
                      Table {t.tableNumber} • {t.areaName || 'General'} ({t.capacity} seats) - Current: {t.status}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-stone-600">
                  Special Request
                </label>
                <textarea
                  rows={2}
                  value={modalForm.specialRequest}
                  onChange={(e) => setModalForm({ ...modalForm, specialRequest: e.target.value })}
                  placeholder="Window seat, birthday celebration, high chair needed..."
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
                  Confirm Reservation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

