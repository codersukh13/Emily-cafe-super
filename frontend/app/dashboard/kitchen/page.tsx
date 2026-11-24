'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChefHat, Clock, LoaderCircle, RefreshCw, AlertTriangle, CheckCircle, Utensils, Plus, Layers, X } from 'lucide-react';
import { useAuth } from '../../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../../src/api/client';
import { StatusBadge } from '../../../src/components/ui/StatusBadge';

type Branch = { id: string; name: string; role: string };
type KotItem = {
  id: string;
  name: string;
  quantity: number;
  status: string;
  instructions: string | null;
  customizations?: Array<{ name: string; type: string; priceDelta: number }>;
};
type Kot = {
  id: string;
  kotNumber: string;
  kotSequence?: number;
  stationId?: string | null;
  stationName?: string | null;
  stationCode?: string | null;
  orderNumber: string;
  tableNumber: string | null;
  status: string;
  sentAt: string;
  sentBy: string;
  items: KotItem[];
};
type KitchenStation = {
  id: string;
  branchId: string;
  name: string;
  code: string;
  isActive: boolean;
};

const nextStatus: Record<string, string> = {
  New: 'Accepted',
  Accepted: 'Preparing',
  Preparing: 'Ready',
  Ready: 'Completed',
};

function getElapsedInfo(sentAt: string) {
  const elapsedMinutes = Math.max(0, Math.floor((Date.now() - new Date(sentAt).getTime()) / 60000));
  if (elapsedMinutes >= 20) {
    return {
      text: `${elapsedMinutes}m ago (Urgent)`,
      tone: 'border-rose-300 bg-rose-50 text-rose-800 font-bold animate-pulse',
    };
  }
  if (elapsedMinutes >= 10) {
    return {
      text: `${elapsedMinutes}m ago`,
      tone: 'border-amber-300 bg-amber-50 text-amber-800 font-semibold',
    };
  }
  return {
    text: `${elapsedMinutes}m ago`,
    tone: 'border-[#E7E2DA] bg-[#FAF7F2] text-[#78716C]',
  };
}

