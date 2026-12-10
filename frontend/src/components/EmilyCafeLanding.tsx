'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { api, getErrorMessage } from '../api/client';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChefHat,
  Clock3,
  Coffee,
  Heart,
  MapPin,
  Menu,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Table2,
  Truck,
  Utensils,
  X,
} from 'lucide-react';

const fallbackCategories = ['All', 'North Indian', 'Burger', 'Pizza', 'Noodle', 'Drink'];

const meals = [
  {
    name: 'Paneer Tikka Masala Bowl',
    category: 'North Indian',
    price: 249,
    image: 'https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=700&q=85',
  },
  {
    name: 'Smoked Cheese Burger',
    category: 'Burger',
    price: 229,
    image: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=700&q=85',
  },
  {
    name: 'Wood-Fired Pepperoni Pizza',
    category: 'Pizza',
    price: 349,
    image: 'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=700&q=85',
  },
  {
    name: 'Chilli Garlic Hakka Noodles',
    category: 'Noodle',
    price: 219,
    image: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=700&q=85',
  },
  {
    name: 'Arrabbiata Penne Pasta',
    category: 'Noodle',
    price: 259,
    image: 'https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?auto=format&fit=crop&w=700&q=85',
  },
  {
    name: 'Crispy Herb Chicken Bites',
    category: 'North Indian',
    price: 279,
    image: 'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?auto=format&fit=crop&w=700&q=85',
  },
  {
    name: 'Classic Spaghetti Bolognese',
    category: 'Noodle',
    price: 289,
    image: 'https://images.unsplash.com/photo-1551892374-ecf8754cf8b0?auto=format&fit=crop&w=700&q=85',
  },
  {
    name: 'Iced Caramel Latte',
    category: 'Drink',
    price: 169,
    image: 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=700&q=85',
  },
];

const fallbackMenuImage =
  'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=700&q=85';

type LiveMeal = { id: string; name: string; category: string; price: number; taxRate: number; image: string };
type DisplayMeal = { id?: string; name: string; category: string; price: number; taxRate?: number; image: string };
type CartLine = { menuItemId: string; name: string; price: number; taxRate: number; quantity: number };

function Logo({ light = false }: { light?: boolean }) {
  return (
    <a href="#home" className="flex items-center gap-2.5 group" aria-label="Emily Cafe home">
      <span className="flex size-10 items-center justify-center rounded-xl bg-[#C26D3A] text-white shadow-sm transition group-hover:scale-105">
        <Coffee size={20} />
      </span>
      <span className={`text-lg font-bold tracking-tight ${light ? 'text-white' : 'text-[#1F1A17]'}`}>
        Emily <span className="text-[#C26D3A]">Cafe</span>
      </span>
    </a>
  );
}

