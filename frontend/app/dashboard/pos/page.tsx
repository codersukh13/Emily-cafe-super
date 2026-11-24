'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  Eye,
  FileText,
  LoaderCircle,
  Minus,
  Plus,
  QrCode,
  Receipt,
  RotateCcw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Utensils,
  UtensilsCrossed,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../../src/api/client';
import { StatusBadge } from '../../../src/components/ui/StatusBadge';

type Branch = { id: string; restaurantId: string; restaurantName: string; name: string; code: string; role: string };
type DiningTable = { id: string; tableNumber: string; areaName: string; capacity: number; status: string };
type MenuItem = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  basePrice?: number;
  priceOverride?: number | null;
  taxRate: number;
  status?: string;
  isAvailable?: boolean;
  categoryId?: string;
  variants?: Array<{ id: string; name: string; priceDelta: number }>;
  addonGroups?: Array<{
    id: string;
    name: string;
    minSelections: number;
    maxSelections: number;
    addons: Array<{ id: string; name: string; priceDelta: number }>;
  }>;
};
type MenuCategory = { id: string; name: string; items: MenuItem[] };
type CreatedOrder = {
  id: string;
  orderNumber: string;
  orderType: string;
  subtotal: number;
  taxTotal: number;
  discountTotal: number;
  serviceCharge: number;
  roundOff: number;
  grandTotal: number;
  paymentStatus: string;
  invoiceNumber?: string | null;
};

type OpenDineInOrder = {
  id: string;
  orderNumber: string;
  orderType: string;
  status: string;
  paymentStatus: string;
  tableId: string | null;
  tableNumber: string | null;
  areaName: string | null;
  customerId: string | null;
  customerName: string | null;
  customerPhone: string | null;
  subtotal: number;
  taxTotal: number;
  discountTotal: number;
  serviceCharge: number;
  roundOff: number;
  grandTotal: number;
  notes: string | null;
  createdAt: string;
  unsentItemCount: number;
  kotCount: number;
  items: Array<{
    id: string;
    menuItemId: string;
    itemName: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
    kotSent: boolean;
    instructions: string | null;
  }>;
  kots: Array<{
    id: string;
    kotNumber: string;
    kotSequence: number;
    stationName: string | null;
    status: string;
    createdAt: string;
  }>;
};

type PaymentRow = {
  method: 'CASH' | 'CARD' | 'UPI' | 'OTHER';
  amount: string;
  providerRef: string;
};

const money = (value: number | string) => '₹' + Number(value).toFixed(2);

