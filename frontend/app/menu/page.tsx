'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  CircleDollarSign,
  Image as ImageIcon,
  LoaderCircle,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useAuth } from '../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../src/api/client';

type MenuItem = {
  id: string;
  name: string;
  description: string | null;
  price: number | string;
  basePrice?: number | string;
  priceOverride?: number | null;
  isAvailable?: boolean;
  taxRate: number | string;
  shortCode?: string | null;
  status?: 'active' | 'inactive';
  kitchenStationId?: string | null;
  kitchenStationName?: string | null;
  imageUrl?: string | null;
  variants?: Array<{ id: string; name: string; priceDelta: number; status: 'active' | 'inactive'; sortOrder: number }>;
  addonGroups?: Array<{ id: string; name: string; minSelections: number; maxSelections: number; status: 'active' | 'inactive'; sortOrder: number; addons: Array<{ id: string; name: string; priceDelta: number; status: 'active' | 'inactive'; sortOrder: number }> }>;
};

type BranchItem = {
  id: string;
  name: string;
  code: string;
};

type KitchenStation = {
  id: string;
  branchId: string;
  name: string;
  code: string;
  isActive: boolean;
};

type MenuCategory = {
  id: string;
  name: string;
  sortOrder?: number;
  status?: 'active' | 'inactive';
  kitchenStationId?: string | null;
  kitchenStationName?: string | null;
  items: MenuItem[];
};

type MenuResponse = {
  categories: MenuCategory[];
};

type RestaurantSummary = {
  id: string;
  name: string;
  status: string;
};

type CategoryForm = {
  name: string;
  sortOrder: string;
  kitchenStationId: string;
  status: 'active' | 'inactive';
};

type ItemForm = {
  categoryId: string;
  name: string;
  shortCode: string;
  description: string;
  price: string;
  taxRate: string;
  kitchenStationId: string;
  imageUrl: string;
  status: 'active' | 'inactive';
  availableFrom: string;
  availableTo: string;
  availableDays: string;
};

type ComboMeal = {
  id: string;
  name: string;
  description: string | null;
  comboPrice: number;
  taxRate: number;
  status: string;
  items: Array<{ id: string; menuItemId: string; quantity: number; itemName: string }>;
};

const emptyCategory: CategoryForm = {
  name: '',
  sortOrder: '0',
  kitchenStationId: '',
  status: 'active',
};

const emptyItem: ItemForm = {
  categoryId: '',
  name: '',
  shortCode: '',
  description: '',
  price: '',
  taxRate: '0',
  kitchenStationId: '',
  imageUrl: '',
  status: 'active',
  availableFrom: '',
  availableTo: '',
  availableDays: '',
};

const inputClass =
  'w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-semibold text-[#1F1A17] outline-none transition focus:border-[#C26D3A] focus:bg-white';

const buttonClass =
  'inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50';

