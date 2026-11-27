'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, LoaderCircle, Minus, Plus, QrCode, Send, Smartphone, Utensils } from 'lucide-react';
import { useAuth } from '../../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../../src/api/client';
import { UpiQrCard } from '../../../src/components/UpiQrCard';

type Branch = { id: string; restaurantId: string; name: string; code: string; upiVpa?: string | null; role: string };
type DiningTable = { id: string; tableNumber: string; areaName: string; status: string; openOrderId?: string | null; openOrderNumber?: string | null; runningTotal?: number | null };
type MenuItem = { id: string; name: string; shortCode?: string | null; price: number; isAvailable?: boolean };
type MenuCategory = { id: string; name: string; items: MenuItem[] };

const money = (v: number | string) => '₹' + Number(v || 0).toFixed(2);

export default function CaptainPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [branch, setBranch] = useState<Branch | null>(null);
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [selectedTable, setSelectedTable] = useState<DiningTable | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [showQr, setShowQr] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  useEffect(() => {
    if (authLoading || !user) return;
    api.get<Branch[]>('/org/branches/accessible').then(({ data }) => {
      const saved = window.localStorage.getItem('active_branch_id');
      const eligible = data.filter((b) => ['OWNER', 'BRANCH_MANAGER', 'WAITER', 'CASHIER'].includes(b.role));
      setBranch(eligible.find((b) => b.id === saved) ?? eligible[0] ?? null);
    });
  }, [authLoading, user]);

  const loadData = useCallback(async () => {
    if (!branch) return;
    try {
      const [tRes, mRes] = await Promise.all([
        api.get<{ tables: DiningTable[] }>(`/tables/branches/${encodeURIComponent(branch.id)}/tables`),
        api.get<{ categories: MenuCategory[] }>(`/menu/${encodeURIComponent(branch.restaurantId)}?branchId=${encodeURIComponent(branch.id)}`),
      ]);
      setTables(tRes.data.tables ?? []);
      setCategories(mRes.data.categories ?? []);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [branch]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const allItems = categories.flatMap((c) => c.items);
  const selectedItems = allItems.filter((i) => (quantities[i.id] ?? 0) > 0);
  const cartTotal = selectedItems.reduce((sum, i) => sum + Number(i.price) * quantities[i.id], 0);

  async function handleSendKot() {
    if (!branch || !selectedTable || selectedItems.length === 0) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      let orderId = selectedTable.openOrderId;
      const itemsPayload = selectedItems.map((i) => ({
        menuItemId: i.id,
        quantity: quantities[i.id],
        addonIds: [],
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
      setQuantities({});
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if (authLoading || !user) return null;

  return (
    <div className="mx-auto max-w-lg pb-28">
      <header className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-extrabold text-[#1F1A17] flex items-center gap-2">
            <Smartphone size={18} className="text-[#C26D3A]" /> Captain Table Mode
          </h1>
          <p className="text-[11px] text-[#78716C]">{branch?.name || 'Select branch'}</p>
        </div>
        {selectedTable && (
          <button
            type="button"
            onClick={() => { setSelectedTable(null); setQuantities({}); setShowQr(false); }}
            className="rounded-xl border border-[#E7E2DA] bg-white px-3 py-1.5 text-xs font-bold text-[#1F1A17]"
          >
            All Tables
          </button>
        )}
      </header>

      {error && <div className="mb-3 rounded-xl bg-rose-50 p-3 text-xs text-rose-800">{error}</div>}
      {notice && (
        <div className="mb-3 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-bold text-emerald-900">
          <CheckCircle2 size={16} /> {notice}
        </div>
      )}

      {!selectedTable ? (
        <div className="grid grid-cols-2 gap-3">
          {tables.map((t) => {
            const isOccupied = Boolean(t.openOrderId);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedTable(t)}
                className={`rounded-2xl border-2 p-4 text-left transition active:scale-95 ${
                  isOccupied ? 'border-sky-400 bg-sky-50' : 'border-[#E7E2DA] bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-lg font-black text-[#1F1A17]">T{t.tableNumber}</span>
                  {isOccupied && <span className="font-mono text-xs font-bold text-sky-900">{money(t.runningTotal || 0)}</span>}
                </div>
                <p className="mt-1 text-[11px] font-semibold text-[#78716C]">
                  {isOccupied ? `Running #${t.openOrderNumber}` : `${t.areaName} · Available`}
                </p>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#E7E2DA] bg-white p-4 flex items-center justify-between">
            <div>
              <p className="text-sm font-extrabold text-[#1F1A17]">Table {selectedTable.tableNumber}</p>
              <p className="text-[11px] text-[#78716C]">
                {selectedTable.openOrderId ? `Running Bill: ${money(selectedTable.runningTotal || 0)}` : 'New Order'}
              </p>
            </div>
            {branch?.upiVpa && selectedTable.openOrderId && Number(selectedTable.runningTotal) > 0 && (
              <button
                type="button"
                onClick={() => setShowQr((s) => !s)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white"
              >
                <QrCode size={14} /> {showQr ? 'Hide QR' : 'Show UPI QR'}
              </button>
            )}
          </div>

          {showQr && branch?.upiVpa && selectedTable.openOrderNumber && (
            <UpiQrCard
              upiVpa={branch.upiVpa}
              branchName={branch.name}
              amount={Number(selectedTable.runningTotal || 0)}
              orderNumber={selectedTable.openOrderNumber}
            />
          )}

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search dish or short code..."
            className="min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-white px-3.5 text-xs outline-none focus:border-[#C26D3A]"
          />

          <div className="space-y-2">
            {allItems
              .filter((i) => i.isAvailable !== false && (!search.trim() || i.name.toLowerCase().includes(search.toLowerCase()) || i.shortCode?.toLowerCase().includes(search.toLowerCase())))
              .map((item) => {
                const qty = quantities[item.id] ?? 0;
                return (
                  <div key={item.id} className="flex items-center justify-between rounded-2xl border border-[#E7E2DA] bg-white p-3.5">
                    <div>
                      <p className="text-sm font-bold text-[#1F1A17]">{item.name}</p>
                      <p className="font-mono text-xs font-semibold text-[#C26D3A]">{money(item.price)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {qty > 0 ? (
                        <div className="flex items-center gap-1 rounded-xl border border-[#C26D3A] px-1 py-0.5">
                          <button type="button" onClick={() => setQuantities((q) => ({ ...q, [item.id]: Math.max(0, (q[item.id] ?? 0) - 1) }))} className="p-2 text-[#C26D3A]"><Minus size={14} /></button>
                          <span className="w-6 text-center font-mono text-xs font-bold">{qty}</span>
                          <button type="button" onClick={() => setQuantities((q) => ({ ...q, [item.id]: (q[item.id] ?? 0) + 1 }))} className="p-2 text-[#C26D3A]"><Plus size={14} /></button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setQuantities((q) => ({ ...q, [item.id]: 1 }))}
                          className="rounded-xl bg-[#FAF7F2] px-4 py-2 text-xs font-bold text-[#C26D3A] active:scale-95"
                        >
                          + Add
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {selectedTable && selectedItems.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E7E2DA] bg-white p-4 shadow-xl">
          <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
            <div>
              <p className="text-xs text-[#78716C]">{selectedItems.reduce((s, i) => s + quantities[i.id], 0)} items</p>
              <p className="font-mono text-base font-extrabold text-[#1F1A17]">{money(cartTotal)}</p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSendKot()}
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#C26D3A] px-5 text-xs font-bold text-white shadow-md disabled:opacity-50"
            >
              {saving ? <LoaderCircle className="animate-spin" size={16} /> : <Send size={15} />}
              <span>{saving ? 'Sending…' : 'Fire KOT to Kitchen'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