export default function PosPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState('');
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [categories, setCategories] = useState<MenuCategory[]>([]);

  // Menu Search & Filter
  const [menuSearch, setMenuSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');

  // Order Details
  const [orderType, setOrderType] = useState<'DINE_IN' | 'TAKEAWAY' | 'DELIVERY'>('DINE_IN');
  const [tableId, setTableId] = useState('');
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [notes, setNotes] = useState('');

  // Customer Search & Quick Add
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerResults, setCustomerResults] = useState<Array<{ id: string; name: string; mobile: string; totalSpent: number }>>([]);
  const [searchingCustomers, setSearchingCustomers] = useState(false);
  const [quickAddModal, setQuickAddModal] = useState(false);
  const [quickAddName, setQuickAddName] = useState('');
  const [quickAddMobile, setQuickAddMobile] = useState('');

  // Items & Customizations
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [variants, setVariants] = useState<Record<string, string>>({});
  const [addons, setAddons] = useState<Record<string, string[]>>({});
  const [instructions, setInstructions] = useState<Record<string, string>>({});

  // Discount & Charges
  const [discountType, setDiscountType] = useState<'PERCENT' | 'FLAT'>('PERCENT');
  const [discountValue, setDiscountValue] = useState<string>('');
  const [discountReason, setDiscountReason] = useState<string>('');
  const [serviceCharge, setServiceCharge] = useState<string>('');

  // UI state
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState<CreatedOrder | null>(null);
  const [kotNumber, setKotNumber] = useState('');
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  // Running Tables & Multi-KOT State
  const [openOrders, setOpenOrders] = useState<OpenDineInOrder[]>([]);
  const [activeRunningOrder, setActiveRunningOrder] = useState<OpenDineInOrder | null>(null);
  const [posViewMode, setPosViewMode] = useState<'NEW_ORDER' | 'RUNNING_TABLES'>('NEW_ORDER');

  // Payment Modal State
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [billingOrder, setBillingOrder] = useState<CreatedOrder | null>(null);
  const [paymentRows, setPaymentRows] = useState<PaymentRow[]>([
    { method: 'UPI', amount: '', providerRef: '' },
  ]);
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [paymentSuccessInfo, setPaymentSuccessInfo] = useState<{
    invoiceNumber: string | null;
    paymentStatus: string;
  } | null>(null);

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  useEffect(() => {
    if (authLoading || !user) return;
    let active = true;
    api.get<Branch[]>('/org/branches/accessible')
      .then(({ data }) => {
        if (!active) return;
        setBranches(data);
        const saved = window.localStorage.getItem('active_branch_id');
        const eligible = data.filter((item) =>
          ['OWNER', 'BRANCH_MANAGER', 'CASHIER', 'WAITER'].includes(item.role),
        );
        const branch = eligible.find((item) => item.id === saved) ?? eligible[0];
        if (branch) {
          setBranchId(branch.id);
          window.localStorage.setItem('active_branch_id', branch.id);
        }
      })
      .catch((err) => { if (active) setError(getErrorMessage(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [authLoading, user]);

  const posBranches = branches.filter((item) =>
    ['OWNER', 'BRANCH_MANAGER', 'CASHIER', 'WAITER'].includes(item.role),
  );
  const branch = posBranches.find((item) => item.id === branchId);

  const loadBranchData = useCallback(async () => {
    if (!branch) return;
    setError('');
    setLoading(true);
    try {
      const [tableResponse, menuResponse] = await Promise.all([
        api.get<{ tables: DiningTable[] }>(`/tables/branches/${encodeURIComponent(branch.id)}/tables`),
        api.get<{ categories: MenuCategory[] }>(`/menu/${encodeURIComponent(branch.restaurantId)}?branchId=${encodeURIComponent(branch.id)}`),
      ]);
      setTables(tableResponse.data.tables ?? []);
      setCategories(menuResponse.data.categories ?? []);
      setTableId('');
      setQuantities({});
      setInstructions({});
      void loadOpenOrders();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [branch]);

  const loadOpenOrders = useCallback(async () => {
    if (!branch) return;
    try {
      const { data } = await api.get<OpenDineInOrder[]>('/orders/open', {
        params: { branchId: branch.id },
      });
      setOpenOrders(data);
      setActiveRunningOrder((curr) => {
        if (!curr) return null;
        return data.find((o) => o.id === curr.id) || null;
      });
    } catch {
      // non-fatal
    }
  }, [branch]);

  useEffect(() => {
    if (!branch) return;
    void loadOpenOrders();
    const timer = setInterval(() => {
      void loadOpenOrders();
    }, 20000);
    return () => clearInterval(timer);
  }, [branch, loadOpenOrders]);

  function selectRunningOrder(order: OpenDineInOrder) {
    setActiveRunningOrder(order);
    setOrderType('DINE_IN');
    setTableId(order.tableId || '');
    setCustomerId(order.customerId || null);
    setCustomerName(order.customerName || '');
    setCustomerPhone(order.customerPhone || '');
    setQuantities({});
    setInstructions({});
    setVariants({});
    setAddons({});
    setPosViewMode('NEW_ORDER');
    setSuccess(null);
  }

  function exitRunningOrder() {
    setActiveRunningOrder(null);
    setTableId('');
    setCustomerId(null);
    setCustomerName('');
    setCustomerPhone('');
    setQuantities({});
    setInstructions({});
    setVariants({});
    setAddons({});
    setSuccess(null);
  }

  async function handleAppendItemsToRunningOrder() {
    if (!activeRunningOrder || selectedItems.length === 0) return;
    setSaving(true);
    setError('');
    try {
      const payload = {
        items: selectedItems.map((item) => ({
          menuItemId: item.id,
          quantity: quantities[item.id],
          variantId: variants[item.id] || null,
          addonIds: addons[item.id] ?? [],
          instructions: instructions[item.id]?.trim() || null,
        })),
      };

      // 1. Append items to running order
      await api.post(`/orders/${encodeURIComponent(activeRunningOrder.id)}/items`, payload);

      // 2. Dispatch KOT for unsent items
      const { data: kotData } = await api.post<{ kotNumber: string }>(
        `/kots/orders/${encodeURIComponent(activeRunningOrder.id)}`
      );

      setKotNumber(kotData.kotNumber);
      setQuantities({});
      setInstructions({});
      setVariants({});
      setAddons({});
      setMobileCartOpen(false);

      await loadOpenOrders();
      await loadBranchData();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDispatchPendingKot(orderId: string) {
    setSaving(true);
    setError('');
    try {
      const { data: kotData } = await api.post<{ kotNumber: string }>(
        `/kots/orders/${encodeURIComponent(orderId)}`
      );
      setKotNumber(kotData.kotNumber);
      await loadOpenOrders();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!customerSearch.trim()) {
      setCustomerResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingCustomers(true);
      try {
        const res = await api.get('/api/customers', { params: { search: customerSearch.trim(), limit: 5 } });
        setCustomerResults(res.data.items || []);
      } catch {
        // ignore
      } finally {
        setSearchingCustomers(false);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [customerSearch]);

  const selectCustomer = (c: { id: string; name: string; mobile: string }) => {
    setCustomerId(c.id);
    setCustomerName(c.name);
    setCustomerPhone(c.mobile);
    setCustomerSearch('');
    setCustomerResults([]);
  };

  const clearCustomer = () => {
    setCustomerId(null);
    setCustomerName('');
    setCustomerPhone('');
  };

  const handleQuickAddCustomer = async (e: FormEvent) => {
    e.preventDefault();
    if (!branch || !quickAddName.trim() || !quickAddMobile.trim()) return;
    try {
      const res = await api.post('/api/customers', {
        branchId: branch.id,
        name: quickAddName.trim(),
        mobile: quickAddMobile.trim(),
      });
      selectCustomer(res.data);
      setQuickAddModal(false);
      setQuickAddName('');
      setQuickAddMobile('');
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  useEffect(() => { void loadBranchData(); }, [loadBranchData]);

  const allItems = useMemo(() =>
    categories.flatMap((category) => category.items.map((item) => ({ ...item, categoryId: category.id, categoryName: category.name }))),
  [categories]);

  const filteredItems = useMemo(() => {
    return allItems.filter((item) => {
      const matchesCategory = selectedCategory === 'ALL' || item.categoryId === selectedCategory;
      const matchesSearch = !menuSearch.trim() || item.name.toLowerCase().includes(menuSearch.toLowerCase()) || (item.description && item.description.toLowerCase().includes(menuSearch.toLowerCase()));
      return matchesCategory && matchesSearch;
    });
  }, [allItems, selectedCategory, menuSearch]);

  const selectedItems = allItems.filter((item) => (quantities[item.id] ?? 0) > 0);

  const configuredPrice = (item: MenuItem) => {
    const variantDelta = Number(item.variants?.find((v) => v.id === variants[item.id])?.priceDelta ?? 0);
    const addonsDelta = (item.addonGroups ?? [])
      .flatMap((g) => g.addons)
      .filter((a) => (addons[item.id] ?? []).includes(a.id))
      .reduce((sum, a) => sum + Number(a.priceDelta), 0);
    return Number(item.price) + variantDelta + addonsDelta;
  };

  const rawSubtotal = selectedItems.reduce((sum, item) => sum + configuredPrice(item) * quantities[item.id], 0);

  // Discount calculation
  const numericDiscountVal = Number(discountValue) || 0;
  const calculatedDiscount = discountType === 'PERCENT'
    ? Math.round(rawSubtotal * (numericDiscountVal / 100) * 100) / 100
    : Math.min(rawSubtotal, numericDiscountVal);

  const discountRatio = rawSubtotal > 0 ? Math.max(0, (rawSubtotal - calculatedDiscount) / rawSubtotal) : 1;
  const estimatedTax = selectedItems.reduce((sum, item) => {
    const itemTotal = configuredPrice(item) * quantities[item.id];
    return sum + (itemTotal * discountRatio * (item.taxRate / 100));
  }, 0);

  const numericServiceCharge = Number(serviceCharge) || 0;
  const netEstimatedBeforeRound = rawSubtotal - calculatedDiscount + estimatedTax + numericServiceCharge;
  const roundedGrandTotal = Math.round(netEstimatedBeforeRound);
  const estimatedRoundOff = Math.round((roundedGrandTotal - netEstimatedBeforeRound) * 100) / 100;

  const availableTables = tables.filter((table) => table.status === 'available');

  function changeQuantity(itemId: string, delta: number) {
    setSuccess(null);
    setQuantities((current) => {
      const next = Math.max(0, Math.min(50, (current[itemId] ?? 0) + delta));
      return { ...current, [itemId]: next };
    });
  }

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!branch || selectedItems.length === 0) return;
    if (orderType === 'DINE_IN' && !tableId) {
      setError('Please select an available table for Dine-In orders.');
      return;
    }

    setSaving(true);
    setError('');
    setSuccess(null);
    try {
      const payload = {
        branchId: branch.id,
        orderType,
        tableId: orderType === 'DINE_IN' ? tableId : null,
        customerId: customerId || null,
        customerName: customerName.trim() || null,
        customerPhone: customerPhone.trim() || null,
        deliveryAddress: deliveryAddress.trim() || null,
        notes: notes.trim() || null,
        serviceCharge: numericServiceCharge,
        discount: numericDiscountVal > 0 ? {
          type: discountType,
          value: numericDiscountVal,
          reason: discountReason.trim() || null,
        } : null,
        items: selectedItems.map((item) => ({
          menuItemId: item.id,
          quantity: quantities[item.id],
          variantId: variants[item.id] || null,
          addonIds: addons[item.id] ?? [],
          instructions: instructions[item.id]?.trim() || null,
        })),
      };

      const { data } = await api.post<CreatedOrder>('/orders/pos', payload);
      setSuccess(data);
      setKotNumber('');
      setTableId('');
      setCustomerId(null);
      setCustomerName('');
      setCustomerPhone('');
      setDeliveryAddress('');
      setNotes('');
      setDiscountValue('');
      setDiscountReason('');
      setServiceCharge('');
      setQuantities({});
      setInstructions({});
      setMobileCartOpen(false);
      await loadBranchData();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function sendKot() {
    if (!success) return;
    setSaving(true);
    setError('');
    try {
      const { data } = await api.post<{ kotNumber: string }>(`/kots/orders/${encodeURIComponent(success.id)}`);
      setKotNumber(data.kotNumber);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function openPaymentModalFor(order: CreatedOrder) {
    setBillingOrder(order);
    setPaymentRows([{ method: 'UPI', amount: String(order.grandTotal), providerRef: '' }]);
    setPaymentError('');
    setPaymentSuccessInfo(null);
    setShowPaymentModal(true);
  }

  function addSplitPaymentRow() {
    const currentSum = paymentRows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
    const remaining = billingOrder ? Math.max(0, billingOrder.grandTotal - currentSum) : 0;
    setPaymentRows((curr) => [
      ...curr,
      { method: 'CASH', amount: remaining > 0 ? String(remaining) : '', providerRef: '' },
    ]);
  }

  function removeSplitPaymentRow(index: number) {
    setPaymentRows((curr) => curr.filter((_, i) => i !== index));
  }

  function updatePaymentRow(index: number, field: keyof PaymentRow, value: string) {
    setPaymentRows((curr) =>
      curr.map((row, i) => (i === index ? { ...row, [field]: value } : row)),
    );
  }

  async function submitPayment(event: FormEvent) {
    event.preventDefault();
    if (!billingOrder) return;
    setPaymentSaving(true);
    setPaymentError('');
    try {
      const validRows = paymentRows.filter((r) => Number(r.amount) > 0);
      if (validRows.length === 0) {
        throw new Error('Enter a valid payment amount greater than zero');
      }

      const { data } = await api.post<{
        invoiceNumber: string | null;
        paymentStatus: string;
      }>(`/orders/${encodeURIComponent(billingOrder.id)}/payments`, {
        payments: validRows.map((r) => ({
          method: r.method,
          amount: Number(r.amount),
          providerRef: r.providerRef.trim() || null,
        })),
      });

      setPaymentSuccessInfo({
        invoiceNumber: data.invoiceNumber,
        paymentStatus: data.paymentStatus,
      });

      if (success && success.id === billingOrder.id) {
        setSuccess((curr) => curr ? { ...curr, paymentStatus: data.paymentStatus, invoiceNumber: data.invoiceNumber } : null);
      }
      if (activeRunningOrder && activeRunningOrder.id === billingOrder.id) {
        exitRunningOrder();
      }
      await loadOpenOrders();
      await loadBranchData();
    } catch (err) {
      setPaymentError(getErrorMessage(err));
    } finally {
      setPaymentSaving(false);
    }
  }

  if (authLoading || (loading && branches.length === 0)) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center text-sm text-[#78716C]">
        <LoaderCircle className="mr-2 animate-spin text-[#C26D3A]" size={20} /> Loading POS Terminal...
      </main>
    );
  }
  if (!user) return null;

  const totalItemCount = selectedItems.reduce((sum, item) => sum + (quantities[item.id] || 0), 0);

  return (
    <div className="mx-auto max-w-[1600px] pb-24 lg:pb-8">
      {/* Top Banner / Actions Bar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-lg bg-[#C26D3A]/10 text-[#C26D3A]">
              <ShoppingBag size={16} />
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[#1F1A17]">POS Billing Counter</h1>
          </div>
          <p className="mt-1 text-xs text-[#78716C]">
            Fast touch-enabled order taking, kitchen KOT dispatch, and split payments.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {branches.some((item) => ['OWNER', 'BRANCH_MANAGER', 'WAITER', 'KITCHEN_STAFF'].includes(item.role)) && (
            <Link
              href="/dashboard/kitchen"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E7E2DA] bg-white px-4 py-2.5 text-xs font-semibold text-[#1F1A17] shadow-xs transition hover:bg-[#FAF7F2]"
            >
              <UtensilsCrossed size={15} className="text-[#C26D3A]" />
              <span>Kitchen KDS Queue</span>
            </Link>
          )}

          {posBranches.length > 1 && (
            <select
              value={branchId}
              onChange={(event) => {
                setBranchId(event.target.value);
                window.localStorage.setItem('active_branch_id', event.target.value);
                setSuccess(null);
              }}
              className="min-h-[44px] rounded-xl border border-[#E7E2DA] bg-white px-3 py-2 text-xs font-semibold text-[#1F1A17] shadow-xs outline-none focus:border-[#C26D3A]"
            >
              {posBranches.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.code})
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="mb-6 flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50/80 px-4 py-3 text-xs text-rose-800 shadow-xs">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="p-1 hover:text-rose-950">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Order Created Success Banner */}
      {success && (
        <div role="status" className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50/90 p-5 text-sm text-emerald-950 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 size={18} />
              </span>
              <div>
                <p className="font-bold text-emerald-950">
                  Order <span className="font-mono">#{success.orderNumber}</span> ({success.orderType.replace('_', ' ')}) Recorded · Total <span className="font-mono font-bold">{money(success.grandTotal)}</span>
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-emerald-800">
                  <span>Payment:</span>
                  <StatusBadge status={success.paymentStatus} />
                  {success.invoiceNumber && (
                    <span>· Invoice: <strong className="font-mono">{success.invoiceNumber}</strong></span>
                  )}
                  {kotNumber && (
                    <span>· KOT <strong className="font-mono">{kotNumber}</strong> sent</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!kotNumber && branch && ['OWNER', 'BRANCH_MANAGER', 'WAITER'].includes(branch.role) && (
                <button
                  type="button"
                  onClick={sendKot}
                  disabled={saving}
                  className="min-h-[44px] rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800 disabled:opacity-50"
                >
                  {saving ? 'Sending…' : 'Send KOT to Kitchen'}
                </button>
              )}
              {success.paymentStatus !== 'PAID' && (
                <button
                  type="button"
                  onClick={() => openPaymentModalFor(success)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#C26D3A] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#b05f2f]"
                >
                  <Banknote size={15} /> Collect Payment / Settle
                </button>
              )}
              <Link
                href={`/dashboard/orders/${encodeURIComponent(success.id)}/invoice`}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-300 bg-white px-4 py-2.5 text-xs font-semibold text-emerald-850 shadow-xs transition hover:bg-emerald-50"
              >
                <Receipt size={15} /> View GST Invoice
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* POS Mode Switcher: Take Order vs Running Tables */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-[#F2EDE4] pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPosViewMode('NEW_ORDER')}
            className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-bold transition flex items-center gap-2 ${
              posViewMode === 'NEW_ORDER'
                ? 'bg-[#1F1A17] text-white shadow-xs'
                : 'border border-[#E7E2DA] bg-white text-[#78716C] hover:bg-[#FAF7F2]'
            }`}
          >
            <Utensils size={14} /> Menu & Order Taking
          </button>
          <button
            type="button"
            onClick={() => setPosViewMode('RUNNING_TABLES')}
            className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-bold transition flex items-center gap-2 ${
              posViewMode === 'RUNNING_TABLES'
                ? 'bg-[#C26D3A] text-white shadow-xs'
                : 'border border-[#E7E2DA] bg-white text-[#78716C] hover:bg-[#FAF7F2]'
            }`}
          >
            <Clock size={14} /> Running Tables ({openOrders.length})
          </button>
        </div>

        {activeRunningOrder && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-900 shadow-xs">
            <span className="font-bold">Active Table {activeRunningOrder.tableNumber}</span>
            <span>· Bill: <strong className="font-mono">{money(activeRunningOrder.grandTotal)}</strong></span>
            <button
              type="button"
              onClick={exitRunningOrder}
              className="ml-2 font-bold text-[#C26D3A] hover:underline"
            >
              Exit Table
            </button>
          </div>
        )}
      </div>

      {posViewMode === 'RUNNING_TABLES' ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-[#1F1A17] flex items-center gap-2">
                <Clock size={18} className="text-[#C26D3A]" /> Active Running Dine-In Table Orders
              </h2>
              <p className="mt-0.5 text-xs text-[#78716C]">
                Tables currently occupied with running orders. Tap to add more items, send add-on KOTs, or settle bills.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadOpenOrders()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#E7E2DA] bg-white px-3 py-1.5 text-xs font-semibold text-[#1F1A17] hover:bg-[#FAF7F2]"
            >
              <RotateCcw size={13} /> Refresh Tables
            </button>
          </div>

          {openOrders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#E7E2DA] bg-white px-6 py-16 text-center">
              <CheckCircle2 size={36} className="mx-auto text-emerald-600" />
              <h3 className="mt-3 text-base font-bold text-[#1F1A17]">No Active Table Orders</h3>
              <p className="mt-1 text-xs text-[#78716C]">
                All tables are currently unoccupied. Switch to Menu to seat a table and take an order.
              </p>
              <button
                type="button"
                onClick={() => setPosViewMode('NEW_ORDER')}
                className="mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#C26D3A] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#b05f2f]"
              >
                <Plus size={14} /> Start New Dine-In Order
              </button>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {openOrders.map((ord) => {
                const isActive = activeRunningOrder?.id === ord.id;
                return (
                  <article
                    key={ord.id}
                    className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-xs transition hover:shadow-md ${
                      isActive ? 'border-2 border-[#C26D3A] ring-2 ring-[#C26D3A]/20' : 'border-[#E7E2DA]'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 border-b border-[#F2EDE4] pb-3">
                        <div className="flex items-center gap-2.5">
                          <span className="flex size-10 items-center justify-center rounded-xl bg-[#C26D3A] text-white font-black text-sm">
                            T{ord.tableNumber || '?'}
                          </span>
                          <div>
                            <h3 className="font-bold text-sm text-[#1F1A17]">
                              Table {ord.tableNumber || 'N/A'}
                            </h3>
                            <p className="text-[11px] text-[#78716C]">{ord.areaName || 'Main Dining'}</p>
                          </div>
                        </div>
                        <StatusBadge status={ord.status} />
                      </div>

                      <div className="mt-3 space-y-1 text-xs">
                        <div className="flex justify-between text-[#78716C]">
                          <span>Order:</span>
                          <strong className="font-mono text-[#1F1A17]">#{ord.orderNumber}</strong>
                        </div>
                        <div className="flex justify-between text-[#78716C]">
                          <span>Guest:</span>
                          <span className="font-medium text-[#1F1A17]">{ord.customerName || 'Walk-in'}</span>
                        </div>
                        <div className="flex justify-between text-[#78716C]">
                          <span>KOT Tickets:</span>
                          <span className="font-mono font-bold text-indigo-700">{ord.kotCount} KOT{ord.kotCount !== 1 ? 's' : ''}</span>
                        </div>
                        {ord.unsentItemCount > 0 && (
                          <div className="mt-1 rounded-md bg-amber-50 border border-amber-200 px-2 py-1 text-[11px] font-bold text-amber-900 flex items-center justify-between">
                            <span>Unsent to Kitchen:</span>
                            <span>{ord.unsentItemCount} item{ord.unsentItemCount !== 1 ? 's' : ''}</span>
                          </div>
                        )}
                      </div>

                      {/* Item Preview */}
                      <div className="mt-3 border-t border-[#F2EDE4] pt-2.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#A8A29E] mb-1">
                          Items on Table ({ord.items.length})
                        </p>
                        <div className="max-h-24 space-y-1 overflow-y-auto text-xs">
                          {ord.items.map((it) => (
                            <div key={it.id} className="flex items-center justify-between text-[11px]">
                              <span className="truncate text-[#1F1A17]">
                                <span className="font-mono font-bold text-[#C26D3A] mr-1">{it.quantity}×</span>
                                {it.itemName}
                              </span>
                              <span
                                className={`shrink-0 rounded px-1 text-[9px] font-bold ${
                                  it.kotSent ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-100 text-amber-900'
                                }`}
                              >
                                {it.kotSent ? 'KOT Sent' : 'Unsent'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 border-t border-[#F2EDE4] pt-3">
                      <div className="flex items-baseline justify-between mb-3">
                        <span className="text-xs text-[#78716C]">Running Total</span>
                        <span className="font-mono text-lg font-extrabold text-[#C26D3A]">
                          {money(ord.grandTotal)}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => selectRunningOrder(ord)}
                          className="min-h-[40px] rounded-xl bg-[#1F1A17] px-3 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#332b27] flex items-center justify-center gap-1.5"
                        >
                          <Plus size={13} /> Add Items
                        </button>
                        <button
                          type="button"
                          onClick={() => openPaymentModalFor(ord as unknown as CreatedOrder)}
                          className="min-h-[40px] rounded-xl bg-[#C26D3A] px-3 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#b05f2f] flex items-center justify-center gap-1.5"
                        >
                          <Banknote size={13} /> Settle Bill
                        </button>
                      </div>

                      {ord.unsentItemCount > 0 && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleDispatchPendingKot(ord.id)}
                          className="mt-2 w-full min-h-[36px] rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          <UtensilsCrossed size={13} /> Dispatch Unsent KOT Now
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        /* Main 2-Column POS Layout */
        <div className="grid gap-6 lg:grid-cols-[1fr_420px]">
          {/* Left Column: Running banner + Search, Categories, Menu Grid */}
          <div className="space-y-5">
            {/* Active Running Order Banner */}
            {activeRunningOrder && (
              <div className="rounded-2xl border-2 border-[#C26D3A] bg-amber-50/70 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-[#C26D3A] text-white font-extrabold text-base">
                    T{activeRunningOrder.tableNumber}
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-sm text-[#1F1A17]">
                        Running Dine-In: Table {activeRunningOrder.tableNumber} · Order #{activeRunningOrder.orderNumber}
                      </h3>
                      <StatusBadge status={activeRunningOrder.status} />
                    </div>
                    <p className="text-xs text-[#78716C] mt-0.5">
                      Guest: {activeRunningOrder.customerName || 'Walk-in'} · Current Bill: <strong className="font-mono text-[#1F1A17]">{money(activeRunningOrder.grandTotal)}</strong> · KOT count: <strong className="font-mono">{activeRunningOrder.kotCount}</strong>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openPaymentModalFor(activeRunningOrder as unknown as CreatedOrder)}
                    className="min-h-[38px] rounded-xl bg-[#C26D3A] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#b05f2f]"
                  >
                    <Banknote size={14} className="inline mr-1" /> Settle Bill
                  </button>
                  <button
                    type="button"
                    onClick={exitRunningOrder}
                    className="min-h-[38px] rounded-xl border border-[#E7E2DA] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#78716C] hover:bg-[#FAF7F2]"
                  >
                    Exit Table
                  </button>
                </div>
              </div>
            )}

            {/* Top Bar: Search + Category Pills */}
            <div className="rounded-2xl border border-[#E7E2DA] bg-white p-4 shadow-xs">
              <div className="relative mb-3">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#78716C]" size={16} />
                <input
                  type="text"
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  placeholder="Search menu dishes, beverages, bakery..."
                  className="min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] pl-10 pr-4 text-xs font-medium text-[#1F1A17] outline-none transition placeholder:text-[#A8A29E] focus:border-[#C26D3A] focus:bg-white"
                />
                {menuSearch && (
                  <button
                    type="button"
                    onClick={() => setMenuSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#78716C] hover:text-[#1F1A17]"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Category Pills */}
              <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('ALL')}
                  className={`min-h-[40px] shrink-0 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                    selectedCategory === 'ALL'
                      ? 'bg-[#C26D3A] text-white shadow-xs'
                      : 'bg-[#FAF7F2] text-[#78716C] hover:bg-[#E7E2DA] hover:text-[#1F1A17]'
                  }`}
                >
                  All Items ({allItems.length})
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`min-h-[40px] shrink-0 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                      selectedCategory === cat.id
                        ? 'bg-[#C26D3A] text-white shadow-xs'
                        : 'bg-[#FAF7F2] text-[#78716C] hover:bg-[#E7E2DA] hover:text-[#1F1A17]'
                    }`}
                  >
                    {cat.name} ({cat.items.length})
                  </button>
                ))}
              </div>
            </div>

            {/* Menu Items Cards Grid */}
            {loading ? (
              <div className="flex min-h-[300px] items-center justify-center rounded-2xl border border-[#E7E2DA] bg-white text-xs text-[#78716C]">
                <LoaderCircle size={18} className="mr-2 animate-spin text-[#C26D3A]" /> Loading menu items...
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#E7E2DA] bg-white p-12 text-center">
                <UtensilsCrossed size={32} className="mx-auto text-[#A8A29E]" />
                <p className="mt-3 text-sm font-semibold text-[#1F1A17]">No menu items found</p>
                <p className="mt-1 text-xs text-[#78716C]">
                  {menuSearch ? `No matches for "${menuSearch}"` : 'No items configured in this category.'}
                </p>
              </div>
            ) : (
              <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                {filteredItems.map((item) => {
                  const qty = quantities[item.id] ?? 0;
                  const isSelected = qty > 0;
                  const price = configuredPrice(item);

                  return (
                    <article
                      key={item.id}
                      className={`flex flex-col justify-between rounded-2xl border p-4 transition duration-150 ${
                        isSelected
                          ? 'border-[#C26D3A] bg-[#C26D3A]/5 shadow-xs'
                          : 'border-[#E7E2DA] bg-white hover:border-[#D6CEBE] hover:shadow-xs'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h4 className="font-bold text-sm text-[#1F1A17]">{item.name}</h4>
                            <span className="text-[11px] font-medium text-[#78716C]">{item.categoryName}</span>
                          </div>
                          {item.isAvailable === false ? (
                            <span className="shrink-0 rounded-md bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                              Sold Out
                            </span>
                          ) : item.priceOverride ? (
                            <span className="shrink-0 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              Special
                            </span>
                          ) : null}
                        </div>

                        {item.description && (
                          <p className="mt-1 line-clamp-2 text-xs text-[#78716C]">{item.description}</p>
                        )}
                      </div>

                      <div className="mt-4 pt-3 border-t border-[#F2EDE4]">
                        {/* Variants & Addons if any */}
                        {!!item.variants?.length && (
                          <select
                            aria-label={`${item.name} variant`}
                            className="mb-2 block w-full rounded-lg border border-[#E7E2DA] bg-white p-2 text-xs font-medium text-[#1F1A17] outline-none"
                            value={variants[item.id] ?? ''}
                            onChange={(e) => setVariants((s) => ({ ...s, [item.id]: e.target.value }))}
                          >
                            <option value="">Default Portion</option>
                            {item.variants.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.name} ({v.priceDelta >= 0 ? '+' : ''}{money(v.priceDelta)})
                              </option>
                            ))}
                          </select>
                        )}

                        {/* Addons summary selector */}
                        {(item.addonGroups ?? []).map((group) => (
                          <div key={group.id} className="mb-2">
                            <p className="text-[11px] font-semibold text-[#78716C]">{group.name}:</p>
                            <div className="mt-1 flex flex-wrap gap-1.5">
                              {group.addons.map((addon) => {
                                const checked = (addons[item.id] ?? []).includes(addon.id);
                                return (
                                  <button
                                    key={addon.id}
                                    type="button"
                                    onClick={() => {
                                      setAddons((s) => {
                                        const sel = s[item.id] ?? [];
                                        return {
                                          ...s,
                                          [item.id]: checked ? sel.filter((i) => i !== addon.id) : [...sel, addon.id],
                                        };
                                      });
                                    }}
                                    className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
                                      checked
                                        ? 'bg-[#C26D3A] text-white'
                                        : 'bg-[#FAF7F2] text-[#78716C] hover:bg-[#E7E2DA]'
                                    }`}
                                  >
                                    {addon.name} +{money(addon.priceDelta)}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}

                        {/* Price & Quantity Stepper */}
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="font-mono text-base font-bold text-[#1F1A17]">{money(price)}</div>
                            <span className="text-[10px] text-[#A8A29E]">Tax {Number(item.taxRate)}%</span>
                          </div>

                          <div className="flex items-center gap-1">
                            {isSelected ? (
                              <div className="flex items-center rounded-xl border border-[#C26D3A] bg-white p-0.5 shadow-xs">
                                <button
                                  type="button"
                                  onClick={() => changeQuantity(item.id, -1)}
                                  className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-[#C26D3A] transition hover:bg-[#C26D3A]/10 active:scale-95"
                                  aria-label="Decrease quantity"
                                >
                                  <Minus size={15} />
                                </button>
                                <span className="w-8 text-center font-mono text-xs font-bold text-[#1F1A17]">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => changeQuantity(item.id, 1)}
                                  className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-[#C26D3A] transition hover:bg-[#C26D3A]/10 active:scale-95"
                                  aria-label="Increase quantity"
                                >
                                  <Plus size={15} />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => changeQuantity(item.id, 1)}
                                disabled={item.isAvailable === false}
                                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FAF7F2] px-3.5 py-2 text-xs font-bold text-[#C26D3A] transition hover:bg-[#C26D3A] hover:text-white disabled:cursor-not-allowed disabled:opacity-40 active:scale-95"
                              >
                                <Plus size={15} /> Add
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Special instructions when selected */}
                        {isSelected && (
                          <div className="mt-2.5">
                            <input
                              type="text"
                              placeholder="Special kitchen note (e.g. less ice)..."
                              value={instructions[item.id] ?? ''}
                              onChange={(e) => setInstructions((s) => ({ ...s, [item.id]: e.target.value }))}
                              maxLength={160}
                              className="w-full rounded-lg border border-[#E7E2DA] bg-white px-2.5 py-1.5 text-[11px] outline-none placeholder:text-[#A8A29E] focus:border-[#C26D3A]"
                            />
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Column: Sticky Cart, Order Setup & Settle */}
          <aside className={`fixed inset-x-0 bottom-0 z-40 max-h-[85vh] overflow-y-auto rounded-t-3xl border-t border-[#E7E2DA] bg-white p-5 shadow-2xl transition-transform duration-200 lg:static lg:max-h-none lg:rounded-2xl lg:border lg:p-6 lg:shadow-xs ${mobileCartOpen ? 'translate-y-0' : 'translate-y-full lg:translate-y-0'}`}>
            {activeRunningOrder ? (
              /* Running Order Mode Cart */
              <div>
                <div className="flex items-center justify-between border-b border-[#F2EDE4] pb-3">
                  <div>
                    <span className="rounded-md bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                      RUNNING ORDER
                    </span>
                    <h3 className="font-bold text-base text-[#1F1A17] mt-1">
                      Table {activeRunningOrder.tableNumber} · #{activeRunningOrder.orderNumber}
                    </h3>
                    <p className="text-[11px] text-[#78716C]">
                      {activeRunningOrder.areaName || 'Main Dining'} · Guest: {activeRunningOrder.customerName || 'Walk-in'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileCartOpen(false)}
                    className="rounded-lg p-1 text-[#78716C] hover:bg-[#FAF7F2] lg:hidden"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Already Ordered Items on Table */}
                <div className="mt-3">
                  <div className="flex items-center justify-between text-xs font-bold text-[#78716C] mb-1.5">
                    <span>Already Ordered ({activeRunningOrder.items.length})</span>
                    <span className="font-mono text-[#1F1A17]">{money(activeRunningOrder.subtotal)}</span>
                  </div>
                  <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-[#F2EDE4] bg-[#FAF7F2]/50 p-2 text-xs">
                    {activeRunningOrder.items.map((it) => (
                      <div key={it.id} className="flex items-center justify-between gap-1">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[#1F1A17]">
                            <strong className="font-mono text-[#C26D3A] mr-1">{it.quantity}×</strong>
                            {it.itemName}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono text-[11px] font-bold text-[#1F1A17]">
                            {money(it.lineTotal)}
                          </span>
                          <span
                            className={`rounded px-1 text-[9px] font-bold ${
                              it.kotSent ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {it.kotSent ? 'KOT Sent' : 'Unsent'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Newly Selected Items to Add */}
                <div className="mt-4 border-t border-[#F2EDE4] pt-3">
                  <div className="flex items-center justify-between text-xs font-bold text-[#C26D3A] mb-1.5">
                    <span>Add to Order (KOT #{activeRunningOrder.kotCount + 1})</span>
                    <span className="font-mono">{money(rawSubtotal)}</span>
                  </div>

                  {selectedItems.length === 0 ? (
                    <p className="py-4 text-center text-xs text-[#78716C] rounded-xl border border-dashed border-[#E7E2DA] bg-[#FAF7F2]/30">
                      Tap items on the left to add to Table {activeRunningOrder.tableNumber}.
                    </p>
                  ) : (
                    <div className="max-h-44 space-y-2 overflow-y-auto divide-y divide-[#F2EDE4] text-xs">
                      {selectedItems.map((item) => (
                        <div key={item.id} className="pt-2 first:pt-0 flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-[#1F1A17]">
                              {quantities[item.id]} × {item.name}
                            </p>
                            {instructions[item.id] && (
                              <p className="italic text-[#C26D3A]">Note: {instructions[item.id]}</p>
                            )}
                          </div>
                          <span className="font-mono font-bold text-[#1F1A17]">
                            {money(configuredPrice(item) * quantities[item.id])}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Total Calculations */}
                <div className="mt-4 space-y-1.5 border-t border-[#F2EDE4] pt-3 text-xs">
                  <div className="flex justify-between text-[#78716C]">
                    <span>Current Bill</span>
                    <span className="font-mono">{money(activeRunningOrder.grandTotal)}</span>
                  </div>
                  {selectedItems.length > 0 && (
                    <div className="flex justify-between font-semibold text-[#C26D3A]">
                      <span>New Items (with Tax)</span>
                      <span className="font-mono">+{money(roundedGrandTotal)}</span>
                    </div>
                  )}
                  <div className="flex items-baseline justify-between border-t border-[#E7E2DA] pt-2 text-base font-extrabold text-[#1F1A17]">
                    <span>Updated Bill</span>
                    <span className="font-mono text-xl text-[#C26D3A]">
                      {money(selectedItems.length > 0 ? Number(activeRunningOrder.grandTotal) + roundedGrandTotal : activeRunningOrder.grandTotal)}
                    </span>
                  </div>
                </div>

                {/* Action Buttons for Running Order */}
                <div className="mt-4 space-y-2">
                  {selectedItems.length > 0 ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleAppendItemsToRunningOrder}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#C26D3A] px-4 py-3 text-sm font-bold text-white shadow-md transition hover:bg-[#b05f2f] disabled:cursor-not-allowed disabled:opacity-40 active:scale-98"
                    >
                      {saving ? (
                        <>
                          <LoaderCircle size={17} className="animate-spin" /> Dispatching KOT...
                        </>
                      ) : (
                        `Send New KOT (KOT #${activeRunningOrder.kotCount + 1})`
                      )}
                    </button>
                  ) : activeRunningOrder.unsentItemCount > 0 ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleDispatchPendingKot(activeRunningOrder.id)}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-3 text-sm font-bold text-white shadow-md transition hover:bg-amber-700 disabled:opacity-50"
                    >
                      {saving ? (
                        <>
                          <LoaderCircle size={17} className="animate-spin" /> Dispatching...
                        </>
                      ) : (
                        `Dispatch ${activeRunningOrder.unsentItemCount} Unsent Item(s) to Kitchen`
                      )}
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => openPaymentModalFor(activeRunningOrder as unknown as CreatedOrder)}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 border-[#C26D3A] bg-white px-4 py-2.5 text-xs font-bold text-[#C26D3A] shadow-xs hover:bg-[#FAF7F2]"
                  >
                    <Banknote size={15} /> Settle Bill & Collect Payment ({money(activeRunningOrder.grandTotal)})
                  </button>

                  <button
                    type="button"
                    onClick={exitRunningOrder}
                    className="inline-flex min-h-[38px] w-full items-center justify-center gap-2 rounded-xl border border-[#E7E2DA] bg-white px-4 py-2 text-xs font-semibold text-[#78716C] hover:bg-[#FAF7F2]"
                  >
                    Exit Running Table
                  </button>
                </div>
              </div>
            ) : (
              /* Standard New Order Form */
              <form onSubmit={submitOrder}>
                {/* Header */}
                <div className="flex items-center justify-between border-b border-[#F2EDE4] pb-4">
                  <div className="flex items-center gap-2">
                    <span className="flex size-7 items-center justify-center rounded-lg bg-[#C26D3A]/10 text-[#C26D3A]">
                      <Receipt size={16} />
                    </span>
                    <div>
                      <h3 className="font-bold text-sm text-[#1F1A17]">Order Ticket</h3>
                      <p className="text-[11px] text-[#78716C]">{totalItemCount} items selected</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileCartOpen(false)}
                    className="rounded-lg p-1 text-[#78716C] hover:bg-[#FAF7F2] lg:hidden"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Order Type Tabs */}
                <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] p-1">
                  {(['DINE_IN', 'TAKEAWAY', 'DELIVERY'] as const).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => {
                        setOrderType(type);
                        setSuccess(null);
                      }}
                      className={`min-h-[38px] rounded-lg text-xs font-bold transition ${
                        orderType === type
                          ? 'bg-white text-[#C26D3A] shadow-xs'
                          : 'text-[#78716C] hover:text-[#1F1A17]'
                      }`}
                    >
                      {type === 'DINE_IN' ? 'Dine In' : type === 'TAKEAWAY' ? 'Takeaway' : 'Delivery'}
                    </button>
                  ))}
                </div>

                {/* Table / Customer Config */}
                <div className="mt-4 space-y-3">
                  {orderType === 'DINE_IN' ? (
                    <div>
                      <label className="block text-xs font-semibold text-[#1F1A17]">
                        Dining Table <span className="text-rose-500">*</span>
                      </label>
                      <select
                        required
                        value={tableId}
                        onChange={(event) => {
                          const selId = event.target.value;
                          const existing = openOrders.find((o) => o.tableId === selId);
                          if (existing) {
                            selectRunningOrder(existing);
                          } else {
                            setTableId(selId);
                          }
                        }}
                        className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2 text-xs font-semibold text-[#1F1A17] outline-none focus:border-[#C26D3A] focus:bg-white"
                      >
                        <option value="">Select table...</option>
                        {tables.map((t) => {
                          const openOrd = openOrders.find((o) => o.tableId === t.id);
                          const isOccupied = t.status === 'occupied' || Boolean(openOrd);
                          return (
                            <option key={t.id} value={t.id}>
                              {t.tableNumber} · {t.areaName} ({isOccupied ? `🔴 Occupied — Order #${openOrd?.orderNumber || 'Active'}` : `${t.capacity} seats available`})
                            </option>
                          );
                        })}
                      </select>
                      {availableTables.length === 0 && !loading && (
                        <p className="mt-1 text-[11px] text-amber-700">No unoccupied tables available in this branch right now.</p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Customer name"
                        className="min-h-[40px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3 py-2 text-xs outline-none focus:border-[#C26D3A] focus:bg-white"
                      />
                      <input
                        type="tel"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="Phone number"
                        className="min-h-[40px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3 py-2 text-xs outline-none focus:border-[#C26D3A] focus:bg-white"
                      />
                      {orderType === 'DELIVERY' && (
                        <textarea
                          rows={2}
                          value={deliveryAddress}
                          onChange={(e) => setDeliveryAddress(e.target.value)}
                          placeholder="Complete delivery address..."
                          className="w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] p-2.5 text-xs outline-none focus:border-[#C26D3A] focus:bg-white"
                        />
                      )}
                    </div>
                  )}

                  {/* Attached Customer CRM */}
                  <div className="rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] p-2.5">
                    <div className="flex items-center justify-between text-xs font-medium text-[#78716C]">
                      <span className="flex items-center gap-1">
                        <Users size={12} className="text-[#C26D3A]" /> Guest Profile
                      </span>
                      {!customerId && (
                        <button
                          type="button"
                          onClick={() => setQuickAddModal(true)}
                          className="text-xs font-bold text-[#C26D3A] hover:underline"
                        >
                          + Quick Add
                        </button>
                      )}
                    </div>

                    {customerId ? (
                      <div className="mt-1.5 flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-xs shadow-xs">
                        <div>
                          <span className="font-bold text-[#1F1A17]">{customerName}</span>
                          <span className="ml-2 font-mono text-[11px] text-[#78716C]">{customerPhone}</span>
                        </div>
                        <button
                          type="button"
                          onClick={clearCustomer}
                          className="text-[11px] font-semibold text-[#C26D3A] hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <div className="relative mt-1.5">
                        <input
                          type="text"
                          value={customerSearch}
                          onChange={(e) => setCustomerSearch(e.target.value)}
                          placeholder="Lookup customer by phone/name..."
                          className="w-full rounded-lg border border-[#E7E2DA] bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#C26D3A]"
                        />
                        {searchingCustomers && (
                          <LoaderCircle size={12} className="absolute right-2.5 top-2.5 animate-spin text-[#78716C]" />
                        )}
                        {customerResults.length > 0 && (
                          <div className="absolute z-30 mt-1 max-h-40 w-full overflow-y-auto rounded-xl border border-[#E7E2DA] bg-white py-1 shadow-lg">
                            {customerResults.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => selectCustomer(c)}
                                className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-[#FAF7F2]"
                              >
                                <div>
                                  <span className="font-bold text-[#1F1A17]">{c.name}</span>
                                  <span className="ml-2 font-mono text-[#78716C]">{c.mobile}</span>
                                </div>
                                <span className="font-mono text-[11px] font-semibold text-emerald-700">₹{Number(c.totalSpent).toFixed(0)}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Cart Items List */}
                <div className="mt-4 max-h-56 space-y-2 overflow-y-auto border-y border-[#F2EDE4] py-3 text-xs">
                  {selectedItems.length === 0 ? (
                    <p className="py-4 text-center text-xs text-[#78716C]">
                      Cart is empty. Tap items to add.
                    </p>
                  ) : (
                    selectedItems.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-[#1F1A17]">
                            {quantities[item.id]} × {item.name}
                            {variants[item.id] && ` (${item.variants?.find((v) => v.id === variants[item.id])?.name})`}
                          </p>
                          {instructions[item.id] && (
                            <p className="italic text-[#C26D3A]">Note: {instructions[item.id]}</p>
                          )}
                        </div>
                        <span className="font-mono font-bold text-[#1F1A17]">
                          {money(configuredPrice(item) * quantities[item.id])}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                {/* Discount & Charges */}
                <div className="mt-4 space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#78716C]">Discount</label>
                      <div className="mt-1 flex rounded-lg border border-[#E7E2DA] bg-[#FAF7F2]">
                        <select
                          value={discountType}
                          onChange={(e) => setDiscountType(e.target.value as 'PERCENT' | 'FLAT')}
                          className="rounded-l-lg border-r border-[#E7E2DA] bg-[#FAF7F2] px-2 py-1 text-xs font-bold text-[#1F1A17]"
                        >
                          <option value="PERCENT">%</option>
                          <option value="FLAT">₹</option>
                        </select>
                        <input
                          type="number"
                          min="0"
                          placeholder="0"
                          value={discountValue}
                          onChange={(e) => setDiscountValue(e.target.value)}
                          className="w-full bg-white px-2 py-1 text-xs outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#78716C]">Service Charge</label>
                      <input
                        type="number"
                        min="0"
                        placeholder="₹ 0.00"
                        value={serviceCharge}
                        onChange={(e) => setServiceCharge(e.target.value)}
                        className="mt-1 min-h-[32px] w-full rounded-lg border border-[#E7E2DA] bg-white px-2.5 py-1 text-xs outline-none focus:border-[#C26D3A]"
                      />
                    </div>
                  </div>

                  {numericDiscountVal > 0 && (
                    <input
                      type="text"
                      placeholder="Discount reason (e.g. VIP / Happy Hour)..."
                      value={discountReason}
                      onChange={(e) => setDiscountReason(e.target.value)}
                      className="w-full rounded-lg border border-[#E7E2DA] bg-white px-2.5 py-1.5 text-xs outline-none placeholder:text-[#A8A29E]"
                    />
                  )}

                  <input
                    type="text"
                    placeholder="Order instructions / kitchen notes..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full rounded-lg border border-[#E7E2DA] bg-white px-2.5 py-1.5 text-xs outline-none placeholder:text-[#A8A29E]"
                  />
                </div>

                {/* Calculations Breakdown */}
                <div className="mt-4 space-y-1.5 border-t border-[#F2EDE4] pt-3 text-xs">
                  <div className="flex justify-between text-[#78716C]">
                    <span>Subtotal</span>
                    <span className="font-mono">{money(rawSubtotal)}</span>
                  </div>
                  {calculatedDiscount > 0 && (
                    <div className="flex justify-between font-semibold text-emerald-700">
                      <span>Discount</span>
                      <span className="font-mono">-{money(calculatedDiscount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#78716C]">
                    <span>Taxes (GST)</span>
                    <span className="font-mono">{money(estimatedTax)}</span>
                  </div>
                  {numericServiceCharge > 0 && (
                    <div className="flex justify-between text-[#78716C]">
                      <span>Service Charge</span>
                      <span className="font-mono">{money(numericServiceCharge)}</span>
                    </div>
                  )}
                  {Math.abs(estimatedRoundOff) > 0 && (
                    <div className="flex justify-between text-[#78716C]">
                      <span>Round Off</span>
                      <span className="font-mono">
                        {estimatedRoundOff > 0 ? `+${money(estimatedRoundOff)}` : `-${money(Math.abs(estimatedRoundOff))}`}
                      </span>
                    </div>
                  )}
                  <div className="flex items-baseline justify-between border-t border-[#E7E2DA] pt-2 text-base font-extrabold text-[#1F1A17]">
                    <span>Grand Total</span>
                    <span className="font-mono text-xl text-[#C26D3A]">{money(roundedGrandTotal)}</span>
                  </div>
                </div>

                {/* Submit Action */}
                <button
                  type="submit"
                  disabled={saving || (orderType === 'DINE_IN' && !tableId) || selectedItems.length === 0 || loading}
                  className="mt-4 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#C26D3A] px-4 py-3 text-sm font-bold text-white shadow-md transition hover:bg-[#b05f2f] disabled:cursor-not-allowed disabled:opacity-40 active:scale-98"
                >
                  {saving ? (
                    <>
                      <LoaderCircle size={17} className="animate-spin" /> Saving Order...
                    </>
                  ) : (
                    `Create ${orderType === 'DINE_IN' ? 'Dine-In' : orderType === 'TAKEAWAY' ? 'Takeaway' : 'Delivery'} Order`
                  )}
                </button>
              </form>
            )}
          </aside>
        </div>
      )}

      {/* Floating Bottom Bar for Mobile POS */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between border-t border-[#E7E2DA] bg-white px-5 py-3 shadow-lg lg:hidden">
        <div>
          <span className="text-xs text-[#78716C]">{totalItemCount} items</span>
          <p className="font-mono text-base font-extrabold text-[#C26D3A]">{money(roundedGrandTotal)}</p>
        </div>
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#C26D3A] px-5 py-2.5 text-xs font-bold text-white shadow-sm"
        >
          <ShoppingBag size={15} /> View Bill & Place Order
        </button>
      </div>

      {/* Collect Payment / Generate Bill Modal */}
      {showPaymentModal && billingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[#F2EDE4] pb-4">
              <div>
                <h3 className="text-lg font-bold text-[#1F1A17]">Collect Payment & Settle Bill</h3>
                <p className="text-xs text-[#78716C]">Order <span className="font-mono">#{billingOrder.orderNumber}</span> · Total <span className="font-mono font-bold">{money(billingOrder.grandTotal)}</span></p>
              </div>
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                className="rounded-lg p-1.5 text-[#78716C] hover:bg-[#FAF7F2]"
              >
                <X size={18} />
              </button>
            </div>

            {paymentSuccessInfo ? (
              <div className="py-8 text-center">
                <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                  <CheckCircle2 size={28} />
                </div>
                <h4 className="mt-4 text-lg font-bold text-[#1F1A17]">
                  {paymentSuccessInfo.paymentStatus === 'PAID' ? 'Order Fully Paid!' : 'Partial Payment Recorded'}
                </h4>
                {paymentSuccessInfo.invoiceNumber && (
                  <p className="mt-1 text-sm text-[#78716C]">
                    Invoice Number: <strong className="font-mono text-[#1F1A17]">{paymentSuccessInfo.invoiceNumber}</strong>
                  </p>
                )}
                <div className="mt-6 flex justify-center gap-3">
                  <Link
                    href={`/dashboard/orders/${encodeURIComponent(billingOrder.id)}/invoice`}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#C26D3A] px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[#b05f2f]"
                  >
                    <Receipt size={16} /> View & Print Invoice
                  </Link>
                  <button
                    type="button"
                    onClick={() => setShowPaymentModal(false)}
                    className="min-h-[44px] rounded-xl border border-[#E7E2DA] px-4 py-2.5 text-xs font-medium hover:bg-[#FAF7F2]"
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={submitPayment} className="mt-4 space-y-4">
                {paymentError && (
                  <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs text-rose-800">{paymentError}</p>
                )}

                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#78716C]">
                    <span>Payment Methods (Split supported)</span>
                    <button
                      type="button"
                      onClick={addSplitPaymentRow}
                      className="inline-flex items-center gap-1 text-[#C26D3A] hover:underline"
                    >
                      <Plus size={13} /> Add Split Row
                    </button>
                  </div>

                  {paymentRows.map((row, idx) => (
                    <div key={idx} className="flex items-center gap-2 rounded-xl border border-[#E7E2DA] p-2.5 bg-[#FAF7F2]">
                      <select
                        value={row.method}
                        onChange={(e) => updatePaymentRow(idx, 'method', e.target.value)}
                        className="rounded-lg border border-[#E7E2DA] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1F1A17]"
                      >
                        <option value="UPI">UPI</option>
                        <option value="CASH">Cash</option>
                        <option value="CARD">Card</option>
                        <option value="OTHER">Other</option>
                      </select>
                      <div className="relative flex-1">
                        <span className="absolute left-2.5 top-1.5 text-xs text-[#78716C]">₹</span>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          required
                          placeholder="Amount"
                          value={row.amount}
                          onChange={(e) => updatePaymentRow(idx, 'amount', e.target.value)}
                          className="w-full rounded-lg border border-[#E7E2DA] bg-white py-1.5 pl-6 pr-2.5 text-xs font-mono font-semibold outline-none"
                        />
                      </div>
                      <input
                        type="text"
                        placeholder="Ref / UPI ID (opt)"
                        value={row.providerRef}
                        onChange={(e) => updatePaymentRow(idx, 'providerRef', e.target.value)}
                        className="w-32 rounded-lg border border-[#E7E2DA] bg-white px-2 py-1.5 text-xs outline-none"
                      />
                      {paymentRows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeSplitPaymentRow(idx)}
                          className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {/* Summary of payment */}
                <div className="rounded-xl bg-[#FAF7F2] p-3 text-xs space-y-1">
                  <div className="flex justify-between text-[#78716C]">
                    <span>Bill Total</span>
                    <span className="font-mono font-semibold">{money(billingOrder.grandTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#78716C]">Entered Total</span>
                    <span className="font-mono font-semibold text-[#C26D3A]">
                      {money(paymentRows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0))}
                    </span>
                  </div>
                </div>

                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowPaymentModal(false)}
                    className="min-h-[44px] rounded-xl border border-[#E7E2DA] px-4 py-2.5 text-xs font-semibold text-[#78716C] hover:bg-[#FAF7F2]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={paymentSaving}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {paymentSaving ? <LoaderCircle size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                    {paymentSaving ? 'Recording...' : 'Confirm & Generate Bill'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Quick Add Customer Modal */}
      {quickAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#F2EDE4] pb-3">
              <h3 className="font-bold text-[#1F1A17] text-sm">Quick Add Customer</h3>
              <button type="button" onClick={() => setQuickAddModal(false)} className="text-[#78716C] hover:text-[#1F1A17]">
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleQuickAddCustomer} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#78716C]">Customer Name *</label>
                <input
                  type="text"
                  required
                  value={quickAddName}
                  onChange={(e) => setQuickAddName(e.target.value)}
                  placeholder="Full name"
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E7E2DA] px-3 py-2 text-xs outline-none focus:border-[#C26D3A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#78716C]">Mobile Number *</label>
                <input
                  type="tel"
                  required
                  value={quickAddMobile}
                  onChange={(e) => setQuickAddMobile(e.target.value)}
                  placeholder="Mobile number"
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E7E2DA] px-3 py-2 text-xs outline-none focus:border-[#C26D3A]"
                />
              </div>
              <div className="mt-4 flex justify-end gap-2 pt-2 border-t border-[#F2EDE4]">
                <button
                  type="button"
                  onClick={() => setQuickAddModal(false)}
                  className="min-h-[40px] rounded-xl border border-[#E7E2DA] px-3 py-1.5 text-xs text-[#78716C] hover:bg-[#FAF7F2]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-xl bg-[#C26D3A] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#b05f2f]"
                >
                  Add & Select
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
