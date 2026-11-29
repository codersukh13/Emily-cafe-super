'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bell,
  CheckCircle2,
  Clock,
  LoaderCircle,
  LogOut,
  MessageSquarePlus,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Send,
  Smartphone,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { useAuth } from '../../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../../src/api/client';
import { useBranchStream } from '../../../src/lib/useBranchStream';

type Branch = { id: string; restaurantId: string; name: string; code: string; role: string };
type DiningArea = { id: string; name: string };
type DiningTable = {
  id: string;
  areaId?: string;
  areaName: string;
  tableNumber: string;
  capacity: number;
  status: string;
  openOrderId?: string | null;
  openOrderNumber?: string | null;
  itemCount?: number;
  openedAt?: string | null;
  billPrinted?: boolean;
};

type MenuVariant = { id: string; name: string; priceDelta?: number };
type MenuAddonGroup = {
  id: string;
  name: string;
  minSelections: number;
  maxSelections: number;
  addons: Array<{ id: string; name: string; priceDelta?: number }>;
};
type MenuItem = {
  id: string;
  name: string;
  shortCode?: string | null;
  isAvailable?: boolean;
  variants?: MenuVariant[];
  addonGroups?: MenuAddonGroup[];
};
type MenuCategory = { id: string; name: string; items: MenuItem[] };

type CartLine = {
  key: string;
  menuItemId: string;
  name: string;
  variantId?: string;
  variantName?: string;
  addonIds: string[];
  addonNames: string[];
  instructions: string;
  quantity: number;
};

type KotTicket = {
  id: string;
  tableNumber: string | null;
  items: Array<{ id: string; status: string }>;
};

function getElapsedMinutes(openedAt?: string | null): number {
  if (!openedAt) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(openedAt).getTime()) / 60000));
}