export default function MenuPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [restaurantId, setRestaurantId] = useState('');
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [combos, setCombos] = useState<ComboMeal[]>([]);
  const [comboDialog, setComboDialog] = useState(false);
  const [comboForm, setComboForm] = useState({ name: '', description: '', comboPrice: '', taxRate: '5', menuItemId: '' });
  const [loadingMenu, setLoadingMenu] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [categoryDialog, setCategoryDialog] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [categoryForm, setCategoryForm] = useState<CategoryForm>(emptyCategory);

  const [itemDialog, setItemDialog] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemForm, setItemForm] = useState<ItemForm>(emptyItem);
  const [optionsItem, setOptionsItem] = useState<MenuItem | null>(null);
  const [optionsText, setOptionsText] = useState('');

  // Branch Overrides state
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');
  const [overrideModalItem, setOverrideModalItem] = useState<MenuItem | null>(null);
  const [overridePriceInput, setOverridePriceInput] = useState<string>('');
  const [stations, setStations] = useState<KitchenStation[]>([]);
  const [uploadingImage, setUploadingImage] = useState(false);

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.post<{ url: string }>('/uploads/menu-item', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data?.url) {
        setItemForm((prev) => ({ ...prev, imageUrl: res.data.url }));
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  }

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
    }
  }, [authLoading, user, router]);

  // Resolve the active restaurant after authentication is ready.
  useEffect(() => {
    if (authLoading || !user) return;

    let cancelled = false;

    async function resolveRestaurant() {
      const storedId = window.localStorage.getItem('active_restaurant_id');

      if (storedId) {
        setRestaurantId(storedId);
        return;
      }

      setLoadingMenu(true);
      setError('');

      try {
        const response = await api.get<RestaurantSummary[]>('/org/restaurants');

        const restaurant = response.data.find(
          (item) => item.status === 'active',
        );

        if (cancelled) return;

        if (!restaurant) {
          setError('No active restaurant was found for your account.');
          setLoadingMenu(false);
          return;
        }

        window.localStorage.setItem(
          'active_restaurant_id',
          restaurant.id,
        );

        setRestaurantId(restaurant.id);
      } catch (err) {
        if (cancelled) return;

        setError(getErrorMessage(err));
        setLoadingMenu(false);
      }
    }

    void resolveRestaurant();

    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  useEffect(() => {
    if (authLoading || !user) return;
    api.get<BranchItem[]>('/org/branches/accessible')
      .then((res) => {
        setBranches(res.data || []);
        const saved = window.localStorage.getItem('active_branch_id');
        if (saved && res.data.some((b) => b.id === saved)) {
          setSelectedBranchId(saved);
        }
      })
      .catch(() => {});
  }, [authLoading, user]);

  useEffect(() => {
    const branchForStations = selectedBranchId || branches[0]?.id;
    if (!branchForStations) return;
    api.get<KitchenStation[]>('/kots/stations', { params: { branchId: branchForStations } })
      .then((res) => setStations(res.data || []))
      .catch(() => {});
  }, [selectedBranchId, branches]);

  const loadMenu = useCallback(async () => {
    if (!restaurantId) {
      setLoadingMenu(false);
      return;
    }

    setLoadingMenu(true);
    setError('');

    try {
      const params: Record<string, string> = {};
      if (selectedBranchId) params.branchId = selectedBranchId;
      const [response, comboRes] = await Promise.all([
        api.get<MenuResponse>(`/menu/${encodeURIComponent(restaurantId)}/manage`, { params }),
        api.get<{ combos: ComboMeal[] }>(`/menu/${encodeURIComponent(restaurantId)}/combos?includeInactive=true`).catch(() => ({ data: { combos: [] as ComboMeal[] } })),
      ]);

      setCategories(response.data.categories ?? []);
      setCombos(comboRes.data.combos ?? []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoadingMenu(false);
    }
  }, [restaurantId, selectedBranchId]);

  useEffect(() => {
    if (restaurantId) {
      void loadMenu();
    }
  }, [restaurantId, selectedBranchId, loadMenu]);

  async function toggleBranchAvailability(item: MenuItem) {
    if (!restaurantId || !selectedBranchId) return;
    const nextAvailable = item.isAvailable === false ? true : false;
    setSaving(true);
    setError('');
    try {
      await api.put(`/menu/${encodeURIComponent(restaurantId)}/branches/${encodeURIComponent(selectedBranchId)}/overrides`, {
        overrides: [
          {
            menuItemId: item.id,
            priceOverride: item.priceOverride !== null && item.priceOverride !== undefined ? Number(item.priceOverride) : null,
            isAvailable: nextAvailable,
          },
        ],
      });
      setNotice(`${item.name} is now marked ${nextAvailable ? 'In Stock' : 'Out of Stock'} for this branch.`);
      await loadMenu();
      setTimeout(() => setNotice(''), 3000);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleSavePriceOverride(e: FormEvent) {
    e.preventDefault();
    if (!restaurantId || !selectedBranchId || !overrideModalItem) return;
    setSaving(true);
    setError('');
    try {
      const val = overridePriceInput.trim() ? Number(overridePriceInput) : null;
      await api.put(`/menu/${encodeURIComponent(restaurantId)}/branches/${encodeURIComponent(selectedBranchId)}/overrides`, {
        overrides: [
          {
            menuItemId: overrideModalItem.id,
            priceOverride: val,
            isAvailable: overrideModalItem.isAvailable !== false,
          },
        ],
      });
      setNotice(`Updated branch price for ${overrideModalItem.name}.`);
      setOverrideModalItem(null);
      await loadMenu();
      setTimeout(() => setNotice(''), 3000);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function openNewCategory() {
    setEditingCategoryId(null);
    setCategoryForm(emptyCategory);
    setError('');
    setNotice('');
    setCategoryDialog(true);
  }

  function openEditCategory(category: MenuCategory) {
    setEditingCategoryId(category.id);

    setCategoryForm({
      name: category.name,
      sortOrder: String(category.sortOrder ?? 0),
      kitchenStationId: category.kitchenStationId ?? '',
      status: category.status ?? 'active',
    });

    setError('');
    setNotice('');
    setCategoryDialog(true);
  }

  function openNewItem(categoryId = '') {
    setEditingItemId(null);

    setItemForm({
      ...emptyItem,
      categoryId: categoryId || categories[0]?.id || '',
    });

    setError('');
    setNotice('');
    setItemDialog(true);
  }

  function openEditItem(item: MenuItem, categoryId: string) {
    setEditingItemId(item.id);

    setItemForm({
      categoryId,
      name: item.name,
      shortCode: item.shortCode ?? '',
      description: item.description ?? '',
      price: String(item.price),
      taxRate: String(item.taxRate),
      kitchenStationId: item.kitchenStationId ?? '',
      imageUrl: item.imageUrl ?? '',
      status: item.status ?? 'active',
      availableFrom: (item as any).availableFrom ?? '',
      availableTo: (item as any).availableTo ?? '',
      availableDays: (item as any).availableDays ?? '',
    });

    setError('');
    setNotice('');
    setItemDialog(true);
  }

  async function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!restaurantId) return;

    setSaving(true);
    setError('');
    setNotice('');

    try {
      const payload = {
        name: categoryForm.name.trim(),
        sortOrder: Number(categoryForm.sortOrder),
        kitchenStationId: categoryForm.kitchenStationId || null,
        status: categoryForm.status,
      };

      if (editingCategoryId) {
        await api.patch(
          `/menu/${encodeURIComponent(restaurantId)}/categories/${encodeURIComponent(editingCategoryId)}`,
          payload,
        );
      } else {
        await api.post(
          `/menu/${encodeURIComponent(restaurantId)}/categories`,
          payload,
        );
      }

      setCategoryDialog(false);

      setNotice(
        editingCategoryId ? 'Category updated.' : 'Category created.',
      );

      await loadMenu();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function saveItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!restaurantId) return;

    setSaving(true);
    setError('');
    setNotice('');

    try {
      const payload = {
        categoryId: itemForm.categoryId,
        name: itemForm.name.trim(),
        shortCode: itemForm.shortCode.trim().toUpperCase() || null,
        description: itemForm.description.trim() || null,
        basePrice: Number(itemForm.price),
        taxRate: Number(itemForm.taxRate),
        kitchenStationId: itemForm.kitchenStationId || null,
        imageUrl: itemForm.imageUrl.trim() || null,
        status: itemForm.status,
        availableFrom: itemForm.availableFrom.trim() || null,
        availableTo: itemForm.availableTo.trim() || null,
        availableDays: itemForm.availableDays.trim().toUpperCase() || null,
      };

      if (editingItemId) {
        await api.patch(
          `/menu/${encodeURIComponent(restaurantId)}/items/${encodeURIComponent(editingItemId)}`,
          payload,
        );
      } else {
        await api.post(
          `/menu/${encodeURIComponent(restaurantId)}/items`,
          payload,
        );
      }

      setItemDialog(false);

      setNotice(
        editingItemId ? 'Menu item updated.' : 'Menu item created.',
      );

      await loadMenu();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function saveOptions(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!optionsItem || !restaurantId) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const parsed = JSON.parse(optionsText);
      await api.put(`/menu/${encodeURIComponent(restaurantId)}/items/${encodeURIComponent(optionsItem.id)}/options`, parsed);
      setOptionsItem(null); setNotice(`Options saved for ${optionsItem.name}.`); await loadMenu();
    } catch (err) { setError(err instanceof SyntaxError ? 'Options must be valid JSON.' : getErrorMessage(err)); }
    finally { setSaving(false); }
  }

  async function toggleItemStatus(item: MenuItem) {
    if (!restaurantId) return;

    const nextStatus =
      item.status === 'inactive' ? 'active' : 'inactive';

    setSaving(true);
    setError('');
    setNotice('');

    try {
      await api.patch(
        `/menu/${encodeURIComponent(restaurantId)}/items/${encodeURIComponent(item.id)}`,
        { status: nextStatus },
      );

      setNotice(`${item.name} marked ${nextStatus}.`);

      await loadMenu();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function toggleCategoryStatus(category: MenuCategory) {
    if (!restaurantId) return;

    const nextStatus =
      category.status === 'inactive' ? 'active' : 'inactive';

    setSaving(true);
    setError('');
    setNotice('');

    try {
      await api.patch(
        `/menu/${encodeURIComponent(restaurantId)}/categories/${encodeURIComponent(category.id)}`,
        { status: nextStatus },
      );

      setNotice(`${category.name} marked ${nextStatus}.`);

      await loadMenu();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if (authLoading || !user) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-[#78716C]">
        <LoaderCircle className="mr-2 h-5 w-5 animate-spin text-[#C26D3A]" /> Loading menu catalog...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1600px] pb-10">
      <header className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-lg bg-[#C26D3A]/10 text-[#C26D3A]">
              <UtensilsCrossed size={16} />
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[#1F1A17]">Menu Catalog & Items</h1>
          </div>
          <p className="mt-1 text-xs text-[#78716C]">
            Manage categories, menu items, portion variants, addons, and branch price overrides.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E7E2DA] bg-white px-3 py-2 text-xs shadow-xs">
            <span className="font-semibold text-[#78716C]">Branch Scope:</span>
            <select
              value={selectedBranchId}
              onChange={(e) => {
                setSelectedBranchId(e.target.value);
                if (e.target.value) {
                  window.localStorage.setItem('active_branch_id', e.target.value);
                }
              }}
              className="bg-transparent font-bold text-[#1F1A17] outline-none"
            >
              <option value="">Master Menu (All Branches)</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => void loadMenu()}
            disabled={loadingMenu || !restaurantId}
            className={`${buttonClass} border border-[#E7E2DA] bg-white text-[#1F1A17] hover:bg-[#FAF7F2]`}
          >
            <RefreshCw
              className={`h-4 w-4 ${loadingMenu ? 'animate-spin' : ''}`}
            />
            Refresh
          </button>

          <button
            type="button"
            onClick={openNewCategory}
            disabled={!restaurantId || saving}
            className={`${buttonClass} border border-[#E7E2DA] bg-white text-[#1F1A17] hover:bg-[#FAF7F2]`}
          >
            <Plus className="h-4 w-4" />
            Add category
          </button>

          <button
            type="button"
            onClick={() => {
              const firstItem = categories.flatMap((c) => c.items)[0]?.id ?? '';
              setComboForm({ name: '', description: '', comboPrice: '', taxRate: '5', menuItemId: firstItem });
              setComboDialog(true);
            }}
            disabled={!restaurantId || categories.flatMap((c) => c.items).length === 0 || saving}
            className={`${buttonClass} border border-[#E7E2DA] bg-white text-[#C26D3A] hover:bg-[#FAF7F2]`}
          >
            <Plus className="h-4 w-4" />
            Add Combo Meal
          </button>

          <button
            type="button"
            onClick={() => openNewItem()}
            disabled={!restaurantId || categories.length === 0 || saving}
            className={`${buttonClass} bg-[#C26D3A] text-white hover:bg-[#b05f2f] shadow-xs`}
          >
            <Plus className="h-4 w-4" />
            Add menu item
          </button>
        </div>
      </header>

        {!restaurantId && !loadingMenu && (
          <section className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
            No active restaurant is selected. If you have already completed
            restaurant onboarding, check the error message below or try
            refreshing the page.
          </section>
        )}

        {error && (
          <div
            role="alert"
            className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            <span>{error}</span>

            <button
              type="button"
              onClick={() => setError('')}
              aria-label="Dismiss error"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          >
            {notice}
          </div>
        )}

        {combos.length > 0 && (
          <section className="mb-6 rounded-2xl border border-[#E7E2DA] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-[#1F1A17]">Combo Meals ({combos.length})</h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {combos.map((combo) => (
                <div key={combo.id} className="rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] p-3.5 flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#1F1A17]">{combo.name}</p>
                    <p className="font-mono text-xs font-extrabold text-[#C26D3A] mt-0.5">₹{combo.comboPrice.toFixed(2)}</p>
                    <p className="text-[10px] text-[#78716C] mt-1">
                      Includes: {combo.items.map((it) => `${it.quantity}× ${it.itemName}`).join(', ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.delete(`/menu/${encodeURIComponent(restaurantId)}/combos/${encodeURIComponent(combo.id)}`);
                      await loadMenu();
                    }}
                    className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                    title="Delete combo"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <UtensilsCrossed className="h-5 w-5" />
            </div>

            <p className="text-sm text-stone-500">Categories</p>
            <p className="mt-1 text-2xl font-semibold">{categories.length}</p>
          </div>

          <div className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-5 w-5" />
            </div>

            <p className="text-sm text-stone-500">Menu items</p>

            <p className="mt-1 text-2xl font-semibold">
              {categories.reduce(
                (total, category) => total + category.items.length,
                0,
              )}
            </p>
          </div>

          <div className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <CircleDollarSign className="h-5 w-5" />
            </div>

            <p className="text-sm text-stone-500">Active items</p>

            <p className="mt-1 text-2xl font-semibold">
              {categories.reduce(
                (total, category) =>
                  total +
                  category.items.filter(
                    (item) => item.status !== 'inactive',
                  ).length,
                0,
              )}
            </p>
          </div>
        </section>

        {loadingMenu ? (
          <div className="flex min-h-48 items-center justify-center rounded-2xl border border-stone-200 bg-white">
            <LoaderCircle className="h-6 w-6 animate-spin text-blue-600" />
            <span className="ml-3 text-sm text-stone-500">
              Loading menu…
            </span>
          </div>
        ) : categories.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center">
            <UtensilsCrossed className="mx-auto mb-4 h-10 w-10 text-stone-400" />

            <h2 className="text-lg font-semibold">Your menu is empty</h2>

            <p className="mx-auto mt-2 max-w-md text-sm text-stone-500">
              Create a category first, such as Starters, Main Course or Drinks.
              Then add items to it.
            </p>

            <button
              type="button"
              onClick={openNewCategory}
              disabled={!restaurantId}
              className={`${buttonClass} mt-5 bg-[#C26D3A] text-white hover:bg-[#b05f2f]`}
            >
              <Plus className="h-4 w-4" />
              Create first category
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {categories.map((category) => (
              <section
                key={category.id}
                className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-sm"
              >
                <div className="flex flex-col justify-between gap-3 border-b border-stone-100 bg-stone-50/70 px-5 py-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold">
                        {category.name}
                      </h2>

                      {category.kitchenStationName && (
                        <span className="rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 text-[11px] font-bold text-purple-800">
                          Station: {category.kitchenStationName}
                        </span>
                      )}

                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                          category.status === 'inactive'
                            ? 'bg-stone-200 text-stone-600'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {category.status ?? 'active'}
                      </span>
                    </div>

                    <p className="mt-1 text-sm text-stone-500">
                      {category.items.length}{' '}
                      {category.items.length === 1 ? 'item' : 'items'}
                      {category.sortOrder !== undefined
                        ? ` · Sort order ${category.sortOrder}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openEditCategory(category)}
                      disabled={saving}
                      className={`${buttonClass} border border-stone-200 bg-white text-stone-700 hover:bg-stone-100`}
                    >
                      Edit category
                    </button>

                    <button
                      type="button"
                      onClick={() => void toggleCategoryStatus(category)}
                      disabled={saving}
                      className={`${buttonClass} border border-stone-200 bg-white text-stone-700 hover:bg-stone-100`}
                    >
                      {category.status === 'inactive' ? 'Activate' : 'Deactivate'}
                    </button>

                    <button
                      type="button"
                      onClick={() => openNewItem(category.id)}
                      disabled={saving || category.status === 'inactive'}
                      className={`${buttonClass} bg-[#C26D3A] text-white hover:bg-[#b05f2f]`}
                    >
                      <Plus className="h-4 w-4" />
                      Add item
                    </button>
                  </div>
                </div>

                {category.items.length === 0 ? (
                  <p className="px-5 py-8 text-sm text-stone-500">
                    No items in this category yet.
                  </p>
                ) : (
                  <div className="divide-y divide-stone-100">
                    {category.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-col justify-between gap-4 px-5 py-4 sm:flex-row sm:items-center"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              className="h-12 w-12 shrink-0 rounded-xl object-cover border border-[#E7E2DA] shadow-xs"
                            />
                          ) : (
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] text-[#78716C]">
                              <UtensilsCrossed className="h-5 w-5 opacity-40" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-medium text-[#1F1A17]">{item.name}</h3>

                              {item.kitchenStationName && (
                                <span className="rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-800">
                                  {item.kitchenStationName}
                                </span>
                              )}

                              <span
                                className={`rounded-full px-2 py-0.5 text-xs ${
                                  item.status === 'inactive'
                                    ? 'bg-stone-100 text-stone-500'
                                    : 'bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                {item.status ?? 'active'}
                              </span>
                            </div>

                            {item.description && (
                              <p className="mt-1 max-w-2xl text-sm text-stone-500">
                                {item.description}
                              </p>
                            )}

                            <p className="mt-1 text-xs text-stone-400">
                              Tax rate: {Number(item.taxRate)}%
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-3">
                          <div className="text-right">
                            <span className="text-lg font-semibold">
                              ₹{Number(item.price).toFixed(2)}
                            </span>
                            {selectedBranchId && item.priceOverride !== null && item.priceOverride !== undefined && (
                              <span className="block text-[10px] font-semibold text-blue-600">
                                Base: ₹{Number(item.basePrice || item.price).toFixed(2)}
                              </span>
                            )}
                          </div>

                          {selectedBranchId && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setOverrideModalItem(item);
                                  setOverridePriceInput(item.priceOverride !== null && item.priceOverride !== undefined ? String(item.priceOverride) : '');
                                }}
                                disabled={saving}
                                className={`${buttonClass} border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs py-1.5 px-3`}
                              >
                                Branch Price
                              </button>

                              <button
                                type="button"
                                onClick={() => void toggleBranchAvailability(item)}
                                disabled={saving}
                                className={`inline-flex items-center justify-center rounded-xl px-3 py-1.5 text-xs font-semibold shadow-2xs ${
                                  item.isAvailable === false
                                    ? 'border border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                                    : 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                }`}
                              >
                                {item.isAvailable === false ? 'Out of Stock' : 'In Stock'}
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => { setOptionsItem(item); setOptionsText(JSON.stringify({ variants: item.variants ?? [], addonGroups: item.addonGroups ?? [] }, null, 2)); }}
                            disabled={saving}
                            className={`${buttonClass} border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100`}
                          >
                            Options
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditItem(item, category.id)}
                            disabled={saving}
                            className={`${buttonClass} border border-stone-200 bg-white text-stone-700 hover:bg-stone-50`}
                          >
                            Edit
                          </button>

                          <button
                            type="button"
                            onClick={() => void toggleItemStatus(item)}
                            disabled={saving}
                            className={`${buttonClass} border border-stone-200 bg-white text-stone-700 hover:bg-stone-50`}
                          >
                            {item.status === 'inactive' ? 'Activate' : 'Deactivate'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>
        )}

      {optionsItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-stone-950/40 p-4">
          <form onSubmit={saveOptions} className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-xl font-semibold">Variants & add-ons · {optionsItem.name}</h2>
            <p className="mt-2 text-sm text-stone-500">Edit the option groups below. Keep the JSON structure intact; priceDelta is added to the base price.</p>
            <textarea className={`${inputClass} mt-4 font-mono text-xs`} rows={18} value={optionsText} onChange={(event) => setOptionsText(event.target.value)} spellCheck={false} />
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setOptionsItem(null)} className={`${buttonClass} border border-stone-200 text-stone-700`}>Cancel</button>
              <button type="submit" disabled={saving} className={`${buttonClass} bg-blue-600 text-white`}>{saving ? 'Saving…' : 'Save options'}</button>
            </div>
          </form>
        </div>
      )}

      {overrideModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4">
          <form onSubmit={handleSavePriceOverride} className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl border border-stone-200">
            <h2 className="text-lg font-bold text-stone-900">Branch Price Override</h2>
            <p className="mt-1 text-xs text-stone-500">
              Set a branch-specific price for <strong>{overrideModalItem.name}</strong>.
            </p>
            <div className="mt-4">
              <label className="block text-xs font-medium uppercase tracking-wider text-stone-600">
                Branch Price (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={overridePriceInput}
                onChange={(e) => setOverridePriceInput(e.target.value)}
                placeholder={`Base Price: ₹${Number(overrideModalItem.basePrice || overrideModalItem.price).toFixed(2)}`}
                className="mt-1.5 w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
              <p className="mt-1.5 text-[11px] text-stone-400">
                Leave empty to reset to default base price (₹{Number(overrideModalItem.basePrice || overrideModalItem.price).toFixed(2)}).
              </p>
            </div>
            <div className="mt-5 flex justify-end gap-2 pt-3 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setOverrideModalItem(null)}
                className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Override'}
              </button>
            </div>
          </form>
        </div>
      )}

      {categoryDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4">
          <form
            onSubmit={saveCategory}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xl font-semibold">
                {editingCategoryId ? 'Edit category' : 'New category'}
              </h2>

              <button
                type="button"
                onClick={() => setCategoryDialog(false)}
                className="rounded-lg p-2 hover:bg-stone-100"
                aria-label="Close category form"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <label className="mb-2 block text-sm font-medium">
              Category name
            </label>

            <input
              className={inputClass}
              value={categoryForm.name}
              onChange={(event) =>
                setCategoryForm({
                  ...categoryForm,
                  name: event.target.value,
                })
              }
              maxLength={100}
              required
              placeholder="e.g. Starters"
            />

            <label className="mb-2 mt-4 block text-sm font-medium">
              Sort order
            </label>

            <input
              className={inputClass}
              type="number"
              min="0"
              step="1"
              value={categoryForm.sortOrder}
              onChange={(event) =>
                setCategoryForm({
                  ...categoryForm,
                  sortOrder: event.target.value,
                })
              }
              required
            />

            {stations.length > 0 && (
              <>
                <label className="mb-2 mt-4 block text-sm font-medium">
                  Kitchen Station Routing (Optional)
                </label>
                <select
                  className={inputClass}
                  value={categoryForm.kitchenStationId}
                  onChange={(event) =>
                    setCategoryForm({
                      ...categoryForm,
                      kitchenStationId: event.target.value,
                    })
                  }
                >
                  <option value="">Default (No Station / Main Kitchen)</option>
                  {stations.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name} ({st.code})
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-[#78716C]">
                  Items in this category will route to this kitchen station KDS by default.
                </p>
              </>
            )}

            {editingCategoryId && (
              <>
                <label className="mb-2 mt-4 block text-sm font-medium">
                  Status
                </label>

                <select
                  className={inputClass}
                  value={categoryForm.status}
                  onChange={(event) =>
                    setCategoryForm({
                      ...categoryForm,
                      status: event.target.value as CategoryForm['status'],
                    })
                  }
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </>
            )}

            {/* Time-Based Menu Schedule */}
            <div className="mt-4 rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#1F1A17]">Time-Based Schedule (optional)</span>
                <div className="flex flex-wrap gap-1">
                  {[
                    { label: 'All Day', from: '', to: '', days: '' },
                    { label: 'Breakfast', from: '07:00', to: '11:30', days: 'MON,TUE,WED,THU,FRI,SAT,SUN' },
                    { label: 'Happy Hour', from: '16:00', to: '19:00', days: 'MON,TUE,WED,THU,FRI' },
                    { label: 'Dinner', from: '19:00', to: '23:30', days: 'MON,TUE,WED,THU,FRI,SAT,SUN' },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        setItemForm({
                          ...itemForm,
                          availableFrom: preset.from,
                          availableTo: preset.to,
                          availableDays: preset.days,
                        })
                      }
                      className="rounded-lg border border-[#E7E2DA] bg-white px-2 py-0.5 text-[10px] font-bold text-[#C26D3A] hover:bg-[#C26D3A]/10"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold text-[#78716C] mb-1">From</label>
                  <input
                    type="time"
                    value={itemForm.availableFrom}
                    onChange={(e) => setItemForm({ ...itemForm, availableFrom: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-[#78716C] mb-1">To</label>
                  <input
                    type="time"
                    value={itemForm.availableTo}
                    onChange={(e) => setItemForm({ ...itemForm, availableTo: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-[#78716C] mb-1">Days</label>
                  <input
                    type="text"
                    placeholder="MON,TUE..."
                    value={itemForm.availableDays}
                    onChange={(e) => setItemForm({ ...itemForm, availableDays: e.target.value.toUpperCase() })}
                    className={inputClass}
                  />
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCategoryDialog(false)}
                className={`${buttonClass} border border-stone-200 text-stone-700`}
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={saving}
                className={`${buttonClass} bg-[#C26D3A] text-white hover:bg-[#b05f2f]`}
              >
                {saving
                  ? 'Saving…'
                  : editingCategoryId
                    ? 'Save changes'
                    : 'Create category'}
              </button>
            </div>
          </form>
        </div>
      )}

      {itemDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-stone-950/40 p-4">
          <form
            onSubmit={saveItem}
            className="my-auto w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xl font-semibold">
                {editingItemId ? 'Edit menu item' : 'New menu item'}
              </h2>

              <button
                type="button"
                onClick={() => setItemDialog(false)}
                className="rounded-lg p-2 hover:bg-stone-100"
                aria-label="Close item form"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <label className="mb-2 block text-sm font-medium">
              Category
            </label>

            <select
              className={inputClass}
              value={itemForm.categoryId}
              onChange={(event) =>
                setItemForm({
                  ...itemForm,
                  categoryId: event.target.value,
                })
              }
              required
            >
              <option value="">Choose a category</option>

              {categories
                .filter(
                  (category) =>
                    category.status !== 'inactive' ||
                    category.id === itemForm.categoryId,
                )
                .map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
            </select>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-2 block text-sm font-medium">
                  Item name
                </label>

                <input
                  className={inputClass}
                  value={itemForm.name}
                  onChange={(event) =>
                    setItemForm({
                      ...itemForm,
                      name: event.target.value,
                    })
                  }
                  maxLength={180}
                  required
                  placeholder="e.g. Paneer Tikka"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Short Code (POS)
                </label>

                <input
                  className={`${inputClass} font-mono uppercase`}
                  value={itemForm.shortCode}
                  onChange={(event) =>
                    setItemForm({
                      ...itemForm,
                      shortCode: event.target.value.toUpperCase(),
                    })
                  }
                  maxLength={20}
                  placeholder="e.g. 101, CC"
                />
              </div>
            </div>

            <label className="mb-2 mt-4 block text-sm font-medium">
              Description (optional)
            </label>

            <textarea
              className={inputClass}
              value={itemForm.description}
              onChange={(event) =>
                setItemForm({
                  ...itemForm,
                  description: event.target.value,
                })
              }
              rows={3}
              placeholder="Describe the dish"
            />

            <div className="mt-4">
              <label className="mb-2 block text-sm font-medium text-[#1F1A17]">
                Item Image (optional)
              </label>
              {itemForm.imageUrl ? (
                <div className="flex items-center gap-3 rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] p-3">
                  <img
                    src={itemForm.imageUrl}
                    alt="Preview"
                    className="h-16 w-16 rounded-lg object-cover border border-[#E7E2DA]"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="truncate text-xs font-semibold text-[#1F1A17]">Image uploaded</p>
                    <p className="truncate text-[10px] text-[#78716C]">{itemForm.imageUrl}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setItemForm((prev) => ({ ...prev, imageUrl: '' }))}
                    className="flex size-8 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 transition-colors"
                    title="Remove image"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#E7E2DA] bg-[#FAF7F2] p-4 text-center transition hover:border-[#C26D3A] hover:bg-white">
                  {uploadingImage ? (
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#C26D3A]">
                      <LoaderCircle className="h-5 w-5 animate-spin" />
                      Uploading photo...
                    </div>
                  ) : (
                    <>
                      <Upload className="h-6 w-6 text-[#78716C]" />
                      <span className="mt-1 text-xs font-semibold text-[#1F1A17]">
                        Upload Menu Item Photo
                      </span>
                      <span className="text-[10px] text-[#78716C]">
                        JPEG, PNG, or WebP up to 5 MB
                      </span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    disabled={uploadingImage}
                    onChange={handleImageUpload}
                  />
                </label>
              )}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium">
                  Price (₹)
                </label>

                <input
                  className={inputClass}
                  type="number"
                  min="0"
                  step="0.01"
                  value={itemForm.price}
                  onChange={(event) =>
                    setItemForm({
                      ...itemForm,
                      price: event.target.value,
                    })
                  }
                  required
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Tax rate (%)
                </label>

                <input
                  className={inputClass}
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={itemForm.taxRate}
                  onChange={(event) =>
                    setItemForm({
                      ...itemForm,
                      taxRate: event.target.value,
                    })
                  }
                  required
                />
              </div>
            </div>

            {stations.length > 0 && (
              <>
                <label className="mb-2 mt-4 block text-sm font-medium">
                  Kitchen Station Routing (Overrides Category)
                </label>
                <select
                  className={inputClass}
                  value={itemForm.kitchenStationId}
                  onChange={(event) =>
                    setItemForm({
                      ...itemForm,
                      kitchenStationId: event.target.value,
                    })
                  }
                >
                  <option value="">Inherit from Category</option>
                  {stations.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name} ({st.code})
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-[#78716C]">
                  Directly routes KOT for this item to a specific station (e.g. Pizza, Grill, Bar).
                </p>
              </>
            )}

            {editingItemId && (
              <>
                <label className="mb-2 mt-4 block text-sm font-medium">
                  Status
                </label>

                <select
                  className={inputClass}
                  value={itemForm.status}
                  onChange={(event) =>
                    setItemForm({
                      ...itemForm,
                      status: event.target.value as ItemForm['status'],
                    })
                  }
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </>
            )}

            {/* Time-Based Menu Schedule */}
            <div className="mt-4 rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#1F1A17]">Time-Based Schedule (optional)</span>
                <div className="flex flex-wrap gap-1">
                  {[
                    { label: 'All Day', from: '', to: '', days: '' },
                    { label: 'Breakfast', from: '07:00', to: '11:30', days: 'MON,TUE,WED,THU,FRI,SAT,SUN' },
                    { label: 'Happy Hour', from: '16:00', to: '19:00', days: 'MON,TUE,WED,THU,FRI' },
                    { label: 'Dinner', from: '19:00', to: '23:30', days: 'MON,TUE,WED,THU,FRI,SAT,SUN' },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        setItemForm({
                          ...itemForm,
                          availableFrom: preset.from,
                          availableTo: preset.to,
                          availableDays: preset.days,
                        })
                      }
                      className="rounded-lg border border-[#E7E2DA] bg-white px-2 py-0.5 text-[10px] font-bold text-[#C26D3A] hover:bg-[#C26D3A]/10"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold text-[#78716C] mb-1">From</label>
                  <input
                    type="time"
                    value={itemForm.availableFrom}
                    onChange={(e) => setItemForm({ ...itemForm, availableFrom: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-[#78716C] mb-1">To</label>
                  <input
                    type="time"
                    value={itemForm.availableTo}
                    onChange={(e) => setItemForm({ ...itemForm, availableTo: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-[#78716C] mb-1">Days</label>
                  <input
                    type="text"
                    placeholder="MON,TUE..."
                    value={itemForm.availableDays}
                    onChange={(e) => setItemForm({ ...itemForm, availableDays: e.target.value.toUpperCase() })}
                    className={inputClass}
                  />
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setItemDialog(false)}
                className={`${buttonClass} border border-stone-200 text-stone-700`}
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={saving}
                className={`${buttonClass} bg-[#C26D3A] text-white hover:bg-[#b05f2f]`}
              >
                {saving
                  ? 'Saving…'
                  : editingItemId
                    ? 'Save changes'
                    : 'Create menu item'}
              </button>
            </div>
          </form>
        </div>
      )}

      {comboDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!restaurantId || !comboForm.menuItemId) return;
              setSaving(true);
              try {
                await api.post(`/menu/${encodeURIComponent(restaurantId)}/combos`, {
                  name: comboForm.name.trim(),
                  description: comboForm.description.trim() || null,
                  comboPrice: Number(comboForm.comboPrice),
                  taxRate: Number(comboForm.taxRate || 5),
                  items: [{ menuItemId: comboForm.menuItemId, quantity: 1 }],
                });
                setComboDialog(false);
                setNotice('Combo meal created.');
                await loadMenu();
              } catch (err) {
                setError(getErrorMessage(err));
              } finally {
                setSaving(false);
              }
            }}
            className="w-full max-w-md rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-xl space-y-3"
          >
            <h2 className="text-base font-bold text-[#1F1A17]">Create Combo Meal</h2>
            <div>
              <label className="block text-xs font-semibold text-[#1F1A17] mb-1">Combo Name *</label>
              <input
                required
                value={comboForm.name}
                onChange={(e) => setComboForm({ ...comboForm, name: e.target.value })}
                placeholder="e.g. Burger + Cold Coffee Combo"
                className={inputClass}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-[#1F1A17] mb-1">Combo Price (₹) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={comboForm.comboPrice}
                  onChange={(e) => setComboForm({ ...comboForm, comboPrice: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F1A17] mb-1">GST %</label>
                <input
                  type="number"
                  step="0.01"
                  value={comboForm.taxRate}
                  onChange={(e) => setComboForm({ ...comboForm, taxRate: e.target.value })}
                  className={inputClass}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1F1A17] mb-1">Primary Item *</label>
              <select
                value={comboForm.menuItemId}
                onChange={(e) => setComboForm({ ...comboForm, menuItemId: e.target.value })}
                className={inputClass}
              >
                {categories.flatMap((c) => c.items).map((it) => (
                  <option key={it.id} value={it.id}>{it.name}</option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setComboDialog(false)} className={`${buttonClass} border border-stone-200 text-stone-700`}>Cancel</button>
              <button type="submit" disabled={saving} className={`${buttonClass} bg-[#C26D3A] text-white`}>
                {saving ? 'Saving…' : 'Create Combo'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