export default function EmilyCafeLanding() {
  const [activeCategory, setActiveCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingDone, setBookingDone] = useState(false);

  const [liveMeals, setLiveMeals] = useState<LiveMeal[] | null>(null);
  const [liveCategories, setLiveCategories] = useState<string[]>([]);
  const [liveMenuLoading, setLiveMenuLoading] = useState(false);
  const [menuError, setMenuError] = useState('');
  const [tableOrder, setTableOrder] = useState(false);
  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const [tableId, setTableId] = useState<string | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [orderConfirmation, setOrderConfirmation] = useState<{ orderNumber: string; grandTotal: number } | null>(null);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const scannedRestaurantId = params.get('restaurantId');
      const scannedTableId = params.get('tableId');
      if (scannedRestaurantId && scannedTableId) {
        window.location.replace(`/table-menu${window.location.search}`);
        return;
      }
      setRestaurantId(scannedRestaurantId);
      setTableId(scannedTableId);
      setTableOrder(Boolean(scannedRestaurantId && scannedTableId));
      if (!scannedRestaurantId) return;

      setLiveMeals([]);
      setLiveMenuLoading(true);
      setMenuError('');
      api
        .get<{
          categories: Array<{
            name: string;
            items: Array<{ id: string; name: string; price: number | string; taxRate?: number | string; status?: string }>;
          }>;
        }>(`/menu/${encodeURIComponent(scannedRestaurantId)}`)
        .then(({ data }) => {
          if (!active) return;
          const availableCategories = (data.categories ?? []).filter((category) =>
            category.items.some((item) => item.status !== 'inactive'),
          );
          setLiveCategories(availableCategories.map((category) => category.name));
          setLiveMeals(
            availableCategories.flatMap((category) =>
              category.items
                .filter((item) => item.status !== 'inactive')
                .map((item) => ({
                  id: item.id,
                  name: item.name,
                  category: category.name,
                  price: Number(item.price),
                  taxRate: Number(item.taxRate ?? 0),
                  image: fallbackMenuImage,
                })),
            ),
          );
        })
        .catch((err: unknown) => {
          if (active) setMenuError(getErrorMessage(err));
        })
        .finally(() => {
          if (active) setLiveMenuLoading(false);
        });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  const shownMeals: DisplayMeal[] = liveMeals ?? meals;
  const categories = liveMeals === null ? fallbackCategories : ['All', ...liveCategories];

  const filteredMeals = useMemo(
    () =>
      shownMeals.filter(
        (meal) =>
          (activeCategory === 'All' || meal.category === activeCategory) &&
          meal.name.toLowerCase().includes(query.toLowerCase()),
      ),
    [shownMeals, activeCategory, query],
  );

  const canOrder = Boolean(tableOrder && restaurantId && tableId && liveMeals !== null);
  const cartCount = cart.reduce((count, item) => count + item.quantity, 0);
  const cartSubtotal = cart.reduce((total, item) => total + Math.round(item.price * item.quantity * 100) / 100, 0);
  const cartTax = cart.reduce((total, item) => total + Math.round(item.price * item.quantity * item.taxRate) / 100, 0);
  const cartTotal = cartSubtotal + cartTax;

  function addToCart(meal: { id?: string; name: string; price: number | string; taxRate?: number }) {
    const menuItemId = meal.id;
    if (!menuItemId || !canOrder) return;
    setOrderError('');
    setCart((current) => {
      const existing = current.find((item) => item.menuItemId === menuItemId);
      if (existing) {
        return current.map((item) =>
          item.menuItemId === menuItemId ? { ...item, quantity: Math.min(item.quantity + 1, 20) } : item,
        );
      }
      return [
        ...current,
        {
          menuItemId,
          name: meal.name,
          price: Number(meal.price),
          taxRate: meal.taxRate ?? 0,
          quantity: 1,
        },
      ];
    });
  }

  function changeCartQuantity(menuItemId: string, delta: number) {
    setCart((current) =>
      current
        .map((item) =>
          item.menuItemId === menuItemId ? { ...item, quantity: Math.min(item.quantity + delta, 20) } : item,
        )
        .filter((item) => item.quantity > 0),
    );
  }

  async function submitDineInOrder() {
    if (!restaurantId || !tableId || cart.length === 0) return;
    setSubmittingOrder(true);
    setOrderError('');
    try {
      const { data } = await api.post<{ orderNumber: string; grandTotal: number }>('/orders/dine-in', {
        restaurantId,
        tableId,
        items: cart.map(({ menuItemId, quantity }) => ({ menuItemId, quantity })),
      });
      setOrderConfirmation(data);
      setCart([]);
      setCartOpen(false);
    } catch (err) {
      setOrderError(getErrorMessage(err));
    } finally {
      setSubmittingOrder(false);
    }
  }

  const formatRupees = (amount: number) =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount);

  return (
    <main className="min-h-screen bg-[#FAF7F2] text-[#1F1A17] antialiased">
      {/* Sticky Header */}
      <header className="sticky top-0 z-40 border-b border-[#E8DFD3] bg-[#FAF7F2]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <Logo />

          <nav className="hidden items-center gap-7 text-sm font-medium text-[#57534E] md:flex" aria-label="Primary navigation">
            <a href="#home" className="text-[#1F1A17] font-semibold hover:text-[#C26D3A] transition">
              Home
            </a>
            <a href="#meals" className="hover:text-[#C26D3A] transition">
              Menu
            </a>
            <a href="#features" className="hover:text-[#C26D3A] transition">
              Features
            </a>
            <button
              type="button"
              onClick={() => {
                setBookingDone(false);
                setBookingOpen(true);
              }}
              className="hover:text-[#C26D3A] transition"
            >
              Book Table
            </button>
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            {canOrder && (
              <button
                type="button"
                onClick={() => setCartOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-[#E8DFD3] bg-white px-3.5 py-2 text-xs font-semibold text-[#1F1A17] hover:border-[#C26D3A] transition"
              >
                <ShoppingBag size={15} className="text-[#C26D3A]" />
                <span>Cart ({cartCount})</span>
              </button>
            )}
            <Link
              href="/login"
              className="rounded-xl border border-[#E8DFD3] bg-white px-4 py-2 text-xs font-semibold text-[#1F1A17] hover:border-[#C26D3A] hover:text-[#C26D3A] transition"
            >
              Login
            </Link>
            <Link
              href="/register-restaurant"
              className="rounded-xl bg-[#2B1D14] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#3F2B1E] transition"
            >
              Register Cafe
            </Link>
          </div>

          <button
            type="button"
            className="flex size-10 items-center justify-center rounded-xl border border-[#E8DFD3] bg-white text-[#1F1A17] md:hidden"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle menu"
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <nav className="border-t border-[#E8DFD3] bg-white px-4 py-4 space-y-2 md:hidden" aria-label="Mobile navigation">
            <a href="#home" onClick={() => setMobileOpen(false)} className="block rounded-xl px-3 py-2.5 text-sm font-semibold text-[#1F1A17] hover:bg-[#FAF7F2]">
              Home
            </a>
            <a href="#meals" onClick={() => setMobileOpen(false)} className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#57534E] hover:bg-[#FAF7F2]">
              Menu
            </a>
            <a href="#features" onClick={() => setMobileOpen(false)} className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#57534E] hover:bg-[#FAF7F2]">
              Features
            </a>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                setBookingDone(false);
                setBookingOpen(true);
              }}
              className="block w-full text-left rounded-xl px-3 py-2.5 text-sm font-medium text-[#57534E] hover:bg-[#FAF7F2]"
            >
              Book a Table
            </button>
            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[#EEE8DF]">
              <Link
                href="/login"
                onClick={() => setMobileOpen(false)}
                className="flex items-center justify-center rounded-xl border border-[#E8DFD3] bg-[#FAF7F2] py-2.5 text-xs font-semibold text-[#1F1A17]"
              >
                Login
              </Link>
              <Link
                href="/register-restaurant"
                onClick={() => setMobileOpen(false)}
                className="flex items-center justify-center rounded-xl bg-[#2B1D14] py-2.5 text-xs font-semibold text-white"
              >
                Register Cafe
              </Link>
            </div>
          </nav>
        )}
      </header>

      {/* Hero Section */}
      <section id="home" className="mx-auto max-w-7xl px-4 pt-8 pb-14 sm:px-6 sm:pt-12 lg:px-8 lg:py-16">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#C26D3A]/25 bg-[#C26D3A]/10 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-[#C26D3A]">
              <Sparkles size={14} />
              <span>Good Food, Smart Cafe OS</span>
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-[#1F1A17] sm:text-5xl lg:text-[54px] lg:leading-[1.08]">
              Freshly crafted meals &amp;{' '}
              <span className="text-[#C26D3A] italic font-serif">effortless</span>{' '}
              dining.
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-[#625A53] sm:text-base">
              From warm cafe classics to seamless table QR ordering, Captain Mode, Kitchen KDS, and GST POS billing — everything your restaurant needs in one fast, reliable platform.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="#meals"
                className="inline-flex items-center gap-2 rounded-2xl bg-[#C26D3A] px-6 py-3.5 text-sm font-semibold text-white shadow-md shadow-[#C26D3A]/20 hover:bg-[#A8592B] transition"
              >
                <span>Explore Menu</span>
                <ArrowRight size={16} />
              </a>
              <Link
                href="/register-restaurant"
                className="inline-flex items-center gap-2 rounded-2xl border border-[#D9CFC2] bg-white px-6 py-3.5 text-sm font-semibold text-[#1F1A17] hover:border-[#2B1D14] transition"
              >
                <span>Register Your Cafe</span>
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-4 border-t border-[#E8DFD3] pt-6 max-w-md">
              <div>
                <p className="text-xl font-extrabold text-[#1F1A17] sm:text-2xl">4.9/5</p>
                <p className="text-xs text-[#78716C]">Guest rating</p>
              </div>
              <div>
                <p className="text-xl font-extrabold text-[#1F1A17] sm:text-2xl">20 min</p>
                <p className="text-xs text-[#78716C]">Avg. prep &amp; serve</p>
              </div>
              <div>
                <p className="text-xl font-extrabold text-[#1F1A17] sm:text-2xl">100%</p>
                <p className="text-xs text-[#78716C]">Freshly made</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative mx-auto max-w-lg lg:max-w-none">
              <div className="overflow-hidden rounded-3xl border border-[#E8DFD3] bg-white p-2.5 shadow-xl">
                <img
                  src="https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1100&q=90"
                  alt="Signature freshly plated dishes at Emily Cafe"
                  className="h-64 w-full rounded-2xl object-cover sm:h-80 lg:h-[420px]"
                />
              </div>

              <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-[#E8DFD3] bg-white px-4 py-3 shadow-lg sm:absolute sm:-bottom-5 sm:left-5 sm:mt-0">
                <div className="flex items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
                    <Star fill="currentColor" size={18} />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-[#1F1A17]">Chef&apos;s Special Bowl</p>
                    <p className="text-[11px] text-[#78716C]">Prepared fresh on order</p>
                  </div>
                </div>
                <span className="rounded-lg bg-[#FAF7F2] px-2.5 py-1 text-xs font-bold text-[#C26D3A]">
                  {formatRupees(249)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="border-y border-[#E8DFD3] bg-white py-14 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-[#C26D3A]">Why Emily Cafe</p>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-[#1F1A17] sm:text-4xl">
              Made for your <span className="italic font-serif text-[#C26D3A]">good days.</span>
            </h2>
            <p className="mt-2.5 text-sm text-[#625A53]">
              Whether you&apos;re dining in, ordering from a table QR, or running a multi-branch cafe.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
            <article className="flex flex-col justify-between rounded-2xl border border-[#E8DFD3] bg-[#FAF7F2] p-6 transition hover:border-[#C26D3A]/50 hover:shadow-md">
              <div>
                <div className="flex size-12 items-center justify-center rounded-xl bg-[#C26D3A]/15 text-[#C26D3A]">
                  <Truck size={22} />
                </div>
                <h3 className="mt-4 text-lg font-bold text-[#1F1A17]">Fast Dine-In &amp; Delivery</h3>
                <p className="mt-1.5 text-sm text-[#625A53]">
                  Hot, fresh food delivered quickly with live Zomato &amp; Swiggy order sync.
                </p>
              </div>
              <a href="#meals" className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-[#C26D3A] hover:underline">
                Browse Menu <ArrowRight size={14} />
              </a>
            </article>

            <article className="flex flex-col justify-between rounded-2xl border border-[#E8DFD3] bg-[#FAF7F2] p-6 transition hover:border-[#C26D3A]/50 hover:shadow-md">
              <div>
                <div className="flex size-12 items-center justify-center rounded-xl bg-[#C26D3A]/15 text-[#C26D3A]">
                  <ChefHat size={22} />
                </div>
                <h3 className="mt-4 text-lg font-bold text-[#1F1A17]">Captain Mode &amp; Live KDS</h3>
                <p className="mt-1.5 text-sm text-[#625A53]">
                  Waiters fire KOTs straight from mobile while the kitchen tracks every dish live.
                </p>
              </div>
              <Link href="/login" className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-[#C26D3A] hover:underline">
                Staff Sign In <ArrowRight size={14} />
              </Link>
            </article>

            <article className="flex flex-col justify-between rounded-2xl border border-[#E8DFD3] bg-[#FAF7F2] p-6 transition hover:border-[#C26D3A]/50 hover:shadow-md">
              <div>
                <div className="flex size-12 items-center justify-center rounded-xl bg-[#C26D3A]/15 text-[#C26D3A]">
                  <Table2 size={22} />
                </div>
                <h3 className="mt-4 text-lg font-bold text-[#1F1A17]">Book a Table</h3>
                <p className="mt-1.5 text-sm text-[#625A53]">
                  Reserve your favorite table ahead of time and make every evening effortless.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBookingDone(false);
                  setBookingOpen(true);
                }}
                className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-[#C26D3A] hover:underline"
              >
                Reserve now <ArrowRight size={14} />
              </button>
            </article>
          </div>
        </div>
      </section>

      {/* Menu Section */}
      <section id="meals" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
        {tableOrder && (
          <div role="status" className="mb-6 rounded-2xl border border-blue-200 bg-blue-50 px-5 py-3.5 text-sm font-medium text-blue-800">
            You&apos;re viewing the live menu for your table. Tap <strong>+</strong> on any item to place a dine-in order.
          </div>
        )}

        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[#C26D3A]">Our Menu</p>
            <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-[#1F1A17] sm:text-4xl">
              Meals made with <span className="italic font-serif text-[#C26D3A]">heart.</span>
            </h2>
          </div>

          <label className="relative w-full sm:w-72">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8C8279]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search dishes..."
              className="h-11 w-full rounded-xl border border-[#E8DFD3] bg-white pl-10 pr-4 text-sm text-[#1F1A17] placeholder:text-[#9A9087] outline-none focus:border-[#C26D3A]"
            />
          </label>
        </div>

        {/* Category Pills */}
        {categories.length > 1 && (
          <div className="mt-6 flex items-center gap-2 overflow-x-auto pb-2" role="tablist">
            {categories.map((category) => (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={activeCategory === category}
                onClick={() => setActiveCategory(category)}
                className={`whitespace-nowrap shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition ${
                  activeCategory === category
                    ? 'bg-[#2B1D14] text-white shadow-xs'
                    : 'border border-[#E8DFD3] bg-white text-[#57534E] hover:border-[#C26D3A]'
                }`}
              >
                {category}
              </button>
            ))}
          </div>
        )}

        {liveMenuLoading && <p className="py-10 text-center text-sm text-[#78716C]" role="status">Loading the current menu...</p>}
        {menuError && <p className="py-6 text-center text-sm text-red-600" role="alert">The live menu could not be loaded: {menuError}</p>}
        {!liveMenuLoading && liveMeals !== null && liveMeals.length === 0 && !menuError && (
          <p className="py-10 text-center text-sm text-[#78716C]">There are no active menu items yet.</p>
        )}

        {/* Meal Cards Grid */}
        <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {filteredMeals.map((meal) => (
            <article
              key={meal.id ?? meal.name}
              className="group overflow-hidden rounded-2xl border border-[#E8DFD3] bg-white shadow-xs transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="relative h-48 overflow-hidden bg-[#F5EFE7]">
                <img
                  src={meal.image}
                  alt={meal.name}
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
                {canOrder && meal.id ? (
                  <button
                    type="button"
                    aria-label={`Add ${meal.name} to your order`}
                    onClick={() => addToCart(meal)}
                    className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-full bg-[#C26D3A] text-white shadow-md hover:bg-[#A8592B] transition"
                  >
                    <Plus size={17} />
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-label={`Save ${meal.name}`}
                    className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-full bg-white/90 text-[#57534E] shadow-sm hover:text-[#C26D3A] transition"
                  >
                    <Heart size={16} />
                  </button>
                )}
              </div>

              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-[#1F1A17]">{meal.name}</h3>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-[#78716C]">
                      <MapPin size={12} className="text-[#C26D3A]" />
                      <span>Emily Cafe</span>
                    </p>
                  </div>
                  <strong className="shrink-0 text-sm font-extrabold text-[#1F1A17]">
                    {formatRupees(Number(meal.price))}
                  </strong>
                </div>

                <div className="mt-3 flex items-center gap-1.5 text-xs text-[#78716C]">
                  <span className="text-amber-500">★★★★★</span>
                  <span>4.9 · 156 reviews</span>
                </div>
              </div>
            </article>
          ))}
        </div>

        {!liveMenuLoading && filteredMeals.length === 0 && (liveMeals === null || liveMeals.length > 0) && !menuError && (
          <p className="py-10 text-center text-sm text-[#78716C]">No dishes found. Try another search.</p>
        )}
      </section>

      {/* Floating Cart Button for QR Table Ordering */}
      {canOrder && cartCount > 0 && !cartOpen && (
        <button
          type="button"
          onClick={() => setCartOpen(true)}
          className="fixed bottom-5 left-1/2 z-40 inline-flex -translate-x-1/2 items-center gap-3 rounded-full bg-[#2B1D14] px-5 py-3.5 text-sm font-semibold text-white shadow-xl transition hover:bg-[#3F2B1E]"
        >
          <ShoppingBag size={17} /> {cartCount} {cartCount === 1 ? 'item' : 'items'} · {formatRupees(cartTotal)}
        </button>
      )}

      {/* Cart Modal */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 sm:items-center sm:p-5"
          role="presentation"
          onClick={() => setCartOpen(false)}
        >
          <section
            className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 text-[#1F1A17] shadow-2xl sm:rounded-3xl sm:p-7"
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-[#C26D3A]">Dine In</p>
                <h2 id="order-title" className="mt-1 text-2xl font-bold">Your order</h2>
                <p className="mt-1 text-xs text-[#78716C]">Your table has been included with this order.</p>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label="Close order"
                className="rounded-full p-2 text-[#78716C] hover:bg-[#FAF7F2]"
              >
                <X size={19} />
              </button>
            </div>

            <div className="mt-6 space-y-3">
              {cart.map((item) => (
                <div key={item.menuItemId} className="flex items-center justify-between gap-4 rounded-xl border border-[#EEE8DF] p-3.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{item.name}</p>
                    <p className="mt-1 text-xs text-[#78716C]">{formatRupees(item.price)} each</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => changeCartQuantity(item.menuItemId, -1)}
                      aria-label={`Remove one ${item.name}`}
                      className="flex size-8 items-center justify-center rounded-full border border-[#E8DFD3] text-[#57534E] hover:bg-[#FAF7F2]"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="w-5 text-center text-sm font-semibold">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => changeCartQuantity(item.menuItemId, 1)}
                      aria-label={`Add one ${item.name}`}
                      disabled={item.quantity >= 20}
                      className="flex size-8 items-center justify-center rounded-full border border-[#E8DFD3] text-[#57534E] hover:bg-[#FAF7F2] disabled:opacity-40"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                  <strong className="shrink-0 text-sm">{formatRupees(item.price * item.quantity)}</strong>
                </div>
              ))}
            </div>

            {orderError && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3.5 py-3 text-sm text-red-700">{orderError}</p>}

            <div className="mt-5 space-y-2 border-t border-[#EEE8DF] pt-4 text-sm">
              <div className="flex justify-between text-[#78716C]">
                <span>Subtotal</span>
                <span>{formatRupees(cartSubtotal)}</span>
              </div>
              <div className="flex justify-between text-[#78716C]">
                <span>Tax</span>
                <span>{formatRupees(cartTax)}</span>
              </div>
              <div className="flex justify-between pt-1 text-base font-bold">
                <span>Total</span>
                <span>{formatRupees(cartTotal)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void submitDineInOrder()}
              disabled={submittingOrder || cart.length === 0}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#C26D3A] px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-[#A8592B] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submittingOrder ? (
                <span className="size-4 animate-spin rounded-full border-2 border-white/50 border-t-white" />
              ) : (
                <CheckCircle2 size={17} />
              )}
              {submittingOrder ? 'Sending order...' : 'Place dine-in order'}
            </button>
            <p className="mt-3 text-center text-[11px] text-[#78716C]">Your order will be saved to the restaurant&apos;s order list.</p>
          </section>
        </div>
      )}

      {orderConfirmation && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 items-center justify-between gap-4 rounded-2xl bg-emerald-700 px-4 py-3.5 text-white shadow-xl"
        >
          <div className="flex items-center gap-3">
            <CheckCircle2 size={21} />
            <div>
              <p className="text-sm font-semibold">Order sent · {orderConfirmation.orderNumber}</p>
              <p className="mt-0.5 text-xs text-emerald-100">Total {formatRupees(orderConfirmation.grandTotal)}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOrderConfirmation(null)}
            aria-label="Dismiss order confirmation"
            className="rounded-full p-1.5 hover:bg-emerald-600"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Restaurant SaaS Banner */}
      <section className="mx-auto max-w-7xl px-4 pb-14 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-3xl bg-[#2B1D14] px-6 py-10 text-white shadow-xl sm:px-10 sm:py-12">
          <div className="flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-widest text-[#F3B087]">For Cafe &amp; Restaurant Owners</p>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
                Run your entire restaurant on Emily Cafe OS.
              </h2>
              <p className="mt-2 text-sm text-[#D6CBC2]">
                POS billing, Waiter Captain Mode, Kitchen KDS, Inventory BOM, Zomato/Swiggy pricing, and GST reports — ready on desktop, tablet, and mobile.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                href="/register-restaurant"
                className="inline-flex items-center gap-2 rounded-xl bg-[#C26D3A] px-5 py-3 text-sm font-semibold text-white hover:bg-[#A8592B] transition"
              >
                <span>Get Started Free</span>
                <ArrowRight size={16} />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white hover:bg-white/20 transition"
              >
                <span>Staff / Owner Login</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer id="footer" className="border-t border-[#E8DFD3] bg-white">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-3">
              <Logo />
              <p className="text-xs leading-relaxed text-[#625A53]">
                A cozy corner for freshly crafted food, warm coffee, and modern restaurant operations.
              </p>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#1F1A17]">Platform</h3>
              <ul className="mt-3 space-y-2 text-xs text-[#625A53]">
                <li><a href="#meals" className="hover:text-[#C26D3A]">Explore Menu</a></li>
                <li><a href="#features" className="hover:text-[#C26D3A]">POS &amp; KDS Features</a></li>
                <li><Link href="/register-restaurant" className="hover:text-[#C26D3A]">Register Restaurant</Link></li>
                <li><Link href="/login" className="hover:text-[#C26D3A]">Sign In</Link></li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#1F1A17]">Contact</h3>
              <ul className="mt-3 space-y-2 text-xs text-[#625A53]">
                <li>codersukh@gmail.com</li>
                <li>+91 98765-43210</li>
                <li>New Delhi, India</li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#1F1A17]">Quick Actions</h3>
              <ul className="mt-3 space-y-2 text-xs text-[#625A53]">
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setBookingDone(false);
                      setBookingOpen(true);
                    }}
                    className="hover:text-[#C26D3A]"
                  >
                    Book a Table
                  </button>
                </li>
                <li><Link href="/super-admin" className="hover:text-[#C26D3A]">Super Admin Portal</Link></li>
              </ul>
            </div>
          </div>
          
          <div className="mt-8 border-t border-[#EEE8DF] pt-6 text-center text-xs text-[#78716C]">
            © 2026 Emily Cafe. Made by Seo-Magics.
          </div>
        </div>
      </footer>

      {/* Table Reservation Modal */}
      {bookingOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => setBookingOpen(false)}
        >
          <div
            className="relative w-full max-w-md rounded-3xl border border-[#E8DFD3] bg-white p-6 text-[#1F1A17] shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="booking-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="absolute right-4 top-4 rounded-full p-2 text-[#78716C] hover:bg-[#FAF7F2]"
              onClick={() => setBookingOpen(false)}
              aria-label="Close booking"
            >
              <X size={18} />
            </button>

            <p className="text-xs font-bold uppercase tracking-widest text-[#C26D3A]">Reserve Your Spot</p>
            <h2 id="booking-title" className="mt-1 text-2xl font-bold">Book a table.</h2>
            <p className="mt-1 text-xs text-[#625A53]">We&apos;ll keep your favorite table warm.</p>

            {bookingDone ? (
              <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
                Reservation request received! Our host team will confirm your table shortly.
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#57534E]">
                      <CalendarDays size={14} className="text-[#C26D3A]" /> Date
                    </span>
                    <input
                      type="date"
                      className="h-10 w-full rounded-xl border border-[#E8DFD3] bg-[#FAF7F2] px-3 text-xs outline-none focus:border-[#C26D3A]"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#57534E]">
                      <Clock3 size={14} className="text-[#C26D3A]" /> Time
                    </span>
                    <input
                      type="time"
                      className="h-10 w-full rounded-xl border border-[#E8DFD3] bg-[#FAF7F2] px-3 text-xs outline-none focus:border-[#C26D3A]"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#57534E]">
                    <Utensils size={14} className="text-[#C26D3A]" /> Guests
                  </span>
                  <select
                    defaultValue="2"
                    className="h-10 w-full rounded-xl border border-[#E8DFD3] bg-[#FAF7F2] px-3 text-xs outline-none focus:border-[#C26D3A]"
                  >
                    <option value="2">2 guests</option>
                    <option value="3">3 guests</option>
                    <option value="4">4 guests</option>
                    <option value="5">5+ guests</option>
                  </select>
                </label>

                <button
                  type="button"
                  onClick={() => setBookingDone(true)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#C26D3A] py-3 text-sm font-semibold text-white hover:bg-[#A8592B] transition"
                >
                  <span>Request reservation</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
