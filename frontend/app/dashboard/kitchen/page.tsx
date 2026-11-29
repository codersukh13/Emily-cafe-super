'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChefHat, Clock, LoaderCircle, RefreshCw, AlertTriangle, CheckCircle, Utensils, Plus, Layers, X, Volume2, VolumeX, PanelRightClose, PanelRightOpen, Ban, Radio, LogOut } from 'lucide-react';
import { useAuth } from '../../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../../src/api/client';
import { StatusBadge } from '../../../src/components/ui/StatusBadge';
import { useBranchStream } from '../../../src/lib/useBranchStream';

type Branch = { id: string; restaurantId?: string; name: string; role: string };
type SimpleMenuItem = { id: string; name: string; shortCode?: string | null; isAvailable: boolean; categoryName: string };
type KotItem = {
  id: string;
  name: string;
  quantity: number;
  status: string;
  instructions: string | null;
  voidReason?: string | null;
  customizations?: Array<{ name: string; type: string }>;
};
type Kot = {
  id: string;
  kotNumber: string;
  kotSequence?: number;
  stationId?: string | null;
  stationName?: string | null;
  stationCode?: string | null;
  transferNote?: string | null;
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

const nextStatus: Record<string, { status: string; label: string; style: string }> = {
  New: { status: 'Accepted', label: 'Accept', style: 'bg-[#C26D3A] hover:bg-[#b05f2f] text-white' },
  Accepted: { status: 'Preparing', label: 'Preparing', style: 'bg-sky-600 hover:bg-sky-700 text-white' },
  Preparing: { status: 'Ready', label: 'Ready', style: 'bg-emerald-600 hover:bg-emerald-700 text-white' },
  Ready: { status: 'Completed', label: 'Clear', style: 'bg-stone-700 hover:bg-stone-800 text-white' },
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
  const { user, loading: authLoading, logout } = useAuth();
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
  const [busyKot, setBusyKot] = useState('');
  const [error, setError] = useState('');
  const [currentTime, setCurrentTime] = useState(Date.now());
  const [muted, setMuted] = useState(false);
  const [showAggregated, setShowAggregated] = useState(true);
  const [show86Modal, setShow86Modal] = useState(false);
  const [menuItems86, setMenuItems86] = useState<SimpleMenuItem[]>([]);
  const [search86, setSearch86] = useState('');
  const [toggling86Id, setToggling86Id] = useState('');

  const playChime = useCallback(() => {
    if (muted || typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const playNote = (freq: number, start: number, dur: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.18, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + dur);
      };
      playNote(587.33, now, 0.14);
      playNote(880, now + 0.14, 0.24);
    } catch {
      // ignore audio autoplay restrictions
    }
  }, [muted]);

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

  const loadMenu86 = useCallback(async () => {
    const activeBranch = branches.find((b) => b.id === branchId);
    if (!branchId || !activeBranch?.restaurantId) return;
    try {
      const { data } = await api.get<{ categories: Array<{ name: string; items: Array<{ id: string; name: string; shortCode?: string | null; isAvailable: boolean }> }> }>(
        `/menu/${encodeURIComponent(activeBranch.restaurantId)}?branchId=${encodeURIComponent(branchId)}`,
      );
      setMenuItems86(
        (data.categories ?? []).flatMap((c) =>
          c.items.map((it) => ({
            id: it.id,
            name: it.name,
            shortCode: it.shortCode,
            isAvailable: it.isAvailable !== false,
            categoryName: c.name,
          })),
        ),
      );
    } catch {
      // non-fatal
    }
  }, [branchId, branches]);

  const { connected: sseConnected } = useBranchStream(branchId, (event) => {
    if (event === 'kot.created') {
      playChime();
      void loadTickets();
    } else if (event === 'kot.updated' || event === 'kot.voided' || event === 'order.updated') {
      void loadTickets();
    } else if (event === 'menu.stock_changed') {
      void loadMenu86();
    }
  });

  useEffect(() => {
    if (!branchId) return;
    setLoading(true);
    void loadTickets();
    void loadMenu86();
    // 60s fallback safety sync; primary updates arrive instantly via SSE
    const timer = window.setInterval(() => {
      void loadTickets();
    }, 60000);
    return () => window.clearInterval(timer);
  }, [branchId, loadTickets, loadMenu86]);

  async function toggle86Item(item: SimpleMenuItem) {
    const activeBranch = branches.find((b) => b.id === branchId);
    if (!activeBranch?.restaurantId) return;
    setToggling86Id(item.id);
    try {
      await api.patch(
        `/menu/${encodeURIComponent(activeBranch.restaurantId)}/branches/${encodeURIComponent(branchId)}/items/${encodeURIComponent(item.id)}/availability`,
        { isAvailable: !item.isAvailable },
      );
      await loadMenu86();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setToggling86Id('');
    }
  }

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

  async function acceptAndClearKot(kotId: string) {
    setBusyKot(kotId);
    try {
      await api.patch(`/kots/${encodeURIComponent(kotId)}/accept`);
      await loadTickets();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyKot('');
    }
  }

  if (authLoading || !user) return null;
  const role = branches.find((b) => b.id === branchId)?.role;
  const canManageStations = role === 'OWNER' || role === 'BRANCH_MANAGER';
  const canCancel = role === 'OWNER' || role === 'BRANCH_MANAGER';
  const visibleTickets = tickets.filter((ticket) => !['Completed', 'Cancelled'].includes(ticket.status));

  const aggregatedByStation = useMemo(() => {
    const map = new Map<string, Map<string, number>>();
    for (const t of visibleTickets) {
      const station = t.stationName || 'Main Kitchen';
      if (!map.has(station)) map.set(station, new Map());
      const itemsMap = map.get(station)!;
      for (const it of t.items) {
        if (it.status === 'Cancelled' || it.status === 'Completed') continue;
        itemsMap.set(it.name, (itemsMap.get(it.name) ?? 0) + Number(it.quantity));
      }
    }
    return Array.from(map.entries())
      .map(([station, itemsMap]) => ({
        station,
        items: Array.from(itemsMap.entries()).sort((a, b) => b[1] - a[1]),
      }))
      .filter((g) => g.items.length > 0);
  }, [visibleTickets]);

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

        <div className="flex flex-wrap items-center gap-2.5">
          <span className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-bold ${
            sseConnected ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-amber-300 bg-amber-50 text-amber-800'
          }`}>
            <Radio size={13} className={sseConnected ? 'animate-pulse text-emerald-600' : ''} />
            {sseConnected ? 'LIVE SSE' : 'Connecting…'}
          </span>

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold shadow-xs transition ${
              muted ? 'border-stone-300 bg-stone-100 text-stone-600' : 'border-[#E7E2DA] bg-white text-[#1F1A17] hover:bg-[#FAF7F2]'
            }`}
            title={muted ? 'Unmute KOT chime' : 'Mute KOT chime'}
          >
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} className="text-[#C26D3A]" />}
            <span>{muted ? 'Muted' : 'Chime On'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShow86Modal(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-800 shadow-xs transition hover:bg-rose-100"
          >
            <Ban size={14} /> 86 / Stock ({menuItems86.filter((i) => !i.isAvailable).length})
          </button>

          <button
            type="button"
            onClick={() => setShowAggregated((s) => !s)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E7E2DA] bg-white px-3 py-2 text-xs font-bold text-[#1F1A17] shadow-xs transition hover:bg-[#FAF7F2]"
          >
            {showAggregated ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
            <span>Summary</span>
          </button>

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

          {branches.find((b) => b.id === branchId)?.role === 'KITCHEN_STAFF' && (
            <button
              type="button"
              onClick={async () => { await logout(); router.replace('/login'); }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 shadow-xs transition hover:bg-rose-100"
              title="Sign Out"
            >
              <LogOut size={14} /> Sign Out
            </button>
          )}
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
        <div className={`grid gap-6 ${showAggregated ? 'lg:grid-cols-[minmax(0,1fr)_300px]' : ''}`}>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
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

                      {/* Station Badge & Table Transfer Badge */}
                      {(ticket.stationName || ticket.transferNote) && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {ticket.stationName && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 text-[11px] font-bold text-purple-800">
                              <Utensils size={10} /> Station: {ticket.stationName}
                            </span>
                          )}
                          {ticket.transferNote && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-sky-300 bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-900">
                              {ticket.transferNote}
                            </span>
                          )}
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
                            <p className={`text-sm font-bold ${item.status === 'Cancelled' ? 'line-through text-rose-700' : 'text-[#1F1A17]'}`}>
                              <span className="font-mono text-base font-extrabold text-[#C26D3A] mr-1.5">
                                {item.quantity}×
                              </span>
                              {item.name}
                            </p>

                            {item.status === 'Cancelled' && (
                              <div className="mt-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-800">
                                CANCELLED — Reason: {item.voidReason || 'Voided by POS'}
                              </div>
                            )}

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
                                disabled={isBusy || busyKot === ticket.id}
                                onClick={() => void updateItem(item.id, next.status)}
                                className={`min-h-[42px] min-w-[92px] rounded-xl px-4 py-2 text-xs font-bold shadow-xs transition disabled:opacity-50 active:scale-95 ${next.style}`}
                              >
                                {isBusy ? 'Saving…' : next.label}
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

                {/* Accept & Clear Full KOT Button */}
                <div className="border-t border-[#F2EDE4] p-3.5 bg-[#FAF7F2]/50 rounded-b-2xl">
                  <button
                    type="button"
                    disabled={busyKot === ticket.id}
                    onClick={() => void acceptAndClearKot(ticket.id)}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50 active:scale-98"
                  >
                    <CheckCircle size={15} />
                    {busyKot === ticket.id ? 'Clearing KOT…' : 'Accept & Clear KOT'}
                  </button>
                </div>
              </article>
            );
          })}
          </div>

          {/* Collapsible Aggregated Pending Items Sidebar */}
          {showAggregated && (
            <aside className="rounded-2xl border border-[#E7E2DA] bg-white p-4 shadow-xs h-fit lg:sticky lg:top-6">
              <div className="flex items-center justify-between border-b border-[#F2EDE4] pb-3">
                <h2 className="text-sm font-bold text-[#1F1A17]">Aggregated Pending Items</h2>
                <span className="rounded-full bg-[#C26D3A]/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[#C26D3A]">
                  {visibleTickets.length} KOTs
                </span>
              </div>
              <div className="mt-3 space-y-4">
                {aggregatedByStation.length === 0 ? (
                  <p className="text-xs text-[#78716C]">No pending items.</p>
                ) : (
                  aggregatedByStation.map((group) => (
                    <div key={group.station}>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#78716C] mb-1.5">
                        {group.station}
                      </p>
                      <div className="space-y-1.5">
                        {group.items.map(([name, qty]) => (
                          <div key={name} className="flex items-center justify-between rounded-xl bg-[#FAF7F2] px-3 py-2 text-xs">
                            <span className="font-semibold text-[#1F1A17] truncate pr-2">{name}</span>
                            <span className="font-mono font-extrabold text-[#C26D3A] shrink-0">× {qty}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </aside>
          )}
        </div>
      )}

      {/* 86 / Out of Stock Quick Toggle Modal */}
      {show86Modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#F2EDE4] pb-3">
              <h2 className="text-base font-bold text-[#1F1A17] flex items-center gap-2">
                <Ban size={18} className="text-rose-600" /> 86 / Out-of-Stock Quick Toggle
              </h2>
              <button type="button" onClick={() => setShow86Modal(false)} className="rounded-lg p-1 text-[#78716C] hover:bg-[#FAF7F2]">
                <X size={18} />
              </button>
            </div>
            <p className="mt-2 text-xs text-[#78716C]">
              Mark items Out of Stock in 1 tap. POS terminals update immediately without page reload.
            </p>
            <input
              type="text"
              value={search86}
              onChange={(e) => setSearch86(e.target.value)}
              placeholder="Search dish name or short code..."
              className="mt-3 min-h-[40px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3 text-xs outline-none focus:border-[#C26D3A]"
            />
            <div className="mt-3 max-h-[55vh] space-y-2 overflow-y-auto pr-1">
              {menuItems86
                .filter((it) => {
                  const q = search86.trim().toLowerCase();
                  return !q || it.name.toLowerCase().includes(q) || (it.shortCode && it.shortCode.toLowerCase().includes(q));
                })
                .map((it) => (
                  <div key={it.id} className="flex items-center justify-between rounded-xl border border-[#E7E2DA] px-3.5 py-2.5">
                    <div className="min-w-0 pr-3">
                      <p className={`text-xs font-bold truncate ${it.isAvailable ? 'text-[#1F1A17]' : 'line-through text-rose-700'}`}>
                        {it.shortCode ? `[${it.shortCode}] ` : ''}{it.name}
                      </p>
                      <p className="text-[10px] text-[#78716C]">{it.categoryName}</p>
                    </div>
                    <button
                      type="button"
                      disabled={toggling86Id === it.id}
                      onClick={() => void toggle86Item(it)}
                      className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition disabled:opacity-50 ${
                        it.isAvailable
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-200'
                          : 'bg-rose-600 text-white hover:bg-emerald-600'
                      }`}
                    >
                      {toggling86Id === it.id ? 'Saving…' : it.isAvailable ? 'In Stock (Tap to 86)' : '86’d / Out of Stock'}
                    </button>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
