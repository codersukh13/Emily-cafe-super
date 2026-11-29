'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  Coins,
  DollarSign,
  Edit2,
  Info,
  Layers,
  LoaderCircle,
  Package,
  Percent,
  Plus,
  RefreshCw,
  Search,
  Sliders,
  Trash2,
  TrendingUp,
  Utensils,
  X,
} from 'lucide-react';
import { useAuth } from '../../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../../src/api/client';

type Branch = {
  id: string;
  restaurantId: string;
  restaurantName: string;
  name: string;
  code: string;
  role: string;
};

type InventoryItem = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  reorderLevel: number;
};

type RecipeItem = {
  id?: string;
  inventoryItemId: string;
  inventoryItemName?: string;
  sku?: string | null;
  quantity: number;
  unit: string;
  avgUnitCost: number;
  lineCost: number;
};

type RecipeData = {
  id: string;
  restaurantId: string;
  menuItemId: string;
  variantId: string | null;
  variantName?: string | null;
  version: number;
  wastagePercent: number;
  status: string;
  rawCost: number;
  wastageCost: number;
  foodCost: number;
  items: RecipeItem[];
};

type MenuItemWithRecipe = {
  id: string;
  restaurantId: string;
  categoryId: string;
  categoryName: string;
  name: string;
  basePrice: number;
  foodType: string;
  hasRecipe: boolean;
  recipeCount: number;
  primaryRecipe: RecipeData | null;
  recipes: RecipeData[];
  variants: Array<{ id: string; name: string; priceDelta: number }>;
  estimatedFoodCost: number;
  estimatedSellingPrice: number;
  estimatedMargin: number;
  estimatedMarginPercent: number;
};

