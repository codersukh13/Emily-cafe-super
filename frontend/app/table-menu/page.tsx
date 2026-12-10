'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, getErrorMessage } from '../../src/api/client';
import {
  CheckCircle2,
  Coffee,
  LoaderCircle,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  UtensilsCrossed,
  X,
} from 'lucide-react';

type PublicMenuItem = {
  id: string;
  name: string;
  description?: string | null;
  price: number | string;
  taxRate?: number | string;
  status?: string;
  isAvailable?: boolean;
  imageUrl?: string | null;
  foodType?: string | null;
};

type PublicCategory = {
  id: string;
  name: string;
  items: PublicMenuItem[];
};

type DisplayItem = {
  id: string;
  name: string;
  description: string | null;
  category: string;
  price: number;
  taxRate: number;
  image: string;
  foodType: string | null;
  isAvailable: boolean;
};

type CartLine = {
  menuItemId: string;
  name: string;
  price: number;
  taxRate: number;
  quantity: number;
  instructions: string;
};

const fallbackMenuImage =
  'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=700&q=85';

function formatRupees(amount: number) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);
}

function TableMenuContent() {
  const searchParams = useSearchParams();
  const restaurantId = searchParams.get('restaurantId') || '';
  const branchId = searchParams.get('branchId') || '';
  const tableId = searchParams.get('tableId') || '';
  const tableName = searchParams.get('table') || '';
  const areaName = searchParams.get('area') || '';

  const [categories, setCategories] = useState<string[]>([]);
  const [items, setItems] = useState<DisplayItem[]>([]);
  const [activeCategory, setActiveCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [orderConfirmation, setOrderConfirmation] = useState<{ orderNumber: string; grandTotal: number } | null>(null);

  useEffect(() => {
    if (!restaurantId) {
      setLoading(false);
      setError('Invalid QR code: Restaurant ID is missing.');
      return;
    }

    let active = true;
    setLoading(true);
    setError('');

    api
      .get<{ categories: PublicCategory[] }>(`/menu/${encodeURIComponent(restaurantId)}`, {
        params: branchId ? { branchId } : undefined,
      })
      .then(({ data }) => {
        if (!active) return;
        const activeCategories = (data.categories ?? []).filter((cat) =>
          (cat.items ?? []).some((item) => item.status !== 'inactive'),
        );
        setCategories(activeCategories.map((c) => c.name));
        setItems(
          activeCategories.flatMap((cat) =>
            (cat.items ?? [])
              .filter((item) => item.status !== 'inactive')
              .map((item) => ({
                id: item.id,
                name: item.name,
                description: item.description ?? null,
                category: cat.name,
                price: Number(item.price),
                taxRate: Number(item.taxRate ?? 0),
                image: item.imageUrl || fallbackMenuImage,
                foodType: item.foodType ?? null,
                isAvailable: item.isAvailable !== false,
              })),
          ),
        );
      })
      .catch((err: unknown) => {
        if (active) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [restaurantId, branchId]);

  const filteredItems = useMemo(
    () =>
      items.filter(
        (item) =>
          (activeCategory === 'All' || item.category === activeCategory) &&
          (item.name.toLowerCase().includes(query.toLowerCase()) ||
            (item.description || '').toLowerCase().includes(query.toLowerCase())),
      ),
    [items, activeCategory, query],
  );

  const getQty = (menuItemId: string) => cart.find((c) => c.menuItemId === menuItemId)?.quantity ?? 0;

  function addOrIncrement(item: DisplayItem) {
    if (!item.isAvailable) return;
    setOrderError('');
    setCart((curr) => {
      const existing = curr.find((c) => c.menuItemId === item.id);
      if (existing) {
        return curr.map((c) => (c.menuItemId === item.id ? { ...c, quantity: Math.min(c.quantity + 1, 20) } : c));
      }
      return [
        ...curr,
        {
          menuItemId: item.id,
          name: item.name,
          price: item.price,
          taxRate: item.taxRate,
          quantity: 1,
          instructions: '',
        },
      ];
    });
  }

  function changeQty(menuItemId: string, delta: number) {
    setCart((curr) =>
      curr
        .map((c) => (c.menuItemId === menuItemId ? { ...c, quantity: Math.min(c.quantity + delta, 20) } : c))
        .filter((c) => c.quantity > 0),
    );
  }

  function updateInstructions(menuItemId: string, instructions: string) {
    setCart((curr) => curr.map((c) => (c.menuItemId === menuItemId ? { ...c, instructions } : c)));
  }

  const cartCount = cart.reduce((sum, c) => sum + c.quantity, 0);
  const cartSubtotal = cart.reduce((sum, c) => sum + Math.round(c.price * c.quantity * 100) / 100, 0);
  const cartTax = cart.reduce((sum, c) => sum + Math.round(c.price * c.quantity * c.taxRate) / 100, 0);
  const cartTotal = Math.round(cartSubtotal + cartTax);

  async function submitOrder() {
    if (!restaurantId || !tableId || cart.length === 0) return;
    setSubmitting(true);
    setOrderError('');
    try {
      const { data } = await api.post<{ orderNumber: string; grandTotal: number }>('/orders/dine-in', {
        restaurantId,
        tableId,
        items: cart.map((c) => ({
          menuItemId: c.menuItemId,
          quantity: c.quantity,
          ...(c.instructions.trim() ? { instructions: c.instructions.trim() } : {}),
        })),
      });
      setOrderConfirmation(data);
      setCart([]);
      setCartOpen(false);
    } catch (err) {
      setOrderError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#FAF7F2] pb-28 text-[#1F1A17] antialiased">
      {/* Clean Dine-In Header */}
      <header className="sticky top-0 z-30 border-b border-[#E8DFD3] bg-[#2B1D14] text-white shadow-sm">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#C26D3A] text-white">
              <Coffee size={18} />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold tracking-tight">Dine-In Digital Menu</h1>
              <p className="truncate text-[11px] text-[#E6D5C8]">
                {tableName ? `Table ${tableName}` : 'Table Order'}
                {areaName ? ` • ${areaName}` : ''}
              </p>
            </div>
          </div>

          {cartCount > 0 && (
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#C26D3A] px-3 py-2 text-xs font-bold text-white shadow-xs"
            >
              <ShoppingBag size={14} />
              <span>{cartCount}</span>
            </button>
          )}
        </div>
      </header>

      <div className="mx-auto max-w-4xl px-4 pt-5">
        {/* Search */}
        <label className="relative block">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8C8279]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search menu items..."
            className="h-11 w-full rounded-xl border border-[#E8DFD3] bg-white pl-10 pr-4 text-sm text-[#1F1A17] placeholder:text-[#9A9087] outline-none focus:border-[#C26D3A]"
          />
        </label>

        {/* Categories */}
        {categories.length > 0 && (
          <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1">
            {['All', ...categories].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`whitespace-nowrap shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition ${
                  activeCategory === cat
                    ? 'bg-[#2B1D14] text-white'
                    : 'border border-[#E8DFD3] bg-white text-[#57534E] hover:border-[#C26D3A]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}

        {/* Menu Items */}
        {loading ? (
          <div className="flex min-h-[260px] items-center justify-center text-sm text-[#78716C]">
            <LoaderCircle size={18} className="mr-2 animate-spin text-[#C26D3A]" /> Loading menu...
          </div>
        ) : error ? (
          <div role="alert" className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
            {error}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-[#E8DFD3] bg-white p-10 text-center">
            <UtensilsCrossed size={28} className="mx-auto text-[#A8A29E]" />
            <p className="mt-3 text-sm font-bold text-[#1F1A17]">No menu items available right now</p>
            <p className="mt-1 text-xs text-[#78716C]">Please check back or ask your server for assistance.</p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {filteredItems.map((item) => {
              const qty = getQty(item.id);
              return (
                <article
                  key={item.id}
                  className="flex gap-3.5 rounded-2xl border border-[#E8DFD3] bg-white p-3.5 shadow-xs"
                >
                  <img
                    src={item.image}
                    alt={item.name}
                    className="size-24 shrink-0 rounded-xl object-cover bg-[#F5EFE7]"
                  />

                  <div className="flex min-w-0 flex-1 flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="text-sm font-bold text-[#1F1A17] leading-snug">{item.name}</h2>
                        {item.foodType && (
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                              item.foodType === 'VEG'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                          >
                            {item.foodType}
                          </span>
                        )}
                      </div>
                      {item.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-[#78716C]">{item.description}</p>
                      )}
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-[#1F1A17]">{formatRupees(item.price)}</span>

                      {!item.isAvailable ? (
                        <span className="rounded-lg bg-stone-100 px-2.5 py-1 text-[11px] font-semibold text-stone-500">
                          Unavailable
                        </span>
                      ) : qty === 0 ? (
                        <button
                          type="button"
                          onClick={() => addOrIncrement(item)}
                          disabled={!tableId}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#C26D3A] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#A8592B] disabled:opacity-50 transition"
                        >
                          <Plus size={14} /> Add
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-2 rounded-xl border border-[#C26D3A] bg-[#FAF7F2] px-2 py-1">
                          <button
                            type="button"
                            onClick={() => changeQty(item.id, -1)}
                            aria-label={`Remove one ${item.name}`}
                            className="flex size-6 items-center justify-center rounded-lg text-[#C26D3A] hover:bg-white"
                          >
                            <Minus size={13} />
                          </button>
                          <span className="min-w-[16px] text-center text-xs font-bold text-[#1F1A17]">{qty}</span>
                          <button
                            type="button"
                            onClick={() => changeQty(item.id, 1)}
                            aria-label={`Add one ${item.name}`}
                            className="flex size-6 items-center justify-center rounded-lg text-[#C26D3A] hover:bg-white"
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Sticky Bottom Cart Bar */}
      {cartCount > 0 && !cartOpen && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E8DFD3] bg-white/95 p-3.5 backdrop-blur-md">
          <div className="mx-auto max-w-4xl">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="flex w-full items-center justify-between rounded-2xl bg-[#2B1D14] px-5 py-3.5 text-sm font-bold text-white shadow-lg hover:bg-[#3F2B1E] transition"
            >
              <span className="flex items-center gap-2">
                <ShoppingBag size={17} />
                {cartCount} {cartCount === 1 ? 'item' : 'items'}
              </span>
              <span>View Order · {formatRupees(cartTotal)} →</span>
            </button>
          </div>
        </div>
      )}

      {/* Cart & Kitchen Order Modal */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
          onClick={() => setCartOpen(false)}
        >
          <section
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 text-[#1F1A17] shadow-2xl sm:rounded-3xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-[#EEE8DF] pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#C26D3A]">
                  {tableName ? `Table ${tableName}` : 'Dine-In Order'}
                  {areaName ? ` • ${areaName}` : ''}
                </p>
                <h2 className="text-xl font-bold">Confirm Your Order</h2>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="rounded-lg p-1.5 text-[#78716C] hover:bg-[#FAF7F2]"
                aria-label="Close order"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {cart.map((item) => (
                <div key={item.menuItemId} className="rounded-xl border border-[#EEE8DF] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">{item.name}</p>
                      <p className="text-xs text-[#78716C]">{formatRupees(item.price)} each</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => changeQty(item.menuItemId, -1)}
                        className="flex size-7 items-center justify-center rounded-lg border border-[#E8DFD3]"
                      >
                        <Minus size={13} />
                      </button>
                      <span className="w-5 text-center text-xs font-bold">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => changeQty(item.menuItemId, 1)}
                        className="flex size-7 items-center justify-center rounded-lg border border-[#E8DFD3]"
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                    <span className="text-sm font-bold">{formatRupees(item.price * item.quantity)}</span>
                  </div>
                  <input
                    type="text"
                    value={item.instructions}
                    onChange={(e) => updateInstructions(item.menuItemId, e.target.value)}
                    placeholder="Optional cooking note (e.g. less spicy)..."
                    className="w-full rounded-lg border border-[#EEE8DF] bg-[#FAF7F2] px-2.5 py-1.5 text-xs outline-none focus:border-[#C26D3A]"
                  />
                </div>
              ))}
            </div>

            {orderError && (
              <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                {orderError}
              </p>
            )}

            <div className="mt-4 space-y-1.5 border-t border-[#EEE8DF] pt-3 text-xs">
              <div className="flex justify-between text-[#78716C]">
                <span>Subtotal</span>
                <span>{formatRupees(cartSubtotal)}</span>
              </div>
              <div className="flex justify-between text-[#78716C]">
                <span>Taxes (GST)</span>
                <span>{formatRupees(cartTax)}</span>
              </div>
              <div className="flex justify-between pt-1 text-base font-extrabold text-[#1F1A17]">
                <span>Total</span>
                <span>{formatRupees(cartTotal)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void submitOrder()}
              disabled={submitting || cart.length === 0 || !tableId}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#C26D3A] py-3.5 text-sm font-bold text-white shadow-md hover:bg-[#A8592B] disabled:opacity-50 transition"
            >
              {submitting ? <LoaderCircle size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
              {submitting ? 'Sending to Kitchen...' : 'Place Order (Send to Kitchen)'}
            </button>
          </section>
        </div>
      )}

      {/* Order Confirmation Toast */}
      {orderConfirmation && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-2xl bg-emerald-700 px-4 py-3.5 text-white shadow-xl"
        >
          <div className="flex items-center gap-3">
            <CheckCircle2 size={22} />
            <div>
              <p className="text-sm font-bold">Order sent to Kitchen! #{orderConfirmation.orderNumber}</p>
              <p className="text-xs text-emerald-100">Total {formatRupees(orderConfirmation.grandTotal)}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOrderConfirmation(null)}
            className="rounded-lg p-1 hover:bg-emerald-600"
            aria-label="Close confirmation"
          >
            <X size={16} />
          </button>
        </div>
      )}
    </main>
  );
}

export default function TableMenuPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#FAF7F2] text-sm text-[#78716C]">
          <LoaderCircle size={18} className="mr-2 animate-spin text-[#C26D3A]" /> Loading menu...
        </div>
      }
    >
      <TableMenuContent />
    </Suspense>
  );
}