export default function CaptainPage() {
  const router = useRouter();
  const { user, loading: authLoading, logout } = useAuth();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branch, setBranch] = useState<Branch | null>(null);

  const [areas, setAreas] = useState<DiningArea[]>([]);
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [activeAreaId, setActiveAreaId] = useState<string>('ALL');
  const [readyTables, setReadyTables] = useState<Set<string>>(new Set());

  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [activeCategoryId, setActiveCategoryId] = useState<string>('ALL');
  const [selectedTable, setSelectedTable] = useState<DiningTable | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [search, setSearch] = useState('');

  // Customization & Special Instructions modal state
  const [customItem, setCustomItem] = useState<MenuItem | null>(null);
  const [editingCartKey, setEditingCartKey] = useState<string | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [specialInstructions, setSpecialInstructions] = useState<string>('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  useEffect(() => {
    if (authLoading || !user) return;
    api.get<Branch[]>('/org/branches/accessible').then(({ data }) => {
      const saved = window.localStorage.getItem('active_branch_id');
      const eligible = data.filter((b) => ['OWNER', 'BRANCH_MANAGER', 'WAITER', 'CASHIER'].includes(b.role));
      setBranches(eligible);
      const matched = eligible.find((b) => b.id === saved) ?? eligible[0] ?? null;
      setBranch(matched);
    }).catch((err) => {
      setError(getErrorMessage(err));
    }).finally(() => setLoading(false));
  }, [authLoading, user]);

  const loadFloorAndKots = useCallback(async () => {
    if (!branch) return;
    try {
      const [floorRes, kotRes] = await Promise.all([
        api.get<{ areas: DiningArea[]; tables: DiningTable[] }>(`/tables/branches/${encodeURIComponent(branch.id)}/floor-state`),
        api.get<KotTicket[]>('/kots', { params: { branchId: branch.id } }).catch(() => ({ data: [] as KotTicket[] })),
      ]);
      setAreas(floorRes.data.areas ?? []);
      const nextTables = floorRes.data.tables ?? [];
      setTables(nextTables);

      const readySet = new Set<string>();
      for (const kot of kotRes.data ?? []) {
        if (kot.tableNumber && kot.items?.some((it) => it.status === 'Ready')) {
          readySet.add(kot.tableNumber);
        }
      }
      setReadyTables(readySet);

      // Keep selectedTable synced with latest floor state
      setSelectedTable((prev) => (prev ? nextTables.find((t) => t.id === prev.id) ?? null : null));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [branch]);

  const loadMenu = useCallback(async () => {
    if (!branch) return;
    try {
      const menuRes = await api.get<{ categories: MenuCategory[] }>(
        `/menu/${encodeURIComponent(branch.restaurantId)}?branchId=${encodeURIComponent(branch.id)}`,
      );
      setCategories(menuRes.data.categories ?? []);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [branch]);

  useEffect(() => {
    void loadFloorAndKots();
    void loadMenu();
  }, [loadFloorAndKots, loadMenu]);

  useBranchStream(branch?.id ?? '', (event) => {
    if (event === 'menu.stock_changed') {
      void loadMenu();
    } else if (['kot.created', 'kot.updated', 'kot.voided', 'order.updated'].includes(event)) {
      void loadFloorAndKots();
    }
  });

  const filteredTables = useMemo(() => {
    if (activeAreaId === 'ALL') return tables;
    return tables.filter((t) => t.areaId === activeAreaId || t.areaName === areas.find((a) => a.id === activeAreaId)?.name);
  }, [tables, activeAreaId, areas]);

  const visibleMenuItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const pool = activeCategoryId === 'ALL'
      ? categories.flatMap((c) => c.items)
      : categories.find((c) => c.id === activeCategoryId)?.items ?? [];
    return pool.filter((item) => {
      if (item.isAvailable === false) return false;
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || (item.shortCode ?? '').toLowerCase().includes(q);
    });
  }, [categories, activeCategoryId, search]);

  const totalCartItems = useMemo(() => cart.reduce((sum, line) => sum + line.quantity, 0), [cart]);

  function openCustomizeModal(item: MenuItem, existingLine?: CartLine) {
    setCustomItem(item);
    setEditingCartKey(existingLine?.key ?? null);
    setSelectedVariantId(existingLine?.variantId ?? item.variants?.[0]?.id ?? '');
    setSelectedAddonIds(existingLine?.addonIds ?? []);
    setSpecialInstructions(existingLine?.instructions ?? '');
  }

  function handleTapMenuItem(item: MenuItem) {
    const hasVariants = (item.variants?.length ?? 0) > 0;
    const hasAddons = (item.addonGroups?.length ?? 0) > 0;
    if (hasVariants || hasAddons) {
      openCustomizeModal(item);
      return;
    }

    const key = `${item.id}::plain`;
    setCart((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) {
        return prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          key,
          menuItemId: item.id,
          name: item.name,
          addonIds: [],
          addonNames: [],
          instructions: '',
          quantity: 1,
        },
      ];
    });
  }

  function handleSaveCustomization() {
    if (!customItem) return;
    const variant = customItem.variants?.find((v) => v.id === selectedVariantId);
    const allAddons = customItem.addonGroups?.flatMap((g) => g.addons) ?? [];
    const sortedAddonIds = [...selectedAddonIds].sort();
    const addonNames = sortedAddonIds
      .map((id) => allAddons.find((a) => a.id === id)?.name)
      .filter((n): n is string => Boolean(n));
    const trimmedNotes = specialInstructions.trim();
    const newKey = `${customItem.id}:${variant?.id ?? ''}:${sortedAddonIds.join(',')}:${trimmedNotes}`;

    setCart((prev) => {
      if (editingCartKey) {
        return prev.map((l) =>
          l.key === editingCartKey
            ? {
                ...l,
                key: newKey,
                variantId: variant?.id,
                variantName: variant?.name,
                addonIds: sortedAddonIds,
                addonNames,
                instructions: trimmedNotes,
              }
            : l,
        );
      }
      const existing = prev.find((l) => l.key === newKey);
      if (existing) {
        return prev.map((l) => (l.key === newKey ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          key: newKey,
          menuItemId: customItem.id,
          name: customItem.name,
          variantId: variant?.id,
          variantName: variant?.name,
          addonIds: sortedAddonIds,
          addonNames,
          instructions: trimmedNotes,
          quantity: 1,
        },
      ];
    });

    setCustomItem(null);
    setEditingCartKey(null);
  }

  function updateCartQty(key: string, delta: number) {
    setCart((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0),
    );
  }

  async function handleSendKot() {
    if (!branch || !selectedTable || cart.length === 0) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      let orderId = selectedTable.openOrderId;
      const itemsPayload = cart.map((line) => ({
        menuItemId: line.menuItemId,
        variantId: line.variantId || undefined,
        addonIds: line.addonIds,
        quantity: line.quantity,
        instructions: line.instructions || undefined,
      }));

      if (orderId) {
        await api.post(`/orders/${encodeURIComponent(orderId)}/items`, { items: itemsPayload });
      } else {
        const { data: created } = await api.post<{ id: string }>('/orders/pos', {
          branchId: branch.id,
          orderType: 'DINE_IN',
          tableId: selectedTable.id,
          items: itemsPayload,
        });
        orderId = created.id;
      }

      const { data: kot } = await api.post<{ kotNumber: string }>(`/kots/orders/${encodeURIComponent(orderId!)}`);
      setNotice(`KOT ${kot.kotNumber} sent to Kitchen for Table ${selectedTable.tableNumber}!`);
      setCart([]);
      void loadFloorAndKots();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if (authLoading || loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF7F2]">
        <LoaderCircle className="animate-spin text-[#C26D3A]" size={26} />
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-screen max-w-3xl bg-[#FAF7F2] px-4 pt-4 pb-32 text-[#1F1A17]">
      {/* Mobile/Tablet Captain Header */}
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E7E2DA] bg-white px-4 py-3 shadow-xs">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-xl bg-[#C26D3A] text-white">
            <Smartphone size={18} />
          </div>
          <div>
            <h1 className="text-base font-extrabold tracking-tight text-[#1F1A17]">Captain Mode</h1>
            <p className="text-[11px] font-medium text-[#78716C]">{branch?.name || 'No branch'}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {branches.length > 1 && (
            <select
              value={branch?.id || ''}
              onChange={(e) => {
                const next = branches.find((b) => b.id === e.target.value) ?? null;
                setBranch(next);
                if (next) window.localStorage.setItem('active_branch_id', next.id);
                setSelectedTable(null);
                setCart([]);
              }}
              className="min-h-[38px] rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-2.5 text-xs font-bold outline-none"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          )}

          {selectedTable && (
            <button
              type="button"
              onClick={() => { setSelectedTable(null); setCart([]); setSearch(''); }}
              className="min-h-[38px] rounded-xl border border-[#E7E2DA] bg-white px-3 text-xs font-bold text-[#1F1A17] active:scale-95"
            >
              All Tables
            </button>
          )}

          <button
            type="button"
            onClick={() => { void loadFloorAndKots(); void loadMenu(); }}
            className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-[#E7E2DA] bg-white px-2.5 text-[#1F1A17] active:scale-95"
            aria-label="Refresh floor"
          >
            <RefreshCw size={15} />
          </button>

          <button
            type="button"
            onClick={async () => { await logout(); router.replace('/login'); }}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-700 active:scale-95"
          >
            <LogOut size={14} /> <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      {error && <div role="alert" className="mb-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">{error}</div>}
      {notice && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-900">
          <CheckCircle2 size={16} className="shrink-0" /> {notice}
        </div>
      )}

      {!selectedTable ? (
        <div className="space-y-4">
          {/* Dining Area Tabs */}
          {areas.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setActiveAreaId('ALL')}
                className={`min-h-[40px] shrink-0 rounded-xl px-4 text-xs font-bold transition ${
                  activeAreaId === 'ALL'
                    ? 'bg-[#1F1A17] text-white shadow-xs'
                    : 'border border-[#E7E2DA] bg-white text-[#78716C]'
                }`}
              >
                All Areas ({tables.length})
              </button>
              {areas.map((area) => (
                <button
                  key={area.id}
                  type="button"
                  onClick={() => setActiveAreaId(area.id)}
                  className={`min-h-[40px] shrink-0 rounded-xl px-4 text-xs font-bold transition ${
                    activeAreaId === area.id
                      ? 'bg-[#C26D3A] text-white shadow-xs'
                      : 'border border-[#E7E2DA] bg-white text-[#78716C]'
                  }`}
                >
                  {area.name}
                </button>
              ))}
            </div>
          )}

          {/* Color-Coded Table Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {filteredTables.map((t) => {
              const isOccupied = Boolean(t.openOrderId);
              const isPrinted = Boolean(t.billPrinted);
              const isCleaning = t.status === 'cleaning';
              const isReady = readyTables.has(t.tableNumber);
              const mins = getElapsedMinutes(t.openedAt);

              let cardClass = 'border-[#E7E2DA] bg-white';
              if (isCleaning) cardClass = 'border-amber-300 bg-amber-50';
              else if (isPrinted) cardClass = 'border-emerald-400 bg-emerald-50';
              else if (isOccupied) cardClass = 'border-sky-400 bg-sky-50';

              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={isCleaning}
                  onClick={() => setSelectedTable(t)}
                  className={`relative rounded-2xl border-2 p-4 text-left shadow-xs transition active:scale-95 disabled:opacity-60 ${cardClass}`}
                >
                  {isReady && (
                    <span className="absolute -top-2 right-2 inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-extrabold text-white shadow-sm animate-pulse">
                      <Bell size={10} /> Ready
                    </span>
                  )}

                  <div className="flex items-center justify-between">
                    <span className="text-xl font-black text-[#1F1A17]">T{t.tableNumber}</span>
                    {isOccupied && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-white/80 px-2 py-0.5 font-mono text-[11px] font-bold text-sky-900">
                        <Clock size={11} /> {mins}m
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 text-[11px] font-semibold text-[#57534E]">
                    {isCleaning
                      ? 'Cleaning'
                      : isPrinted
                        ? `Bill Printed · #${t.openOrderNumber}`
                        : isOccupied
                          ? `Running #${t.openOrderNumber} · ${t.itemCount ?? 0} items`
                          : `${t.areaName} · Available`}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Active Table Banner (No billing/payment/discount controls) */}
          <div className="flex items-center justify-between rounded-2xl border border-[#E7E2DA] bg-white p-4 shadow-xs">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-base font-extrabold text-[#1F1A17]">Table {selectedTable.tableNumber}</p>
                {readyTables.has(selectedTable.tableNumber) && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    <Bell size={10} /> Kitchen Ready
                  </span>
                )}
              </div>
              <p className="text-xs font-medium text-[#78716C]">
                {selectedTable.openOrderId
                  ? `Adding KOT to Running #${selectedTable.openOrderNumber} (${selectedTable.itemCount ?? 0} items)`
                  : 'New Dine-In Table Order'}
              </p>
            </div>
            <Utensils size={20} className="text-[#C26D3A]" />
          </div>

          {/* Search Input */}
          <div className="relative">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search dish name or short code..."
              className="min-h-[46px] w-full rounded-xl border border-[#E7E2DA] bg-white pl-10 pr-10 text-xs font-medium outline-none focus:border-[#C26D3A]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#78716C]"
              >
                <X size={15} />
              </button>
            )}
          </div>

          {/* Category Filter Pills */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setActiveCategoryId('ALL')}
              className={`min-h-[38px] shrink-0 rounded-xl px-3.5 text-xs font-bold transition ${
                activeCategoryId === 'ALL'
                  ? 'bg-[#1F1A17] text-white'
                  : 'border border-[#E7E2DA] bg-white text-[#78716C]'
              }`}
            >
              All Items
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategoryId(cat.id)}
                className={`min-h-[38px] shrink-0 rounded-xl px-3.5 text-xs font-bold transition ${
                  activeCategoryId === cat.id
                    ? 'bg-[#C26D3A] text-white'
                    : 'border border-[#E7E2DA] bg-white text-[#78716C]'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {/* Current KOT Cart Preview */}
          {cart.length > 0 && (
            <div className="rounded-2xl border border-[#C26D3A]/30 bg-white p-3.5 shadow-xs space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#C26D3A]">
                New KOT Items ({totalCartItems})
              </p>
              {cart.map((line) => {
                const menuItem = categories.flatMap((c) => c.items).find((m) => m.id === line.menuItemId);
                return (
                  <div key={line.key} className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF7F2] px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#1F1A17] truncate">
                        {line.name} {line.variantName ? `(${line.variantName})` : ''}
                      </p>
                      {line.addonNames.length > 0 && (
                        <p className="text-[10px] text-[#78716C]">+ {line.addonNames.join(', ')}</p>
                      )}
                      {line.instructions && (
                        <p className="text-[10px] font-semibold text-amber-800">Note: {line.instructions}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {menuItem && (
                        <button
                          type="button"
                          onClick={() => openCustomizeModal(menuItem, line)}
                          className="rounded-lg border border-[#E7E2DA] bg-white p-1.5 text-[#78716C] hover:text-[#C26D3A]"
                          title="Add special instructions"
                        >
                          <MessageSquarePlus size={14} />
                        </button>
                      )}
                      <div className="flex items-center rounded-lg border border-[#E7E2DA] bg-white">
                        <button type="button" onClick={() => updateCartQty(line.key, -1)} className="p-1.5 text-[#C26D3A]">
                          {line.quantity === 1 ? <Trash2 size={13} /> : <Minus size={13} />}
                        </button>
                        <span className="w-6 text-center font-mono text-xs font-bold">{line.quantity}</span>
                        <button type="button" onClick={() => updateCartQty(line.key, 1)} className="p-1.5 text-[#C26D3A]">
                          <Plus size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Menu Items List */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {visibleMenuItems.map((item) => {
              const hasCustom = (item.variants?.length ?? 0) > 0 || (item.addonGroups?.length ?? 0) > 0;
              return (
                <div key={item.id} className="flex items-center justify-between gap-2 rounded-2xl border border-[#E7E2DA] bg-white p-3.5 shadow-xs">
                  <button
                    type="button"
                    onClick={() => handleTapMenuItem(item)}
                    className="min-w-0 flex-1 text-left active:scale-98"
                  >
                    <div className="flex items-center gap-1.5">
                      {item.shortCode && (
                        <span className="rounded-md bg-[#FAF7F2] border border-[#E7E2DA] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#78716C]">
                          {item.shortCode}
                        </span>
                      )}
                      <p className="text-sm font-bold text-[#1F1A17] truncate">{item.name}</p>
                    </div>
                    {hasCustom && (
                      <p className="mt-0.5 text-[10px] font-semibold text-[#C26D3A]">Tap to choose variant / add-ons</p>
                    )}
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openCustomizeModal(item)}
                      className="min-h-[38px] rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] p-2 text-[#78716C] active:scale-95"
                      title="Variants & Special Instructions"
                    >
                      <MessageSquarePlus size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTapMenuItem(item)}
                      className="min-h-[38px] rounded-xl bg-[#C26D3A]/10 px-3.5 text-xs font-bold text-[#C26D3A] active:scale-95"
                    >
                      + Add
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Variants & Special Instructions Modal */}
      {customItem && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-[#E7E2DA] bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#F2EDE4] pb-3">
              <h2 className="text-base font-extrabold text-[#1F1A17]">{customItem.name}</h2>
              <button type="button" onClick={() => setCustomItem(null)} className="rounded-lg p-1.5 text-[#78716C]">
                <X size={18} />
              </button>
            </div>

            {customItem.variants && customItem.variants.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-bold text-[#78716C]">Select Variant</p>
                <div className="flex flex-wrap gap-2">
                  {customItem.variants.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVariantId(v.id)}
                      className={`min-h-[38px] rounded-xl border px-3.5 text-xs font-bold ${
                        selectedVariantId === v.id
                          ? 'border-[#C26D3A] bg-[#C26D3A]/10 text-[#C26D3A]'
                          : 'border-[#E7E2DA] bg-white text-[#1F1A17]'
                      }`}
                    >
                      {v.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {customItem.addonGroups?.map((group) => (
              <div key={group.id}>
                <p className="mb-2 text-xs font-bold text-[#78716C]">{group.name}</p>
                <div className="flex flex-wrap gap-2">
                  {group.addons.map((addon) => {
                    const checked = selectedAddonIds.includes(addon.id);
                    return (
                      <button
                        key={addon.id}
                        type="button"
                        onClick={() =>
                          setSelectedAddonIds((prev) =>
                            checked ? prev.filter((id) => id !== addon.id) : [...prev, addon.id],
                          )
                        }
                        className={`min-h-[38px] rounded-xl border px-3 text-xs font-bold ${
                          checked
                            ? 'border-[#C26D3A] bg-[#C26D3A]/10 text-[#C26D3A]'
                            : 'border-[#E7E2DA] bg-white text-[#1F1A17]'
                        }`}
                      >
                        {addon.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            <div>
              <label className="mb-1.5 block text-xs font-bold text-[#78716C]">
                Special Instructions (Kitchen Note)
              </label>
              <input
                type="text"
                value={specialInstructions}
                onChange={(e) => setSpecialInstructions(e.target.value)}
                placeholder="e.g., Less spicy, no onion, extra ice..."
                className="min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 text-xs outline-none focus:border-[#C26D3A]"
              />
            </div>

            <button
              type="button"
              onClick={handleSaveCustomization}
              className="min-h-[46px] w-full rounded-xl bg-[#C26D3A] text-xs font-bold text-white shadow-md active:scale-98"
            >
              {editingCartKey ? 'Update Item' : 'Add to KOT'}
            </button>
          </div>
        </div>
      )}

      {/* Sticky 1-Tap Send KOT Bar */}
      {selectedTable && cart.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E7E2DA] bg-white p-4 shadow-xl">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#1F1A17]">Table {selectedTable.tableNumber}</p>
              <p className="text-[11px] font-semibold text-[#78716C]">{totalCartItems} items ready for KOT</p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSendKot()}
              className="inline-flex min-h-[48px] flex-1 max-w-xs items-center justify-center gap-2 rounded-xl bg-[#C26D3A] px-5 text-sm font-bold text-white shadow-md disabled:opacity-50 active:scale-98"
            >
              {saving ? <LoaderCircle className="animate-spin" size={18} /> : <Send size={16} />}
              <span>{saving ? 'Sending…' : 'Send KOT'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