export default function KitchenPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState('');
  const [stations, setStations] = useState<KitchenStation[]>([]);
  const [selectedStationId, setSelectedStationId] = useState<string>('ALL');
  const [showStationModal, setShowStationModal] = useState(false);
  const [newStationName, setNewStationName] = useState('');
  const [newStationCode, setNewStationCode] = useState('');
  const [stationSaving, setStationSaving] = useState(false);
  const [tickets, setTickets] = useState<Kot[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyItem, setBusyItem] = useState('');
  const [error, setError] = useState('');
  const [currentTime, setCurrentTime] = useState(Date.now());

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (authLoading || !user) return;
    let active = true;
    api
      .get<Branch[]>('/org/branches/accessible')
      .then(({ data }) => {
        if (!active) return;
        const allowed = data.filter((b) =>
          ['OWNER', 'BRANCH_MANAGER', 'WAITER', 'KITCHEN_STAFF'].includes(b.role),
        );
        setBranches(allowed);
        const selected =
          allowed.find((b) => b.id === window.localStorage.getItem('active_branch_id')) ??
          allowed[0];
        if (selected) setBranchId(selected.id);
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, user]);

  const loadStations = useCallback(async () => {
    if (!branchId) {
      setStations([]);
      return;
    }
    try {
      const { data } = await api.get<KitchenStation[]>('/kots/stations', { params: { branchId } });
      setStations(data);
    } catch {
      // station listing optional
    }
  }, [branchId]);

  const loadTickets = useCallback(async () => {
    if (!branchId) {
      setTickets([]);
      return;
    }
    try {
      setError('');
      const params: Record<string, string> = { branchId };
      if (selectedStationId && selectedStationId !== 'ALL') {
        params.stationId = selectedStationId;
      }
      const { data } = await api.get<Kot[]>('/kots', { params });
      setTickets(data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [branchId, selectedStationId]);

  useEffect(() => {
    if (!branchId) return;
    void loadStations();
  }, [branchId, loadStations]);

  useEffect(() => {
    if (!branchId) return;
    setLoading(true);
    void loadTickets();
    const timer = window.setInterval(() => {
      void loadTickets();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [branchId, loadTickets]);

  async function handleCreateStation(e: React.FormEvent) {
    e.preventDefault();
    if (!branchId || !newStationName.trim() || !newStationCode.trim()) return;
    setStationSaving(true);
    setError('');
    try {
      await api.post('/kots/stations', {
        branchId,
        name: newStationName.trim(),
        code: newStationCode.trim().toUpperCase(),
      });
      setNewStationName('');
      setNewStationCode('');
      setShowStationModal(false);
      await loadStations();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setStationSaving(false);
    }
  }

  async function updateItem(itemId: string, status: string) {
    setBusyItem(itemId);
    try {
      await api.patch(`/kots/items/${encodeURIComponent(itemId)}/status`, { status });
      await loadTickets();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyItem('');
    }
  }

  if (authLoading || !user) return null;
  const role = branches.find((b) => b.id === branchId)?.role;
  const canManageStations = role === 'OWNER' || role === 'BRANCH_MANAGER';
  const canCancel = role === 'OWNER' || role === 'BRANCH_MANAGER';
  const visibleTickets = tickets.filter((ticket) => !['Completed', 'Cancelled'].includes(ticket.status));

  return (
    <div className="mx-auto max-w-[1600px] pb-10">
      {/* Header */}
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-lg bg-[#C26D3A]/10 text-[#C26D3A]">
              <ChefHat size={16} />
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[#1F1A17]">Kitchen Display System (KDS)</h1>
          </div>
          <p className="mt-1 text-xs text-[#78716C]">
            Live kitchen order queue with Multi-KOT sequence tracking and Kitchen Station routing.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {branches.length > 1 && (
            <select
              value={branchId}
              onChange={(e) => {
                setBranchId(e.target.value);
                window.localStorage.setItem('active_branch_id', e.target.value);
              }}
              className="min-h-[44px] rounded-xl border border-[#E7E2DA] bg-white px-3 py-2 text-xs font-semibold text-[#1F1A17] shadow-xs outline-none focus:border-[#C26D3A]"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}

          {canManageStations && (
            <button
              type="button"
              onClick={() => setShowStationModal(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#C26D3A]/30 bg-[#FAF7F2] px-3.5 py-2 text-xs font-bold text-[#C26D3A] shadow-xs transition hover:bg-[#C26D3A]/10"
            >
              <Plus size={14} /> Add Station
            </button>
          )}

          <button
            type="button"
            onClick={() => void loadTickets()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E7E2DA] bg-white px-4 py-2.5 text-xs font-semibold text-[#1F1A17] shadow-xs transition hover:bg-[#FAF7F2]"
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </header>

      {/* Station Filter Pills */}
      {stations.length > 0 && (
        <div className="mb-6 flex flex-wrap items-center gap-2 border-b border-[#F2EDE4] pb-3">
          <span className="flex items-center gap-1 text-xs font-semibold text-[#78716C] mr-1">
            <Layers size={14} /> Stations:
          </span>
          <button
            type="button"
            onClick={() => setSelectedStationId('ALL')}
            className={`min-h-[36px] rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
              selectedStationId === 'ALL'
                ? 'bg-[#1F1A17] text-white shadow-xs'
                : 'border border-[#E7E2DA] bg-white text-[#78716C] hover:bg-[#FAF7F2]'
            }`}
          >
            All Stations ({visibleTickets.length})
          </button>
          {stations.map((st) => {
            const countForStation = visibleTickets.filter((t) => t.stationId === st.id).length;
            const isSelected = selectedStationId === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setSelectedStationId(st.id)}
                className={`min-h-[36px] rounded-xl px-3.5 py-1.5 text-xs font-bold transition flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-[#C26D3A] text-white shadow-xs'
                    : 'border border-[#E7E2DA] bg-white text-[#78716C] hover:bg-[#FAF7F2]'
                }`}
              >
                <span>{st.name}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-stone-100 text-stone-600'
                  }`}
                >
                  {countForStation}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {error && (
        <p role="alert" className="mb-5 rounded-xl bg-rose-50 px-4 py-3 text-xs text-rose-800">
          {error}
        </p>
      )}

      {/* Add Kitchen Station Modal */}
      {showStationModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-xl animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-[#F2EDE4]">
              <h2 className="text-base font-bold text-[#1F1A17] flex items-center gap-2">
                <ChefHat size={18} className="text-[#C26D3A]" /> Create Kitchen Station
              </h2>
              <button
                type="button"
                onClick={() => setShowStationModal(false)}
                className="rounded-lg p-1 text-[#78716C] hover:bg-[#FAF7F2]"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateStation} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#1F1A17] mb-1">
                  Station Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Pizza Station, Grill Station, Beverage Station"
                  value={newStationName}
                  onChange={(e) => setNewStationName(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[#E7E2DA] px-3 py-2 text-sm outline-none focus:border-[#C26D3A]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1F1A17] mb-1">
                  Station Code (Unique per Branch) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. PIZZA, GRILL, BAR, MAIN"
                  value={newStationCode}
                  onChange={(e) => setNewStationCode(e.target.value.toUpperCase())}
                  className="w-full min-h-[44px] rounded-xl border border-[#E7E2DA] px-3 py-2 text-sm uppercase font-mono outline-none focus:border-[#C26D3A]"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#F2EDE4]">
                <button
                  type="button"
                  onClick={() => setShowStationModal(false)}
                  className="min-h-[40px] rounded-xl border border-[#E7E2DA] px-4 py-2 text-xs font-semibold text-[#78716C] hover:bg-[#FAF7F2]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={stationSaving}
                  className="min-h-[40px] rounded-xl bg-[#C26D3A] px-5 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#b05f2f] disabled:opacity-50"
                >
                  {stationSaving ? 'Saving…' : 'Save Station'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {!branches.length ? (
        <section className="rounded-2xl border border-dashed border-[#E7E2DA] bg-white px-6 py-14 text-center">
          <ChefHat size={32} className="mx-auto text-[#A8A29E]" />
          <h2 className="mt-3 text-base font-bold text-[#1F1A17]">Kitchen access is not assigned</h2>
          <p className="mt-1 text-xs text-[#78716C]">
            Ask the restaurant owner to assign a kitchen staff, waiter, or branch manager role.
          </p>
        </section>
      ) : loading && visibleTickets.length === 0 ? (
        <div className="flex min-h-[400px] items-center justify-center rounded-2xl border border-[#E7E2DA] bg-white text-xs text-[#78716C]">
          <LoaderCircle className="mr-2 animate-spin text-[#C26D3A]" size={18} /> Loading kitchen tickets…
        </div>
      ) : visibleTickets.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-[#E7E2DA] bg-white px-6 py-16 text-center">
          <CheckCircle size={36} className="mx-auto text-emerald-600" />
          <h2 className="mt-3 text-lg font-bold text-[#1F1A17]">Kitchen queue is clear</h2>
          <p className="mt-1 text-xs text-[#78716C]">
            All tickets are completed! New orders dispatched from POS will appear here instantly.
          </p>
        </section>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visibleTickets.map((ticket) => {
            const elapsed = getElapsedInfo(ticket.sentAt);
            const kotSeq = ticket.kotSequence ?? 1;

            return (
              <article
                key={ticket.id}
                className="flex flex-col justify-between rounded-2xl border border-[#E7E2DA] bg-white shadow-xs transition hover:shadow-md"
              >
                {/* Ticket Header */}
                <div className="border-b border-[#F2EDE4] p-4 bg-[#FAF7F2]/60 rounded-t-2xl">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-lg font-extrabold text-[#1F1A17]">
                          #{ticket.kotNumber}
                        </span>
                        {/* KOT Sequence Badge */}
                        {kotSeq > 1 ? (
                          <span className="rounded-md border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                            KOT #{kotSeq} (Add-on)
                          </span>
                        ) : (
                          <span className="rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                            KOT #1 (Initial)
                          </span>
                        )}
                        <StatusBadge status={ticket.status} />
                      </div>

                      {/* Station Badge if assigned */}
                      {ticket.stationName && (
                        <div className="mt-1.5 flex items-center gap-1">
                          <span className="inline-flex items-center gap-1 rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 text-[11px] font-bold text-purple-800">
                            <Utensils size={10} /> Station: {ticket.stationName}
                          </span>
                        </div>
                      )}

                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#78716C]">
                        <span>Order <strong className="font-mono text-[#1F1A17]">#{ticket.orderNumber}</strong></span>
                        {ticket.tableNumber ? (
                          <span className="rounded-md bg-stone-200/70 px-2 py-0.5 font-bold text-stone-800">
                            Table {ticket.tableNumber}
                          </span>
                        ) : (
                          <span className="rounded-md bg-amber-100 px-2 py-0.5 font-bold text-amber-800">
                            Takeaway / Delivery
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Elapsed Time Badge */}
                    <div className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] shrink-0 ${elapsed.tone}`}>
                      <Clock size={12} />
                      <span>{elapsed.text}</span>
                    </div>
                  </div>

                  <p className="mt-2 text-[10px] text-[#A8A29E]">
                    Sent by {ticket.sentBy} · {new Date(ticket.sentAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>

                {/* Ticket Items List */}
                <div className="flex-1 divide-y divide-[#F2EDE4] p-4">
                  {ticket.items.map((item) => {
                    const isBusy = busyItem === item.id;
                    const next = nextStatus[item.status];

                    return (
                      <div key={item.id} className="py-3 first:pt-0 last:pb-0">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#1F1A17]">
                              <span className="font-mono text-base font-extrabold text-[#C26D3A] mr-1.5">
                                {item.quantity}×
                              </span>
                              {item.name}
                            </p>

                            {/* Customizations / Addons */}
                            {item.customizations && item.customizations.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {item.customizations.map((c, i) => (
                                  <span
                                    key={i}
                                    className="rounded-md bg-[#FAF7F2] border border-[#E7E2DA] px-1.5 py-0.5 text-[10px] font-semibold text-[#78716C]"
                                  >
                                    {c.name}
                                  </span>
                                ))}
                              </div>
                            )}

                            {/* Special Instructions Note */}
                            {item.instructions && (
                              <div className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50/80 px-2 py-1 text-[11px] font-medium text-amber-900">
                                <span className="font-bold">Note:</span> {item.instructions}
                              </div>
                            )}

                            <div className="mt-1">
                              <StatusBadge status={item.status} />
                            </div>
                          </div>

                          {/* 1-Tap Status Transition Buttons */}
                          <div className="flex flex-col items-end gap-1.5 shrink-0">
                            {next && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void updateItem(item.id, next)}
                                className="min-h-[40px] rounded-xl bg-[#C26D3A] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#b05f2f] disabled:opacity-50 active:scale-95"
                              >
                                {isBusy ? 'Saving…' : next}
                              </button>
                            )}

                            {canCancel && ['New', 'Accepted', 'Preparing'].includes(item.status) && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void updateItem(item.id, 'Cancelled')}
                                className="min-h-[34px] rounded-lg border border-[#E7E2DA] px-2.5 py-1 text-[11px] font-medium text-[#78716C] hover:bg-[#FAF7F2] disabled:opacity-50"
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