export default function RecipesPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranch, setSelectedBranch] = useState<Branch | null>(null);
  const [menuItems, setMenuItems] = useState<MenuItemWithRecipe[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'CONFIGURED' | 'MISSING'>('ALL');

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Recipe Builder Modal state
  const [editItem, setEditItem] = useState<MenuItemWithRecipe | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [wastagePercent, setWastagePercent] = useState<number>(0);
  const [recipeLines, setRecipeLines] = useState<
    Array<{ inventoryItemId: string; quantity: number; unit: string }>
  >([]);
  const [savingRecipe, setSavingRecipe] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  // Load User Branches
  const loadBranches = useCallback(async () => {
    try {
      const res = await api.get<Branch[] | { branches: Branch[] }>('/org/branches/accessible');
      const list = Array.isArray(res.data) ? res.data : res.data.branches || [];
      setBranches(list);
      if (list.length > 0 && !selectedBranch) {
        setSelectedBranch(list[0]);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [selectedBranch]);

  useEffect(() => {
    if (user) loadBranches();
  }, [user, loadBranches]);

  // Load Recipes and Inventory Items
  const loadData = useCallback(async () => {
    if (!selectedBranch) return;
    setLoading(true);
    setError('');
    try {
      const [recipesRes, invRes] = await Promise.all([
        api.get<MenuItemWithRecipe[]>(
          `/recipes?restaurantId=${selectedBranch.restaurantId}&branchId=${selectedBranch.id}`,
        ),
        api.get<InventoryItem[]>(`/inventory/items?restaurantId=${selectedBranch.restaurantId}`),
      ]);
      setMenuItems(recipesRes.data || []);
      setInventoryItems(invRes.data || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [selectedBranch]);

  useEffect(() => {
    if (selectedBranch) loadData();
  }, [selectedBranch, loadData]);

  // Open Recipe Builder Modal
  const openRecipeBuilder = (item: MenuItemWithRecipe) => {
    setEditItem(item);
    // Find active recipe (variant or base)
    const baseRecipe = item.recipes.find((r) => !r.variantId) || item.primaryRecipe;
    setSelectedVariantId('');
    if (baseRecipe && baseRecipe.items.length > 0) {
      setWastagePercent(baseRecipe.wastagePercent);
      setRecipeLines(
        baseRecipe.items.map((i) => ({
          inventoryItemId: i.inventoryItemId,
          quantity: i.quantity,
          unit: i.unit,
        })),
      );
    } else {
      setWastagePercent(5);
      setRecipeLines(
        inventoryItems.length > 0
          ? [{ inventoryItemId: inventoryItems[0].id, quantity: 1, unit: inventoryItems[0].unit }]
          : [],
      );
    }
  };

  // Switch variant inside recipe builder
  const handleVariantChange = (varId: string) => {
    setSelectedVariantId(varId);
    if (!editItem) return;
    const variantRecipe = editItem.recipes.find((r) => r.variantId === (varId || null));
    if (variantRecipe && variantRecipe.items.length > 0) {
      setWastagePercent(variantRecipe.wastagePercent);
      setRecipeLines(
        variantRecipe.items.map((i) => ({
          inventoryItemId: i.inventoryItemId,
          quantity: i.quantity,
          unit: i.unit,
        })),
      );
    }
  };

  // Add line to recipe builder
  const addRecipeLine = () => {
    if (inventoryItems.length === 0) return;
    const defaultItem = inventoryItems[0];
    setRecipeLines((prev) => [
      ...prev,
      { inventoryItemId: defaultItem.id, quantity: 1, unit: defaultItem.unit },
    ]);
  };

  // Remove line from recipe builder
  const removeRecipeLine = (index: number) => {
    setRecipeLines((prev) => prev.filter((_, i) => i !== index));
  };

  // Update line field
  const updateRecipeLine = (
    index: number,
    field: 'inventoryItemId' | 'quantity' | 'unit',
    value: any,
  ) => {
    setRecipeLines((prev) => {
      const next = [...prev];
      if (field === 'inventoryItemId') {
        const inv = inventoryItems.find((i) => i.id === value);
        next[index] = {
          ...next[index],
          inventoryItemId: value,
          unit: inv ? inv.unit : next[index].unit,
        };
      } else {
        next[index] = { ...next[index], [field]: value };
      }
      return next;
    });
  };

  // Save recipe
  const handleSaveRecipe = async (e: FormEvent) => {
    e.preventDefault();
    if (!editItem || !selectedBranch) return;
    if (recipeLines.length === 0) {
      setError('Please add at least one ingredient to the recipe.');
      return;
    }

    setSavingRecipe(true);
    setError('');
    setSuccess('');

    try {
      await api.put(`/recipes/menu-item/${editItem.id}`, {
        restaurantId: selectedBranch.restaurantId,
        variantId: selectedVariantId || null,
        wastagePercent: Number(wastagePercent),
        status: 'active',
        items: recipeLines.map((l) => ({
          inventoryItemId: l.inventoryItemId,
          quantity: Number(l.quantity),
          unit: l.unit,
        })),
      });

      setSuccess(`Recipe for "${editItem.name}" saved successfully!`);
      setEditItem(null);
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSavingRecipe(false);
    }
  };

  // Live Food Cost & Margin Computation for the modal
  const computedSellingPrice = editItem
    ? selectedVariantId
      ? Number(editItem.basePrice) +
        Number(editItem.variants.find((v) => v.id === selectedVariantId)?.priceDelta || 0)
      : Number(editItem.basePrice)
    : 0;

  // Look up raw cost from existing data or estimated
  const computedRawCost = recipeLines.reduce((sum, line) => {
    // Find average cost from current menu item's recipe or item lookup
    const foundRecipeItem = menuItems
      .flatMap((m) => m.recipes)
      .flatMap((r) => r.items)
      .find((i) => i.inventoryItemId === line.inventoryItemId);
    const unitCost = foundRecipeItem ? foundRecipeItem.avgUnitCost : 0;
    return sum + Number(line.quantity || 0) * unitCost;
  }, 0);

  const computedWastageCost = (computedRawCost * Number(wastagePercent || 0)) / 100;
  const computedTotalFoodCost = computedRawCost + computedWastageCost;
  const computedMargin = computedSellingPrice - computedTotalFoodCost;
  const computedMarginPercent =
    computedSellingPrice > 0 ? (computedMargin / computedSellingPrice) * 100 : 0;

  // Filter menu items
  const categories = Array.from(new Set(menuItems.map((m) => m.categoryName)));
  const filteredItems = menuItems.filter((item) => {
    const matchesSearch =
      item.name.toLowerCase().includes(search.toLowerCase()) ||
      item.categoryName.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = categoryFilter === 'ALL' || item.categoryName === categoryFilter;
    const matchesStatus =
      statusFilter === 'ALL' ||
      (statusFilter === 'CONFIGURED' && item.hasRecipe) ||
      (statusFilter === 'MISSING' && !item.hasRecipe);
    return matchesSearch && matchesCategory && matchesStatus;
  });

  const totalItemsCount = menuItems.length;
  const configuredCount = menuItems.filter((m) => m.hasRecipe).length;
  const missingCount = totalItemsCount - configuredCount;
  const avgMargin =
    configuredCount > 0
      ? menuItems
          .filter((m) => m.hasRecipe)
          .reduce((sum, m) => sum + m.estimatedMarginPercent, 0) / configuredCount
      : 0;

  return (
    <div className="min-h-screen bg-[#fbf9f5] text-[#2c2622]">
      {/* Top Header */}
      <header className="border-b border-[#eee8df] bg-[#fffdfa] px-6 py-4">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="flex items-center gap-1.5 rounded-lg border border-[#e5ded4] bg-[#fbf9f5] px-3 py-1.5 text-xs font-semibold text-[#665e55] transition-colors hover:border-[#b85c38] hover:text-[#b85c38]"
            >
              <ArrowLeft className="h-4 w-4" />
              Dashboard
            </Link>
            <div className="h-4 w-px bg-[#e5ded4]" />
            <div className="flex items-center gap-2">
              <ChefHat className="h-6 w-6 text-[#b85c38]" />
              <div>
                <h1 className="text-xl font-bold tracking-tight text-[#2c2622]">
                  Recipes & Bill of Materials (BOM)
                </h1>
                <p className="text-xs text-[#7d7468]">
                  Link raw ingredient deductions, wastage allowances & profit margins to menu items
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Branch Selector */}
            <div className="relative">
              <select
                aria-label="Select Branch"
                value={selectedBranch?.id || ''}
                onChange={(e) => {
                  const b = branches.find((br) => br.id === e.target.value);
                  if (b) setSelectedBranch(b);
                }}
                className="appearance-none rounded-xl border border-[#e5ded4] bg-white px-4 py-2 pr-9 text-xs font-medium text-[#2c2622] shadow-xs focus:border-[#b85c38] focus:outline-hidden"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-[#7d7468]" />
            </div>

            <button
              onClick={loadData}
              disabled={loading}
              className="flex items-center gap-1.5 rounded-xl border border-[#e5ded4] bg-white px-3.5 py-2 text-xs font-medium text-[#665e55] shadow-xs hover:border-[#b85c38] hover:text-[#b85c38] disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="mx-auto max-w-7xl px-6 py-8">
        {/* Alerts */}
        {error && (
          <div className="mb-6 flex items-center justify-between rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-800">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
            <button onClick={() => setError('')}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {success && (
          <div className="mb-6 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-medium text-emerald-800">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{success}</span>
            </div>
            <button onClick={() => setSuccess('')}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Metrics Row */}
        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#7d7468]">Total Menu Items</span>
              <div className="rounded-xl bg-[#fbf9f5] p-2 text-[#7d7468]">
                <Utensils className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-[#2c2622]">{totalItemsCount}</div>
            <span className="text-[11px] text-[#7d7468]">Active items in menu catalog</span>
          </div>

          <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#7d7468]">Recipes Configured</span>
              <div className="rounded-xl bg-emerald-50 p-2 text-emerald-600">
                <CheckCircle2 className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-emerald-700">
              {configuredCount}{' '}
              <span className="text-xs font-normal text-[#7d7468]">
                ({totalItemsCount > 0 ? Math.round((configuredCount / totalItemsCount) * 100) : 0}%)
              </span>
            </div>
            <span className="text-[11px] text-emerald-600 font-medium">Automatic stock deduction enabled</span>
          </div>

          <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#7d7468]">Missing BOM</span>
              <div className="rounded-xl bg-amber-50 p-2 text-amber-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-amber-700">{missingCount}</div>
            <span className="text-[11px] text-amber-600 font-medium">Items without recipe deduction</span>
          </div>

          <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#7d7468]">Avg Food Cost Margin</span>
              <div className="rounded-xl bg-[#b85c38]/10 p-2 text-[#b85c38]">
                <Percent className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-[#b85c38]">
              {avgMargin.toFixed(1)}%
            </div>
            <span className="text-[11px] text-[#7d7468]">Target benchmark: 65% - 75%</span>
          </div>
        </div>

        {/* Filter and Search Bar */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#eee8df] bg-white p-4 shadow-xs">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            <div className="relative min-w-[240px] flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#a3988b]" />
              <input
                type="text"
                placeholder="Search dish name, ingredient or category..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-xl border border-[#e5ded4] bg-[#fbf9f5] py-2.5 pl-10 pr-4 text-xs font-medium text-[#2c2622] placeholder-[#a3988b] focus:border-[#b85c38] focus:bg-white focus:outline-hidden"
              />
            </div>

            {/* Category Filter */}
            <div className="flex items-center gap-1.5 overflow-x-auto py-1">
              <button
                onClick={() => setCategoryFilter('ALL')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  categoryFilter === 'ALL'
                    ? 'bg-[#2c2622] text-white'
                    : 'bg-[#fbf9f5] text-[#7d7468] hover:bg-[#eee8df]'
                }`}
              >
                All Categories
              </button>
              {categories.map((c) => (
                <button
                  key={c}
                  onClick={() => setCategoryFilter(c)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    categoryFilter === c
                      ? 'bg-[#b85c38] text-white'
                      : 'bg-[#fbf9f5] text-[#7d7468] hover:bg-[#eee8df]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {/* Status Tabs */}
          <div className="flex rounded-xl border border-[#e5ded4] bg-[#fbf9f5] p-1">
            <button
              onClick={() => setStatusFilter('ALL')}
              className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                statusFilter === 'ALL'
                  ? 'bg-white font-semibold text-[#2c2622] shadow-xs'
                  : 'text-[#7d7468] hover:text-[#2c2622]'
              }`}
            >
              All Items
            </button>
            <button
              onClick={() => setStatusFilter('CONFIGURED')}
              className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                statusFilter === 'CONFIGURED'
                  ? 'bg-white font-semibold text-emerald-700 shadow-xs'
                  : 'text-[#7d7468] hover:text-[#2c2622]'
              }`}
            >
              Configured ({configuredCount})
            </button>
            <button
              onClick={() => setStatusFilter('MISSING')}
              className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                statusFilter === 'MISSING'
                  ? 'bg-white font-semibold text-amber-700 shadow-xs'
                  : 'text-[#7d7468] hover:text-[#2c2622]'
              }`}
            >
              No Recipe ({missingCount})
            </button>
          </div>
        </div>

        {/* Recipes Table */}
        <div className="overflow-hidden rounded-2xl border border-[#eee8df] bg-white shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#eee8df] bg-[#fbf9f5] text-[11px] font-semibold uppercase tracking-wider text-[#7d7468]">
              <tr>
                <th className="px-5 py-4">Menu Item & Category</th>
                <th className="px-5 py-4">Selling Price</th>
                <th className="px-5 py-4">Recipe / BOM Status</th>
                <th className="px-5 py-4">Ingredients Breakdown</th>
                <th className="px-5 py-4">Est. Food Cost</th>
                <th className="px-5 py-4">Gross Margin</th>
                <th className="px-5 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eee8df] text-[#2c2622]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[#7d7468]">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <LoaderCircle className="h-6 w-6 animate-spin text-[#b85c38]" />
                      <span>Loading recipes & bill of materials...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[#7d7468]">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <ChefHat className="h-8 w-8 text-[#d1c7bc]" />
                      <span className="font-medium text-[#2c2622]">No menu items found</span>
                      <span className="text-[11px] text-[#7d7468]">
                        Adjust your search filters or check your menu management.
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const recipe = item.primaryRecipe;
                  const marginPercent = item.estimatedMarginPercent;
                  const isHealthyMargin = marginPercent >= 65;
                  const isModerateMargin = marginPercent >= 50 && marginPercent < 65;

                  return (
                    <tr key={item.id} className="transition-colors hover:bg-[#faf7f2]/60">
                      {/* Name & Category */}
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-bold text-[10px] ${
                              item.foodType === 'veg'
                                ? 'border border-emerald-500 text-emerald-600 bg-emerald-50'
                                : 'border border-red-500 text-red-600 bg-red-50'
                            }`}
                          >
                            ●
                          </div>
                          <div>
                            <span className="font-semibold text-[#2c2622]">{item.name}</span>
                            <div className="flex items-center gap-2 text-[11px] text-[#7d7468]">
                              <span>{item.categoryName}</span>
                              {item.variants.length > 0 && (
                                <span className="rounded bg-[#eee8df] px-1.5 py-0.5 text-[10px] font-medium text-[#665e55]">
                                  {item.variants.length} Variants
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Selling Price */}
                      <td className="px-5 py-4 font-semibold text-[#2c2622]">
                        ₹{item.basePrice.toFixed(2)}
                      </td>

                      {/* Status */}
                      <td className="px-5 py-4">
                        {item.hasRecipe && recipe ? (
                          <div className="flex flex-col gap-1">
                            <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                              Active (v{recipe.version})
                            </span>
                            <span className="text-[10px] text-[#7d7468]">
                              {recipe.items.length} ingredient{recipe.items.length !== 1 ? 's' : ''} • {recipe.wastagePercent}% waste
                            </span>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold text-amber-800">
                            <AlertTriangle className="h-3 w-3 text-amber-600" />
                            No Recipe
                          </span>
                        )}
                      </td>

                      {/* Ingredients Breakdown Preview */}
                      <td className="px-5 py-4 max-w-xs">
                        {item.hasRecipe && recipe && recipe.items.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {recipe.items.slice(0, 3).map((ing) => (
                              <span
                                key={ing.inventoryItemId}
                                className="inline-block rounded-md border border-[#eee8df] bg-[#fbf9f5] px-2 py-0.5 text-[11px] text-[#665e55]"
                              >
                                {ing.quantity} {ing.unit} {ing.inventoryItemName}
                              </span>
                            ))}
                            {recipe.items.length > 3 && (
                              <span className="rounded-md bg-[#eee8df] px-1.5 py-0.5 text-[10px] font-medium text-[#7d7468]">
                                +{recipe.items.length - 3} more
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] italic text-[#a3988b]">
                            Stock won't deduct on order
                          </span>
                        )}
                      </td>

                      {/* Estimated Food Cost */}
                      <td className="px-5 py-4">
                        {item.hasRecipe ? (
                          <div>
                            <span className="font-semibold text-[#2c2622]">
                              ₹{item.estimatedFoodCost.toFixed(2)}
                            </span>
                            <div className="text-[10px] text-[#7d7468]">
                              {item.basePrice > 0
                                ? `${Math.round((item.estimatedFoodCost / item.basePrice) * 100)}% of price`
                                : ''}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[#a3988b]">—</span>
                        )}
                      </td>

                      {/* Gross Margin */}
                      <td className="px-5 py-4">
                        {item.hasRecipe ? (
                          <div>
                            <span
                              className={`font-semibold ${
                                isHealthyMargin
                                  ? 'text-emerald-700'
                                  : isModerateMargin
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                              }`}
                            >
                              ₹{item.estimatedMargin.toFixed(2)} ({marginPercent.toFixed(1)}%)
                            </span>
                            <div className="text-[10px] text-[#7d7468]">
                              {isHealthyMargin
                                ? 'Healthy profit'
                                : isModerateMargin
                                ? 'Moderate profit'
                                : 'High food cost!'}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[#a3988b]">—</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="px-5 py-4 text-right">
                        <button
                          onClick={() => openRecipeBuilder(item)}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold shadow-xs transition-colors ${
                            item.hasRecipe
                              ? 'border border-[#e5ded4] bg-white text-[#2c2622] hover:border-[#b85c38] hover:text-[#b85c38]'
                              : 'bg-[#b85c38] text-white hover:bg-[#a04e2e]'
                          }`}
                        >
                          {item.hasRecipe ? (
                            <>
                              <Edit2 className="h-3.5 w-3.5" />
                              Edit Recipe
                            </>
                          ) : (
                            <>
                              <Plus className="h-3.5 w-3.5" />
                              Configure BOM
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </main>

      {/* RECIPE BUILDER MODAL */}
      {editItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-3xl border border-[#eee8df] bg-white shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[#eee8df] bg-[#fbf9f5] px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#b85c38]/10 text-[#b85c38]">
                  <ChefHat className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#2c2622]">
                    Recipe & BOM: {editItem.name}
                  </h2>
                  <p className="text-xs text-[#7d7468]">
                    Category: {editItem.categoryName} • Base Selling Price: ₹{editItem.basePrice.toFixed(2)}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setEditItem(null)}
                className="rounded-xl p-2 text-[#7d7468] hover:bg-[#eee8df] hover:text-[#2c2622]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Form Content */}
            <form onSubmit={handleSaveRecipe} className="flex flex-1 flex-col overflow-y-auto">
              <div className="space-y-6 p-6">
                {/* Variant & Wastage Selector */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {/* Variant Selection */}
                  {editItem.variants.length > 0 && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#2c2622]">
                        Recipe Variant
                      </label>
                      <select
                        aria-label="Recipe Variant"
                        value={selectedVariantId}
                        onChange={(e) => handleVariantChange(e.target.value)}
                        className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 text-xs font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                      >
                        <option value="">Base / Default Recipe</option>
                        {editItem.variants.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name} (+₹{v.priceDelta})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Wastage % Input */}
                  <div>
                    <div className="flex items-center justify-between">
                      <label className="mb-1 block text-xs font-semibold text-[#2c2622]">
                        Wastage & Shrink Allowance (%)
                      </label>
                      <span className="text-[10px] text-[#7d7468]">e.g. 5% trimming/cooking loss</span>
                    </div>
                    <div className="relative">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={wastagePercent}
                        onChange={(e) => setWastagePercent(parseFloat(e.target.value) || 0)}
                        className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 text-xs font-semibold text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                        required
                      />
                      <Percent className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-[#7d7468]" />
                    </div>
                  </div>
                </div>

                {/* Recipe Ingredients Table */}
                <div>
                  <div className="mb-3 flex items-center justify-between">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#7d7468]">
                        Bill of Materials (Raw Ingredients per Portion)
                      </h3>
                      <p className="text-[11px] text-[#a3988b]">
                        These exact quantities will deduct from branch stock each time this dish is sold.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={addRecipeLine}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#b85c38] bg-[#b85c38]/10 px-3 py-1.5 text-xs font-semibold text-[#b85c38] hover:bg-[#b85c38] hover:text-white transition-colors"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Ingredient
                    </button>
                  </div>

                  {recipeLines.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#e5ded4] p-8 text-center">
                      <Package className="mx-auto h-8 w-8 text-[#a3988b]" />
                      <p className="mt-2 text-xs font-semibold text-[#2c2622]">
                        No ingredients added yet
                      </p>
                      <p className="text-[11px] text-[#7d7468]">
                        Click "+ Add Ingredient" above to select raw materials.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {recipeLines.map((line, idx) => {
                        const invItem = inventoryItems.find((i) => i.id === line.inventoryItemId);

                        return (
                          <div
                            key={idx}
                            className="flex items-center gap-3 rounded-2xl border border-[#eee8df] bg-[#fbf9f5] p-3"
                          >
                            {/* Raw Material Select */}
                            <div className="flex-1">
                              <select
                                aria-label="Select Raw Material"
                                value={line.inventoryItemId}
                                onChange={(e) =>
                                  updateRecipeLine(idx, 'inventoryItemId', e.target.value)
                                }
                                className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 text-xs font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                                required
                              >
                                {inventoryItems.map((inv) => (
                                  <option key={inv.id} value={inv.id}>
                                    {inv.name} ({inv.unit}) {inv.sku ? `[${inv.sku}]` : ''}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {/* Quantity Input */}
                            <div className="w-28">
                              <input
                                type="number"
                                min="0.001"
                                step="0.001"
                                placeholder="Qty"
                                value={line.quantity}
                                onChange={(e) =>
                                  updateRecipeLine(idx, 'quantity', parseFloat(e.target.value) || 0)
                                }
                                className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 text-xs font-semibold text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                                required
                              />
                            </div>

                            {/* Unit Badge */}
                            <div className="w-16 rounded-xl border border-[#e5ded4] bg-white px-3 py-2 text-center text-xs font-semibold text-[#665e55]">
                              {line.unit || invItem?.unit || 'kg'}
                            </div>

                            {/* Remove Row Button */}
                            <button
                              type="button"
                              onClick={() => removeRecipeLine(idx)}
                              className="rounded-xl p-2 text-[#7d7468] hover:bg-red-50 hover:text-red-600 transition-colors"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Real-Time Food Cost & Profit Margin Analysis */}
                <div className="rounded-2xl border border-[#eee8df] bg-[#faf7f2] p-5">
                  <div className="flex items-center gap-2 mb-3 text-xs font-bold uppercase tracking-wider text-[#7d7468]">
                    <TrendingUp className="h-4 w-4 text-[#b85c38]" />
                    Live Food Cost & Profitability Analysis
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                    <div className="rounded-xl bg-white p-3 border border-[#eee8df]">
                      <span className="text-[#7d7468] text-[10px] block">Raw Cost</span>
                      <span className="text-base font-bold text-[#2c2622]">
                        ₹{computedRawCost.toFixed(2)}
                      </span>
                    </div>

                    <div className="rounded-xl bg-white p-3 border border-[#eee8df]">
                      <span className="text-[#7d7468] text-[10px] block">Waste ({wastagePercent}%)</span>
                      <span className="text-base font-bold text-amber-700">
                        +₹{computedWastageCost.toFixed(2)}
                      </span>
                    </div>

                    <div className="rounded-xl bg-white p-3 border border-[#eee8df]">
                      <span className="text-[#7d7468] text-[10px] block">Total Food Cost</span>
                      <span className="text-base font-bold text-[#b85c38]">
                        ₹{computedTotalFoodCost.toFixed(2)}
                      </span>
                    </div>

                    <div className="rounded-xl bg-white p-3 border border-[#eee8df]">
                      <span className="text-[#7d7468] text-[10px] block">Gross Margin</span>
                      <span
                        className={`text-base font-bold ${
                          computedMarginPercent >= 65
                            ? 'text-emerald-700'
                            : computedMarginPercent >= 50
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }`}
                      >
                        {computedMarginPercent.toFixed(1)}%
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-[11px] text-[#7d7468] border-t border-[#eee8df] pt-3">
                    <span>
                      Selling Price: <strong className="text-[#2c2622]">₹{computedSellingPrice.toFixed(2)}</strong>
                    </span>
                    <span>
                      Est. Profit per Portion: <strong className="text-emerald-700">₹{computedMargin.toFixed(2)}</strong>
                    </span>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-end gap-3 border-t border-[#eee8df] bg-[#fbf9f5] px-6 py-4">
                <button
                  type="button"
                  onClick={() => setEditItem(null)}
                  disabled={savingRecipe}
                  className="rounded-xl border border-[#e5ded4] bg-white px-4 py-2.5 text-xs font-semibold text-[#665e55] hover:bg-[#faf7f2] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRecipe}
                  className="flex items-center gap-2 rounded-xl bg-[#b85c38] px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[#a04e2e] disabled:opacity-50 transition-colors"
                >
                  {savingRecipe ? (
                    <>
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                      Saving Recipe...
                    </>
                  ) : (
                    'Save Recipe & BOM'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

