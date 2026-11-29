'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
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
  Keyboard,
  LayoutGrid,
  LoaderCircle,
  Minus,
  Plus,
  Printer,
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
import { useBranchStream } from '../../../src/lib/useBranchStream';

import { UpiQrCard } from '../../../src/components/UpiQrCard';
import { ManagerPinModal } from '../../../src/components/ManagerPinModal';
import {
  enqueueOfflineOrder,
  getOfflineQueue,
  syncOfflineQueue,
  type QueuedPosOrder,
} from '../../../src/lib/offlineQueue';

type Branch = { id: string; restaurantId: string; restaurantName: string; name: string; code: string; upiVpa?: string | null; role: string };
type DiningTable = {
  id: string;
  tableNumber: string;
  areaName: string;
  capacity: number;
  status: string;
  openOrderId?: string | null;
  openOrderNumber?: string | null;
  runningTotal?: number | null;
  itemCount?: number;
  openedAt?: string | null;
  billPrinted?: boolean;
};
type MenuItem = {
  id: string;
  name: string;
  shortCode?: string | null;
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
    isVoided?: boolean;
    kotItemId?: string | null;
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
  const [currentShift, setCurrentShift] = useState<{ id: string; openingCash: number; openedAt: string; status: string } | null>(null);
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [shiftCashInput, setShiftCashInput] = useState('');
  const [shiftNotesInput, setShiftNotesInput] = useState('');
  const [shiftBusy, setShiftBusy] = useState(false);
  const [shiftNotice, setShiftNotice] = useState('');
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

  // Discount, Coupon & Loyalty
  const [discountType, setDiscountType] = useState<'PERCENT' | 'FLAT'>('PERCENT');
  const [discountValue, setDiscountValue] = useState<string>('');
  const [discountReason, setDiscountReason] = useState<string>('');
  const [serviceCharge, setServiceCharge] = useState<string>('');
  const [couponCode, setCouponCode] = useState('');
  const [couponMsg, setCouponMsg] = useState('');
  const [loyaltyPoints, setLoyaltyPoints] = useState<number>(0);
  const [redeemPoints, setRedeemPoints] = useState<string>('');

  // UI state
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState<CreatedOrder | null>(null);
  const [kotNumber, setKotNumber] = useState('');
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  // Running Tables, Floor Map & Multi-KOT State
  const [openOrders, setOpenOrders] = useState<OpenDineInOrder[]>([]);
  const [activeRunningOrder, setActiveRunningOrder] = useState<OpenDineInOrder | null>(null);
  const [posViewMode, setPosViewMode] = useState<'NEW_ORDER' | 'FLOOR_MAP' | 'RUNNING_TABLES'>('NEW_ORDER');
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Table Operations & Void KOT Modals
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferTargetTableId, setTransferTargetTableId] = useState('');
  const [mergeModalOpen, setMergeModalOpen] = useState(false);
  const [mergeTargetOrderId, setMergeTargetOrderId] = useState('');
  const [splitModalOpen, setSplitModalOpen] = useState(false);
  const [splitMode, setSplitMode] = useState<'EQUAL' | 'ITEMS'>('EQUAL');
  const [splitParts, setSplitParts] = useState(2);
  const [splitItemIds, setSplitItemIds] = useState<string[]>([]);
  const [voidTarget, setVoidTarget] = useState<{ kotItemId: string; itemName: string } | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [pinModal, setPinModal] = useState<{
    mode: 'VOID' | 'REFUND' | 'DISCOUNT';
    title: string;
    subtitle: string;
    requireReason: boolean;
    defaultReason?: string;
    kotItemId?: string;
    orderId?: string;
    refundAmount?: number;
    openInvoiceAfter?: boolean;
  } | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState('');
  const [isOnline, setIsOnline] = useState(true);
  const [queuedOrders, setQueuedOrders] = useState<QueuedPosOrder[]>([]);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [combos, setCombos] = useState<Array<{ id: string; name: string; comboPrice: number; taxRate: number; items: Array<{ itemName: string; quantity: number }> }>>([]);
  const [comboQuantities, setComboQuantities] = useState<Record<string, number>>({});
  const [tableOpSaving, setTableOpSaving] = useState(false);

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

  const loadShift = useCallback(async (targetBranchId: string) => {
    if (!targetBranchId) return;
    try {
      const { data } = await api.get<{ current: { id: string; openingCash: number; openedAt: string; status: string } | null }>(
        `/shifts/current?branchId=${encodeURIComponent(targetBranchId)}`,
      );
      setCurrentShift(data.current ?? null);
    } catch {
      // ignore shift fetch error on initial mount
    }
  }, []);

  useEffect(() => {
    if (branch?.id) void loadShift(branch.id);
  }, [branch?.id, loadShift]);

  async function handleShiftSubmit(e: FormEvent) {
    e.preventDefault();
    if (!branch) return;
    const amount = Number(shiftCashInput);
    if (!Number.isFinite(amount) || amount < 0) return;
    setShiftBusy(true);
    setError('');
    try {
      if (!currentShift) {
        await api.post('/shifts/open', {
          branchId: branch.id,
          openingCash: amount,
          notes: shiftNotesInput.trim() || undefined,
        });
        setShiftNotice(`Shift opened with ₹${amount.toFixed(2)} opening cash.`);
      } else {
        await api.post(`/shifts/${encodeURIComponent(currentShift.id)}/close`, {
          actualCash: amount,
          notes: shiftNotesInput.trim() || undefined,
        });
        setShiftNotice(`Shift closed blindly with ₹${amount.toFixed(2)} counted cash.`);
      }
      setShiftModalOpen(false);
      setShiftCashInput('');
      setShiftNotesInput('');
      await loadShift(branch.id);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setShiftBusy(false);
    }
  }

  const loadBranchData = useCallback(async () => {
    if (!branch) return;
    setError('');
    setLoading(true);
    try {
      const [tableResponse, menuResponse, comboResponse] = await Promise.all([
        api.get<{ tables: DiningTable[] }>(`/tables/branches/${encodeURIComponent(branch.id)}/tables`),
        api.get<{ categories: MenuCategory[] }>(`/menu/${encodeURIComponent(branch.restaurantId)}?branchId=${encodeURIComponent(branch.id)}`),
        api.get<{ combos: Array<{ id: string; name: string; comboPrice: number; taxRate: number; items: Array<{ itemName: string; quantity: number }> }> }>(`/menu/${encodeURIComponent(branch.restaurantId)}/combos`).catch(() => ({ data: { combos: [] } })),
      ]);
      setTables(tableResponse.data.tables ?? []);
      setCategories(menuResponse.data.categories ?? []);
      setCombos(comboResponse.data.combos ?? []);
      setComboQuantities({});
      setTableId('');
      setQuantities({});
      setComboQuantities({});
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

  const handleSyncOfflineQueue = useCallback(async () => {
    if (getOfflineQueue().length === 0) return;
    setSyncingQueue(true);
    try {
      const res = await syncOfflineQueue((payload) => api.post('/orders/pos', payload));
      setQueuedOrders(res.remaining);
      if (res.syncedCount > 0) {
        setShiftNotice(`Synced ${res.syncedCount} offline order(s) to server.`);
        await loadOpenOrders();
      }
      if (res.lastError) {
        setError(`Offline sync paused: ${res.lastError}`);
      }
    } finally {
      setSyncingQueue(false);
    }
  }, [loadOpenOrders]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(navigator.onLine);
    setQueuedOrders(getOfflineQueue());

    const onOnline = () => {
      setIsOnline(true);
      void handleSyncOfflineQueue();
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [handleSyncOfflineQueue]);

  const refreshMenuOnly = useCallback(async () => {
    if (!branch) return;
    try {
      const menuResponse = await api.get<{ categories: MenuCategory[] }>(
        `/menu/${encodeURIComponent(branch.restaurantId)}?branchId=${encodeURIComponent(branch.id)}`,
      );
      setCategories(menuResponse.data.categories ?? []);
    } catch {
      // non-fatal
    }
  }, [branch]);

  useBranchStream(branchId, (event) => {
    if (event === 'menu.stock_changed') {
      void refreshMenuOnly();
    } else if (event === 'kot.created' || event === 'kot.updated' || event === 'kot.voided' || event === 'order.updated') {
      void loadOpenOrders();
    }
  });

  useEffect(() => {
    if (!branch) return;
    void loadOpenOrders();
    const timer = setInterval(() => {
      void loadOpenOrders();
      setNowMs(Date.now());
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
        combos: selectedCombos.map((c) => ({
          comboId: c.id,
          quantity: comboQuantities[c.id],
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
      setComboQuantities({});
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
    api.get<{ pointsBalance: number }>(`/coupons/loyalty/${encodeURIComponent(c.id)}`)
      .then(({ data }) => setLoyaltyPoints(data.pointsBalance || 0))
      .catch(() => setLoyaltyPoints(0));
  };

  const clearCustomer = () => {
    setCustomerId(null);
    setCustomerName('');
    setCustomerPhone('');
    setLoyaltyPoints(0);
    setRedeemPoints('');
  };

  async function applyCouponCode() {
    if (!branch || !couponCode.trim()) return;
    setCouponMsg('');
    try {
      const { data } = await api.post<{
        valid: boolean;
        coupon: { code: string; discountType: 'PERCENT' | 'FLAT' | 'BOGO'; value: number };
        discountAmount: number;
      }>('/coupons/validate', {
        branchId: branch.id,
        code: couponCode.trim(),
        subtotal: rawSubtotal,
      });
      setDiscountType(data.coupon.discountType === 'PERCENT' ? 'PERCENT' : 'FLAT');
      setDiscountValue(String(data.coupon.discountType === 'PERCENT' ? data.coupon.value : data.discountAmount));
      setDiscountReason(`Coupon: ${data.coupon.code}`);
      setCouponMsg(`Applied ${data.coupon.code} (-${money(data.discountAmount)})`);
    } catch (err) {
      setCouponMsg(getErrorMessage(err));
    }
  }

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
    const q = menuSearch.trim().toLowerCase();
    return allItems.filter((item) => {
      const matchesCategory = selectedCategory === 'ALL' || item.categoryId === selectedCategory;
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        (item.shortCode && item.shortCode.toLowerCase().includes(q)) ||
        (item.description && item.description.toLowerCase().includes(q));
      return matchesCategory && matchesSearch;
    });
  }, [allItems, selectedCategory, menuSearch]);

  function hasCustomizations(item: MenuItem): boolean {
    return Boolean((item.variants && item.variants.length > 0) || (item.addonGroups && item.addonGroups.length > 0));
  }

  function handleItemTap(item: MenuItem) {
    if (item.isAvailable === false) return;
    if (hasCustomizations(item)) {
      setCustomizingItem(item);
      return;
    }
    changeQuantity(item.id, 1);
  }

  function handleShortCodeKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const q = menuSearch.trim().toLowerCase();
    if (!q) return;

    const exactCode = allItems.find(
      (it) => it.shortCode && it.shortCode.toLowerCase() === q && it.isAvailable !== false,
    );
    const target = exactCode ?? (filteredItems.length === 1 && filteredItems[0].isAvailable !== false ? filteredItems[0] : null);
    if (target) {
      handleItemTap(target);
      setMenuSearch('');
    }
  }

  function formatElapsed(iso?: string | null): string {
    if (!iso) return '0m';
    const mins = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 60000));
    if (mins < 60) return `${mins}m`;
    return `${Math.floor(mins / 60)}h ${mins % 60}m`;
  }

  async function markTableAvailable(tableIdToFree: string) {
    if (!branch) return;
    try {
      await api.patch(
        `/tables/branches/${encodeURIComponent(branch.id)}/tables/${encodeURIComponent(tableIdToFree)}`,
        { status: 'available' },
      );
      await loadBranchData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleTransferTable(e: FormEvent) {
    e.preventDefault();
    if (!activeRunningOrder || !transferTargetTableId) return;
    setTableOpSaving(true);
    setError('');
    try {
      await api.post(`/orders/${encodeURIComponent(activeRunningOrder.id)}/transfer-table`, {
        targetTableId: transferTargetTableId,
      });
      setTransferModalOpen(false);
      setTransferTargetTableId('');
      await loadOpenOrders();
      await loadBranchData();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setTableOpSaving(false);
    }
  }

  async function handleMergeOrders(e: FormEvent) {
    e.preventDefault();
    if (!activeRunningOrder || !mergeTargetOrderId) return;
    setTableOpSaving(true);
    setError('');
    try {
      await api.post('/orders/merge', {
        sourceOrderId: activeRunningOrder.id,
        targetOrderId: mergeTargetOrderId,
      });
      setMergeModalOpen(false);
      setMergeTargetOrderId('');
      exitRunningOrder();
      await loadOpenOrders();
      await loadBranchData();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setTableOpSaving(false);
    }
  }

  async function handleSplitOrder(e: FormEvent) {
    e.preventDefault();
    if (!activeRunningOrder) return;
    setTableOpSaving(true);
    setError('');
    try {
      await api.post(`/orders/${encodeURIComponent(activeRunningOrder.id)}/split`, {
        mode: splitMode,
        equalParts: splitMode === 'EQUAL' ? splitParts : undefined,
        itemIds: splitMode === 'ITEMS' ? splitItemIds : undefined,
      });
      setSplitModalOpen(false);
      setSplitItemIds([]);
      await loadOpenOrders();
      await loadBranchData();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setTableOpSaving(false);
    }
  }

  async function handleVoidKotItem(e: FormEvent) {
    e.preventDefault();
    if (!voidTarget || !voidReason.trim()) return;
    if (branch?.role === 'CASHIER') {
      setPinError('');
      setPinModal({
        mode: 'VOID',
        title: 'Manager Approval: Void KOT Item',
        subtitle: `Item: ${voidTarget.itemName}`,
        requireReason: true,
        defaultReason: voidReason.trim(),
        kotItemId: voidTarget.kotItemId,
      });
      setVoidTarget(null);
      return;
    }
    setTableOpSaving(true);
    setError('');
    try {
      await api.post(`/kots/items/${encodeURIComponent(voidTarget.kotItemId)}/void`, {
        reason: voidReason.trim(),
      });
      setVoidTarget(null);
      setVoidReason('');
      await loadOpenOrders();
      await loadBranchData();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setTableOpSaving(false);
    }
  }

  async function handleManagerPinConfirm({ pin, reason }: { pin: string; reason: string }) {
    if (!pinModal) return;
    setPinBusy(true);
    setPinError('');
    try {
      if (pinModal.mode === 'VOID' && pinModal.kotItemId) {
        await api.post(`/kots/items/${encodeURIComponent(pinModal.kotItemId)}/void`, {
          reason: reason || pinModal.defaultReason || 'Voided at POS',
          managerPin: pin,
        });
        setVoidReason('');
        setPinModal(null);
        await loadOpenOrders();
        await loadBranchData();
      } else if (pinModal.mode === 'REFUND' && pinModal.orderId && pinModal.refundAmount) {
        await api.post(`/orders/${encodeURIComponent(pinModal.orderId)}/refund`, {
          amount: pinModal.refundAmount,
          reason: reason || 'Customer refund',
          method: 'CASH',
          managerPin: pin,
        });
        setShowPaymentModal(false);
        setPinModal(null);
        setShiftNotice(`Refund of ₹${pinModal.refundAmount.toFixed(2)} processed.`);
        await loadOpenOrders();
        await loadBranchData();
      } else if (pinModal.mode === 'DISCOUNT') {
        const openInvoice = Boolean(pinModal.openInvoiceAfter);
        setPinModal(null);
        await createPosOrderCore(openInvoice, pin);
      }
    } catch (err) {
      setPinError(getErrorMessage(err));
    } finally {
      setPinBusy(false);
    }
  }

  const selectedItems = allItems.filter((item) => (quantities[item.id] ?? 0) > 0);

  const configuredPrice = (item: MenuItem) => {
    const variantDelta = Number(item.variants?.find((v) => v.id === variants[item.id])?.priceDelta ?? 0);
    const addonsDelta = (item.addonGroups ?? [])
      .flatMap((g) => g.addons)
      .filter((a) => (addons[item.id] ?? []).includes(a.id))
      .reduce((sum, a) => sum + Number(a.priceDelta), 0);
    return Number(item.price) + variantDelta + addonsDelta;
  };

  const selectedCombos = combos.filter((c) => (comboQuantities[c.id] ?? 0) > 0);
  const rawSubtotal =
    selectedItems.reduce((sum, item) => sum + configuredPrice(item) * quantities[item.id], 0) +
    selectedCombos.reduce((sum, c) => sum + Number(c.comboPrice) * comboQuantities[c.id], 0);

  // Discount calculation
  const numericDiscountVal = Number(discountValue) || 0;
  const calculatedDiscount = discountType === 'PERCENT'
    ? Math.round(rawSubtotal * (numericDiscountVal / 100) * 100) / 100
    : Math.min(rawSubtotal, numericDiscountVal);

  const discountRatio = rawSubtotal > 0 ? Math.max(0, (rawSubtotal - calculatedDiscount) / rawSubtotal) : 1;
  const estimatedTax =
    selectedItems.reduce((sum, item) => {
      const itemTotal = configuredPrice(item) * quantities[item.id];
      return sum + (itemTotal * discountRatio * (item.taxRate / 100));
    }, 0) +
    selectedCombos.reduce((sum, c) => {
      const comboTotal = Number(c.comboPrice) * comboQuantities[c.id];
      return sum + (comboTotal * discountRatio * (Number(c.taxRate) / 100));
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

  async function createPosOrderCore(openInvoiceAfter = false, managerPinOverride?: string) {
    if (!branch || (selectedItems.length === 0 && selectedCombos.length === 0)) return;
    if (orderType === 'DINE_IN' && !tableId) {
      setError('Please select an available table for Dine-In orders.');
      return;
    }

    if (
      branch.role === 'CASHIER' &&
      !managerPinOverride &&
      numericDiscountVal > 0 &&
      rawSubtotal > 0 &&
      (calculatedDiscount / rawSubtotal) * 100 > 10
    ) {
      setPinError('');
      setPinModal({
        mode: 'DISCOUNT',
        title: 'Manager Approval: Above-Cap Discount',
        subtitle: `Discount exceeds 10% cashier cap (${((calculatedDiscount / rawSubtotal) * 100).toFixed(1)}%)`,
        requireReason: false,
        defaultReason: discountReason.trim(),
        openInvoiceAfter,
      });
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
        managerPin: managerPinOverride || undefined,
        items: selectedItems.map((item) => ({
          menuItemId: item.id,
          quantity: quantities[item.id],
          variantId: variants[item.id] || null,
          addonIds: addons[item.id] ?? [],
          instructions: instructions[item.id]?.trim() || null,
        })),
        combos: selectedCombos.map((c) => ({
          comboId: c.id,
          quantity: comboQuantities[c.id],
        })),
      };

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        enqueueOfflineOrder(payload, `${orderType} (${selectedItems.length} items)`);
        setQueuedOrders(getOfflineQueue());
        setQuantities({});
        setInstructions({});
        setDiscountValue('');
        setDiscountReason('');
        setServiceCharge('');
        setMobileCartOpen(false);
        setShiftNotice('Offline Mode: Order queued locally and will auto-sync when online.');
        return;
      }

      const { data } = await api.post<CreatedOrder>('/orders/pos', payload);
      setSuccess(data);
      let dispatchedKot = '';
      if (branch && ['OWNER', 'BRANCH_MANAGER', 'WAITER'].includes(branch.role)) {
        try {
          const { data: kotData } = await api.post<{ kotNumber: string }>(
            `/kots/orders/${encodeURIComponent(data.id)}`
          );
          dispatchedKot = kotData.kotNumber;
        } catch {
          // Keep manual Send KOT button available if auto-dispatch fails
        }
      }
      setKotNumber(dispatchedKot);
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
      setComboQuantities({});
      setInstructions({});
      setMobileCartOpen(false);
      await loadOpenOrders();
      await loadBranchData();
      if (openInvoiceAfter) {
        router.push(`/dashboard/orders/${encodeURIComponent(data.id)}/invoice`);
      }
    } catch (err: unknown) {
      const hasResponse = Boolean(err && typeof err === 'object' && 'response' in err && (err as { response?: unknown }).response);
      if (!hasResponse && branch) {
        const fallbackPayload = {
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
        enqueueOfflineOrder(fallbackPayload, `${orderType} (${selectedItems.length} items)`);
        setQueuedOrders(getOfflineQueue());
        setQuantities({});
        setInstructions({});
        setMobileCartOpen(false);
        setShiftNotice('Network unreachable: Order queued locally and will auto-sync when online.');
      } else {
        setError(getErrorMessage(err));
      }
    } finally {
      setSaving(false);
    }
  }

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await createPosOrderCore(false);
  }

  async function handleSaveAndPrintBill() {
    if (activeRunningOrder) {
      if (selectedItems.length > 0) {
        await handleAppendItemsToRunningOrder();
      }
      router.push(`/dashboard/orders/${encodeURIComponent(activeRunningOrder.id)}/invoice`);
      return;
    }
    if (selectedItems.length > 0) {
      await createPosOrderCore(true);
      return;
    }
    if (success) {
      router.push(`/dashboard/orders/${encodeURIComponent(success.id)}/invoice`);
    }
  }

  // Petpooja-style global keyboard shortcuts (F2, F4, F8, Esc)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (customizingItem) {
          setCustomizingItem(null);
          return;
        }
        if (showPaymentModal) {
          setShowPaymentModal(false);
          return;
        }
        if (quickAddModal) {
          setQuickAddModal(false);
          return;
        }
        setMenuSearch('');
        searchInputRef.current?.focus();
        return;
      }

      if (e.key === 'F2') {
        e.preventDefault();
        if (saving) return;
        if (activeRunningOrder) {
          if (selectedItems.length > 0) void handleAppendItemsToRunningOrder();
          else if (activeRunningOrder.unsentItemCount > 0) void handleDispatchPendingKot(activeRunningOrder.id);
        } else if (selectedItems.length > 0) {
          void createPosOrderCore(false);
        }
      } else if (e.key === 'F4') {
        e.preventDefault();
        if (saving) return;
        void handleSaveAndPrintBill();
      } else if (e.key === 'F8') {
        e.preventDefault();
        if (activeRunningOrder) {
          openPaymentModalFor(activeRunningOrder as unknown as CreatedOrder);
        } else if (success && success.paymentStatus !== 'PAID') {
          openPaymentModalFor(success);
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  async function sendKot() {
    if (!success) return;
    setSaving(true);
    setError('');
    try {
      const { data } = await api.post<{ kotNumber: string }>(`/kots/orders/${encodeURIComponent(success.id)}`);
      setKotNumber(data.kotNumber);
      await loadOpenOrders();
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
      const redeemVal = Math.max(0, Math.floor(Number(redeemPoints) || 0));
      if (validRows.length === 0 && redeemVal <= 0) {
        throw new Error('Enter a valid payment amount greater than zero');
      }

      const { data } = await api.post<{
        invoiceNumber: string | null;
        paymentStatus: string;
        pointsEarned?: number;
      }>(`/orders/${encodeURIComponent(billingOrder.id)}/payments`, {
        payments: validRows.map((r) => ({
          method: r.method,
          amount: Number(r.amount),
          providerRef: r.providerRef.trim() || null,
        })),
        redeemPoints: redeemVal,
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

        <div className="flex flex-wrap items-center gap-2.5">
          {branch && (
            <>
              <button
                type="button"
                onClick={() => {
                  setShiftNotice('');
                  setShiftCashInput('');
                  setShiftNotesInput('');
                  setShiftModalOpen(true);
                }}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold shadow-xs transition ${
                  currentShift
                    ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                }`}
              >
                <Banknote size={14} />
                <span>{currentShift ? 'Blind Close Shift' : 'Open Shift'}</span>
              </button>
              {['OWNER', 'BRANCH_MANAGER'].includes(branch.role) && (
                <Link
                  href="/dashboard/shifts"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E7E2DA] bg-white px-3.5 py-2 text-xs font-semibold text-[#1F1A17] shadow-xs transition hover:bg-[#FAF7F2]"
                >
                  <Banknote size={14} className="text-[#C26D3A]" /> Shifts / Z-Report
                </Link>
              )}
              <Link
                href={`/display/tokens/${encodeURIComponent(branch.id)}`}
                target="_blank"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E7E2DA] bg-white px-3.5 py-2 text-xs font-semibold text-[#1F1A17] shadow-xs transition hover:bg-[#FAF7F2]"
              >
                <Eye size={14} className="text-emerald-700" /> Token TV
              </Link>
            </>
          )}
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

      {(!isOnline || queuedOrders.length > 0) && (
        <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-950 shadow-xs">
          <span>
            {!isOnline ? 'Offline Mode' : 'Pending Sync'} — {queuedOrders.length} order{queuedOrders.length === 1 ? '' : 's'} queued
          </span>
          {queuedOrders.length > 0 && isOnline && (
            <button
              type="button"
              disabled={syncingQueue}
              onClick={() => void handleSyncOfflineQueue()}
              className="rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              {syncingQueue ? 'Syncing…' : 'Sync Now'}
            </button>
          )}
        </div>
      )}

      {error && (
        <div role="alert" className="mb-6 flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50/80 px-4 py-3 text-xs text-rose-800 shadow-xs">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="p-1 hover:text-rose-950">
            <X size={14} />
          </button>
        </div>
      )}

      {shiftNotice && (
        <div role="status" className="mb-6 flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-xs font-semibold text-emerald-900 shadow-xs">
          <span>{shiftNotice}</span>
          <button type="button" onClick={() => setShiftNotice('')} className="p-1 hover:text-emerald-950">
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

      {/* POS Mode Switcher: Menu vs Floor Map vs Running Tables */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-[#F2EDE4] pb-3">
        <div className="flex flex-wrap items-center gap-2">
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
            onClick={() => setPosViewMode('FLOOR_MAP')}
            className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-bold transition flex items-center gap-2 ${
              posViewMode === 'FLOOR_MAP'
                ? 'bg-sky-700 text-white shadow-xs'
                : 'border border-[#E7E2DA] bg-white text-[#78716C] hover:bg-[#FAF7F2]'
            }`}
          >
            <LayoutGrid size={14} /> Floor Map ({tables.length})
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

        <div className="hidden xl:flex items-center gap-2 text-[11px] text-[#78716C]">
          <Keyboard size={14} className="text-[#C26D3A]" />
          <span><kbd className="rounded border border-[#E7E2DA] bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#1F1A17]">F2</kbd> KOT</span>
          <span><kbd className="rounded border border-[#E7E2DA] bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#1F1A17]">F4</kbd> Bill</span>
          <span><kbd className="rounded border border-[#E7E2DA] bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#1F1A17]">F8</kbd> Pay</span>
          <span><kbd className="rounded border border-[#E7E2DA] bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#1F1A17]">Esc</kbd> Clear</span>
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

      {posViewMode === 'FLOOR_MAP' ? (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#1F1A17] flex items-center gap-2">
                <LayoutGrid size={18} className="text-sky-700" /> Live Floor Map
              </h2>
              <p className="mt-0.5 text-xs text-[#78716C]">
                Tap an Available table to start an order, or tap a Running table to add items or settle the bill.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E2DA] bg-white px-2.5 py-1 text-[#1F1A17]">
                <span className="size-2.5 rounded-full border border-stone-300 bg-white" /> Available
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-sky-900">
                <span className="size-2.5 rounded-full bg-sky-500" /> Running KOT
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-emerald-900">
                <span className="size-2.5 rounded-full bg-emerald-500" /> Bill Printed
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-amber-900">
                <span className="size-2.5 rounded-full bg-amber-400" /> Cleaning
              </span>
              <button
                type="button"
                onClick={() => { void loadBranchData(); void loadOpenOrders(); }}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#E7E2DA] bg-white px-2.5 py-1 text-xs font-semibold text-[#1F1A17] hover:bg-[#FAF7F2]"
              >
                <RotateCcw size={12} /> Refresh
              </button>
            </div>
          </div>

          {Array.from(new Set(tables.map((t) => t.areaName || 'Main Dining'))).map((area) => {
            const areaTables = tables.filter((t) => (t.areaName || 'Main Dining') === area);
            return (
              <div key={area} className="rounded-2xl border border-[#E7E2DA] bg-white p-5 shadow-xs">
                <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#78716C]">{area}</h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                  {areaTables.map((t) => {
                    const openOrd = openOrders.find((o) => o.tableId === t.id) ?? null;
                    const hasOpen = Boolean(t.openOrderId || openOrd);
                    const isBillPrinted = Boolean(t.billPrinted);
                    const isCleaning = !hasOpen && t.status === 'cleaning';
                    const runningTotal = openOrd ? openOrd.grandTotal : (t.runningTotal ?? 0);
                    const itemCount = openOrd ? openOrd.items.reduce((s, i) => s + i.quantity, 0) : (t.itemCount ?? 0);
                    const openedAt = openOrd ? openOrd.createdAt : t.openedAt;

                    let cardStyle = 'border-[#E7E2DA] bg-white text-[#1F1A17] hover:border-[#C26D3A]';
                    let statusLabel = `${t.capacity} seats · Available`;
                    if (hasOpen && isBillPrinted) {
                      cardStyle = 'border-emerald-400 bg-emerald-50 text-emerald-950 hover:border-emerald-600';
                      statusLabel = 'Bill Printed';
                    } else if (hasOpen) {
                      cardStyle = 'border-sky-400 bg-sky-50 text-sky-950 hover:border-sky-600';
                      statusLabel = `Running · ${formatElapsed(openedAt)}`;
                    } else if (isCleaning) {
                      cardStyle = 'border-amber-300 bg-amber-50 text-amber-950';
                      statusLabel = 'Cleaning';
                    }

                    return (
                      <div
                        key={t.id}
                        onClick={() => {
                          if (hasOpen && openOrd) {
                            selectRunningOrder(openOrd);
                          } else if (!hasOpen && t.status === 'available') {
                            exitRunningOrder();
                            setOrderType('DINE_IN');
                            setTableId(t.id);
                            setPosViewMode('NEW_ORDER');
                          }
                        }}
                        className={`cursor-pointer rounded-2xl border-2 p-3.5 transition shadow-xs hover:shadow-md flex flex-col justify-between min-h-[116px] ${cardStyle}`}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-base font-extrabold">T{t.tableNumber}</span>
                          {hasOpen && (
                            <span className="font-mono text-xs font-extrabold">{money(runningTotal)}</span>
                          )}
                        </div>
                        <div className="mt-2">
                          <p className="text-[11px] font-bold">{statusLabel}</p>
                          {hasOpen && (
                            <p className="text-[10px] opacity-80">{itemCount} item{itemCount !== 1 ? 's' : ''}</p>
                          )}
                          {isCleaning && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void markTableAvailable(t.id);
                              }}
                              className="mt-1.5 w-full rounded-lg bg-amber-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-amber-700"
                            >
                              Mark Available
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </section>
      ) : posViewMode === 'RUNNING_TABLES' ? (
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

            {combos.length > 0 && (
              <div className="rounded-2xl border border-[#E7E2DA] bg-white p-3.5 shadow-xs">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#C26D3A] mb-2">
                  Active Combo Meals
                </p>
                <div className="flex flex-wrap gap-2">
                  {combos.map((c) => {
                    const qty = comboQuantities[c.id] ?? 0;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setComboQuantities((prev) => ({ ...prev, [c.id]: (prev[c.id] ?? 0) + 1 }))}
                        className={`rounded-xl border px-3 py-2 text-left text-xs transition active:scale-95 ${
                          qty > 0
                            ? 'border-[#C26D3A] bg-[#C26D3A]/10 text-[#1F1A17]'
                            : 'border-[#E7E2DA] bg-[#FAF7F2] text-[#1F1A17] hover:border-[#C26D3A]'
                        }`}
                      >
                        <span className="font-bold">{c.name}</span>
                        <span className="ml-2 font-mono font-extrabold text-[#C26D3A]">₹{Number(c.comboPrice).toFixed(0)}</span>
                        {qty > 0 && (
                          <span className="ml-2 rounded-full bg-[#C26D3A] px-1.5 py-0.5 text-[10px] font-bold text-white">
                            ×{qty}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Top Bar: Always-Ready Search / Short-Code + Category Pills */}
            <div className="rounded-2xl border border-[#E7E2DA] bg-white p-4 shadow-xs">
              <div className="relative mb-3">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#78716C]" size={16} />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  onKeyDown={handleShortCodeKeyDown}
                  placeholder="Type Short Code (e.g. 101, CC) + Enter for +1, or search dishes..."
                  className="min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] pl-10 pr-20 text-xs font-medium text-[#1F1A17] outline-none transition placeholder:text-[#A8A29E] focus:border-[#C26D3A] focus:bg-white"
                />
                {menuSearch ? (
                  <button
                    type="button"
                    onClick={() => setMenuSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#78716C] hover:text-[#1F1A17]"
                  >
                    <X size={14} />
                  </button>
                ) : (
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded border border-[#E7E2DA] bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#78716C]">
                    Enter ↵
                  </span>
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
                  const customizable = hasCustomizations(item);

                  return (
                    <article
                      key={item.id}
                      onClick={() => handleItemTap(item)}
                      className={`cursor-pointer select-none flex flex-col justify-between rounded-2xl border p-4 transition duration-150 ${
                        isSelected
                          ? 'border-[#C26D3A] bg-[#C26D3A]/5 shadow-xs'
                          : 'border-[#E7E2DA] bg-white hover:border-[#C26D3A]/50 hover:shadow-xs'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {item.shortCode && (
                                <span className="rounded bg-[#1F1A17] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                                  {item.shortCode}
                                </span>
                              )}
                              <h4 className="font-bold text-sm text-[#1F1A17]">{item.name}</h4>
                            </div>
                            <span className="text-[11px] font-medium text-[#78716C]">{item.categoryName}</span>
                          </div>
                          {item.isAvailable === false ? (
                            <span className="shrink-0 rounded-md bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                              Sold Out
                            </span>
                          ) : customizable ? (
                            <span className="shrink-0 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              Options
                            </span>
                          ) : null}
                        </div>

                        {item.description && (
                          <p className="mt-1 line-clamp-2 text-xs text-[#78716C]">{item.description}</p>
                        )}
                      </div>

                      <div className="mt-3 pt-2.5 border-t border-[#F2EDE4]">
                        {/* Price & Quantity Stepper */}
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="font-mono text-base font-bold text-[#1F1A17]">{money(price)}</div>
                            <span className="text-[10px] text-[#A8A29E]">Tax {Number(item.taxRate)}%</span>
                          </div>

                          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                            {isSelected ? (
                              <div className="flex items-center rounded-xl border border-[#C26D3A] bg-white p-0.5 shadow-xs">
                                <button
                                  type="button"
                                  onClick={() => changeQuantity(item.id, -1)}
                                  className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[#C26D3A] transition hover:bg-[#C26D3A]/10 active:scale-95"
                                  aria-label="Decrease quantity"
                                >
                                  <Minus size={14} />
                                </button>
                                <span className="w-7 text-center font-mono text-xs font-bold text-[#1F1A17]">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleItemTap(item)}
                                  className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[#C26D3A] transition hover:bg-[#C26D3A]/10 active:scale-95"
                                  aria-label="Increase quantity"
                                >
                                  <Plus size={14} />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleItemTap(item)}
                                disabled={item.isAvailable === false}
                                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-[#FAF7F2] px-3 py-1.5 text-xs font-bold text-[#C26D3A] transition hover:bg-[#C26D3A] hover:text-white disabled:cursor-not-allowed disabled:opacity-40 active:scale-95"
                              >
                                <Plus size={14} /> Add
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Special instructions when selected */}
                        {isSelected && (
                          <div className="mt-2" onClick={(e) => e.stopPropagation()}>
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
                          <p className={`truncate font-medium ${it.isVoided ? 'line-through text-rose-600' : 'text-[#1F1A17]'}`}>
                            <strong className="font-mono text-[#C26D3A] mr-1">{it.quantity}×</strong>
                            {it.itemName}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono text-[11px] font-bold text-[#1F1A17]">
                            {it.isVoided ? '₹0.00' : money(it.lineTotal)}
                          </span>
                          {it.isVoided ? (
                            <span className="rounded bg-rose-100 px-1 text-[9px] font-bold text-rose-800">
                              VOIDED
                            </span>
                          ) : (
                            <>
                              <span
                                className={`rounded px-1 text-[9px] font-bold ${
                                  it.kotSent ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'
                                }`}
                              >
                                {it.kotSent ? 'KOT Sent' : 'Unsent'}
                              </span>
                              {it.kotItemId && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setVoidTarget({ kotItemId: it.kotItemId!, itemName: it.itemName });
                                    setVoidReason('');
                                  }}
                                  className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold text-rose-700 hover:bg-rose-100"
                                  title="Void KOT Item"
                                >
                                  Void
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Table Operations Bar: Transfer / Merge / Split */}
                  <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setTransferTargetTableId(availableTables[0]?.id || '');
                        setTransferModalOpen(true);
                      }}
                      className="rounded-lg border border-[#E7E2DA] bg-white px-2 py-1.5 text-[11px] font-bold text-[#1F1A17] hover:bg-[#FAF7F2]"
                    >
                      Transfer
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const other = openOrders.find((o) => o.id !== activeRunningOrder.id);
                        setMergeTargetOrderId(other?.id || '');
                        setMergeModalOpen(true);
                      }}
                      disabled={openOrders.length < 2}
                      className="rounded-lg border border-[#E7E2DA] bg-white px-2 py-1.5 text-[11px] font-bold text-[#1F1A17] hover:bg-[#FAF7F2] disabled:opacity-40"
                    >
                      Merge
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSplitMode('EQUAL');
                        setSplitParts(2);
                        setSplitItemIds([]);
                        setSplitModalOpen(true);
                      }}
                      className="rounded-lg border border-[#E7E2DA] bg-white px-2 py-1.5 text-[11px] font-bold text-[#1F1A17] hover:bg-[#FAF7F2]"
                    >
                      Split Bill
                    </button>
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
                        <span className="inline-flex items-center gap-1.5">Send New KOT (KOT #{activeRunningOrder.kotCount + 1}) <kbd className="rounded bg-white/20 px-1.5 py-0.5 font-mono text-[10px]">F2</kbd></span>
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
                    <Banknote size={15} /> Settle Bill & Collect Payment ({money(activeRunningOrder.grandTotal)}) <kbd className="rounded border border-[#C26D3A]/40 px-1.5 py-0.5 font-mono text-[10px]">F8</kbd>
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

                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder="Promo / Coupon code (e.g. CAFE20)"
                      value={couponCode}
                      onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                      className="flex-1 rounded-lg border border-[#E7E2DA] bg-white px-2.5 py-1.5 font-mono text-xs uppercase outline-none focus:border-[#C26D3A]"
                    />
                    <button
                      type="button"
                      onClick={() => void applyCouponCode()}
                      disabled={!couponCode.trim() || rawSubtotal <= 0}
                      className="rounded-lg bg-[#1F1A17] px-3 py-1.5 text-[11px] font-bold text-white disabled:opacity-40"
                    >
                      Apply
                    </button>
                  </div>
                  {couponMsg && <p className="text-[11px] font-semibold text-[#C26D3A]">{couponMsg}</p>}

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

                {/* Submit Action with Petpooja Hotkeys */}
                <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="submit"
                    disabled={saving || (orderType === 'DINE_IN' && !tableId) || selectedItems.length === 0 || loading}
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#C26D3A] px-3 py-3 text-xs font-bold text-white shadow-md transition hover:bg-[#b05f2f] disabled:cursor-not-allowed disabled:opacity-40 active:scale-98"
                  >
                    {saving ? (
                      <>
                        <LoaderCircle size={15} className="animate-spin" /> Saving…
                      </>
                    ) : (
                      <>
                        <span>Save & KOT</span>
                        <kbd className="rounded bg-white/20 px-1.5 py-0.5 font-mono text-[10px]">F2</kbd>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleSaveAndPrintBill()}
                    disabled={saving || (orderType === 'DINE_IN' && !tableId) || selectedItems.length === 0 || loading}
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1F1A17] px-3 py-3 text-xs font-bold text-white shadow-md transition hover:bg-[#332b27] disabled:cursor-not-allowed disabled:opacity-40 active:scale-98"
                  >
                    <Printer size={14} />
                    <span>Save & Print</span>
                    <kbd className="rounded bg-white/20 px-1.5 py-0.5 font-mono text-[10px]">F4</kbd>
                  </button>
                </div>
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

      {/* Transfer Table Modal */}
      {transferModalOpen && activeRunningOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl border border-[#E7E2DA]">
            <div className="flex items-center justify-between border-b border-[#F2EDE4] pb-3">
              <h3 className="text-base font-bold text-[#1F1A17]">Transfer Table</h3>
              <button type="button" onClick={() => setTransferModalOpen(false)} className="rounded-lg p-1 text-[#78716C] hover:bg-[#FAF7F2]"><X size={18} /></button>
            </div>
            <form onSubmit={handleTransferTable} className="mt-4 space-y-4">
              <p className="text-xs text-[#78716C]">
                Move Order <strong className="font-mono text-[#1F1A17]">#{activeRunningOrder.orderNumber}</strong> from <strong>Table {activeRunningOrder.tableNumber}</strong> to:
              </p>
              <select
                required
                value={transferTargetTableId}
                onChange={(e) => setTransferTargetTableId(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3 text-xs font-semibold text-[#1F1A17] outline-none focus:border-[#C26D3A]"
              >
                <option value="">Select available table...</option>
                {availableTables.map((t) => (
                  <option key={t.id} value={t.id}>T{t.tableNumber} · {t.areaName} ({t.capacity} seats)</option>
                ))}
              </select>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setTransferModalOpen(false)} className="rounded-xl border border-[#E7E2DA] px-4 py-2 text-xs font-semibold text-[#78716C]">Cancel</button>
                <button type="submit" disabled={tableOpSaving || !transferTargetTableId} className="rounded-xl bg-[#C26D3A] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                  {tableOpSaving ? 'Moving…' : 'Confirm Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Merge Tables Modal */}
      {mergeModalOpen && activeRunningOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl border border-[#E7E2DA]">
            <div className="flex items-center justify-between border-b border-[#F2EDE4] pb-3">
              <h3 className="text-base font-bold text-[#1F1A17]">Merge Running Tables</h3>
              <button type="button" onClick={() => setMergeModalOpen(false)} className="rounded-lg p-1 text-[#78716C] hover:bg-[#FAF7F2]"><X size={18} /></button>
            </div>
            <form onSubmit={handleMergeOrders} className="mt-4 space-y-4">
              <p className="text-xs text-[#78716C]">
                Merge all items & KOTs from <strong>Table {activeRunningOrder.tableNumber}</strong> into:
              </p>
              <select
                required
                value={mergeTargetOrderId}
                onChange={(e) => setMergeTargetOrderId(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3 text-xs font-semibold text-[#1F1A17] outline-none focus:border-[#C26D3A]"
              >
                <option value="">Select target running order...</option>
                {openOrders.filter((o) => o.id !== activeRunningOrder.id).map((o) => (
                  <option key={o.id} value={o.id}>Table {o.tableNumber} · #{o.orderNumber} ({money(o.grandTotal)})</option>
                ))}
              </select>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setMergeModalOpen(false)} className="rounded-xl border border-[#E7E2DA] px-4 py-2 text-xs font-semibold text-[#78716C]">Cancel</button>
                <button type="submit" disabled={tableOpSaving || !mergeTargetOrderId} className="rounded-xl bg-[#1F1A17] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                  {tableOpSaving ? 'Merging…' : 'Merge Orders'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Split Bill Modal */}
      {splitModalOpen && activeRunningOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-[#E7E2DA]">
            <div className="flex items-center justify-between border-b border-[#F2EDE4] pb-3">
              <h3 className="text-base font-bold text-[#1F1A17]">Split Bill · Table {activeRunningOrder.tableNumber}</h3>
              <button type="button" onClick={() => setSplitModalOpen(false)} className="rounded-lg p-1 text-[#78716C] hover:bg-[#FAF7F2]"><X size={18} /></button>
            </div>
            <form onSubmit={handleSplitOrder} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setSplitMode('EQUAL')} className={`rounded-xl py-2 text-xs font-bold border ${splitMode === 'EQUAL' ? 'bg-[#C26D3A] text-white border-[#C26D3A]' : 'bg-[#FAF7F2] text-[#78716C] border-[#E7E2DA]'}`}>Equal Split</button>
                <button type="button" onClick={() => setSplitMode('ITEMS')} className={`rounded-xl py-2 text-xs font-bold border ${splitMode === 'ITEMS' ? 'bg-[#C26D3A] text-white border-[#C26D3A]' : 'bg-[#FAF7F2] text-[#78716C] border-[#E7E2DA]'}`}>By Items</button>
              </div>
              {splitMode === 'EQUAL' ? (
                <div>
                  <label className="block text-xs font-semibold text-[#78716C] mb-1">Number of Bills</label>
                  <input type="number" min={2} max={10} value={splitParts} onChange={(e) => setSplitParts(Number(e.target.value))} className="min-h-[40px] w-full rounded-xl border border-[#E7E2DA] px-3 text-sm font-mono font-bold" />
                </div>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-1.5 border border-[#E7E2DA] rounded-xl p-2.5">
                  {activeRunningOrder.items.filter((i) => !i.isVoided).map((it) => {
                    const checked = splitItemIds.includes(it.id);
                    return (
                      <label key={it.id} className="flex items-center justify-between text-xs cursor-pointer py-1">
                        <span className="flex items-center gap-2">
                          <input type="checkbox" checked={checked} onChange={() => setSplitItemIds((curr) => checked ? curr.filter((id) => id !== it.id) : [...curr, it.id])} />
                          <span>{it.quantity}× {it.itemName}</span>
                        </span>
                        <span className="font-mono font-bold">{money(it.lineTotal)}</span>
                      </label>
                    );
                  })}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setSplitModalOpen(false)} className="rounded-xl border border-[#E7E2DA] px-4 py-2 text-xs font-semibold text-[#78716C]">Cancel</button>
                <button type="submit" disabled={tableOpSaving || (splitMode === 'ITEMS' && splitItemIds.length === 0)} className="rounded-xl bg-[#C26D3A] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                  {tableOpSaving ? 'Splitting…' : 'Confirm Split'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Anti-Theft Void KOT Item Modal */}
      {voidTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl border border-rose-200">
            <div className="flex items-center justify-between border-b border-[#F2EDE4] pb-3">
              <h3 className="text-base font-bold text-rose-800">Void KOT Item</h3>
              <button type="button" onClick={() => setVoidTarget(null)} className="rounded-lg p-1 text-[#78716C] hover:bg-[#FAF7F2]"><X size={18} /></button>
            </div>
            <form onSubmit={handleVoidKotItem} className="mt-4 space-y-4">
              <p className="text-xs text-[#78716C]">
                Voiding <strong className="text-[#1F1A17]">{voidTarget.itemName}</strong> will cancel it in Kitchen and log this action for Owner audit.
              </p>
              <div>
                <label className="block text-xs font-bold text-[#1F1A17] mb-1">Void Reason <span className="text-rose-500">*</span></label>
                <input
                  type="text"
                  required
                  minLength={2}
                  placeholder="e.g. Guest cancelled, wrong entry, spilled..."
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-[#E7E2DA] px-3 text-xs outline-none focus:border-rose-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setVoidTarget(null)} className="rounded-xl border border-[#E7E2DA] px-4 py-2 text-xs font-semibold text-[#78716C]">Cancel</button>
                <button type="submit" disabled={tableOpSaving || voidReason.trim().length < 2} className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50">
                  {tableOpSaving ? 'Voiding…' : 'Confirm Void'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Item Customization Modal (Variants & Add-ons) */}
      {customizingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-[#E7E2DA]">
            <div className="flex items-start justify-between border-b border-[#F2EDE4] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#1F1A17]">{customizingItem.name}</h3>
                <p className="text-xs text-[#78716C]">Customize portion or add-ons · Base {money(customizingItem.price)}</p>
              </div>
              <button
                type="button"
                onClick={() => setCustomizingItem(null)}
                className="rounded-lg p-1 text-[#78716C] hover:bg-[#FAF7F2]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-4 space-y-4 max-h-[60vh] overflow-y-auto">
              {!!customizingItem.variants?.length && (
                <div>
                  <label className="block text-xs font-bold text-[#1F1A17] mb-1.5">Portion / Variant</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setVariants((s) => ({ ...s, [customizingItem.id]: '' }))}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold text-left ${
                        !(variants[customizingItem.id]) ? 'border-[#C26D3A] bg-[#C26D3A]/10 text-[#1F1A17]' : 'border-[#E7E2DA] bg-white text-[#78716C]'
                      }`}
                    >
                      Default Portion
                    </button>
                    {customizingItem.variants.map((v) => {
                      const active = variants[customizingItem.id] === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setVariants((s) => ({ ...s, [customizingItem.id]: v.id }))}
                          className={`rounded-xl border px-3 py-2 text-xs font-semibold text-left ${
                            active ? 'border-[#C26D3A] bg-[#C26D3A]/10 text-[#1F1A17]' : 'border-[#E7E2DA] bg-white text-[#78716C]'
                          }`}
                        >
                          {v.name} ({v.priceDelta >= 0 ? '+' : ''}{money(v.priceDelta)})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {(customizingItem.addonGroups ?? []).map((group) => (
                <div key={group.id}>
                  <p className="text-xs font-bold text-[#1F1A17] mb-1.5">{group.name}</p>
                  <div className="flex flex-wrap gap-2">
                    {group.addons.map((addon) => {
                      const checked = (addons[customizingItem.id] ?? []).includes(addon.id);
                      return (
                        <button
                          key={addon.id}
                          type="button"
                          onClick={() => {
                            setAddons((s) => {
                              const sel = s[customizingItem.id] ?? [];
                              return {
                                ...s,
                                [customizingItem.id]: checked ? sel.filter((i) => i !== addon.id) : [...sel, addon.id],
                              };
                            });
                          }}
                          className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                            checked
                              ? 'border-[#C26D3A] bg-[#C26D3A] text-white'
                              : 'border-[#E7E2DA] bg-[#FAF7F2] text-[#78716C] hover:bg-[#E7E2DA]'
                          }`}
                        >
                          {addon.name} +{money(addon.priceDelta)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-[#F2EDE4] pt-4">
              <div className="font-mono text-base font-extrabold text-[#C26D3A]">
                {money(configuredPrice(customizingItem))}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCustomizingItem(null)}
                  className="rounded-xl border border-[#E7E2DA] px-4 py-2 text-xs font-semibold text-[#78716C] hover:bg-[#FAF7F2]"
                >
                  Cancel <kbd className="ml-1 font-mono text-[10px]">Esc</kbd>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    changeQuantity(customizingItem.id, 1);
                    setCustomizingItem(null);
                  }}
                  className="rounded-xl bg-[#C26D3A] px-5 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#b05f2f]"
                >
                  + Add to Order
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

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
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <Link
                    href={`/dashboard/orders/${encodeURIComponent(billingOrder.id)}/invoice`}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#C26D3A] px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[#b05f2f]"
                  >
                    <Receipt size={16} /> View & Print Invoice
                  </Link>
                  <a
                    href={`https://wa.me/${customerPhone ? customerPhone.replace(/\D/g, '') : ''}?text=${encodeURIComponent(
                      `Thank you for dining at ${branch?.restaurantName || 'Emily Cafe'}! Order #${billingOrder.orderNumber} | Total: ₹${Number(billingOrder.grandTotal).toFixed(2)} | Paid.`,
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700"
                  >
                    Share on WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setPinError('');
                      setPinModal({
                        mode: 'REFUND',
                        title: 'Manager Approval: Issue Refund',
                        subtitle: `Order #${billingOrder.orderNumber} · ₹${Number(billingOrder.grandTotal).toFixed(2)}`,
                        requireReason: true,
                        orderId: billingOrder.id,
                        refundAmount: Number(billingOrder.grandTotal),
                      });
                    }}
                    className="min-h-[44px] rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                  >
                    Issue Refund
                  </button>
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

                {/* Dynamic UPI QR Code & Loyalty Redemption */}
                {branch?.upiVpa && billingOrder.grandTotal > 0 && (
                  <UpiQrCard
                    upiVpa={branch.upiVpa}
                    branchName={branch.name}
                    amount={Math.max(0, billingOrder.grandTotal - (Number(redeemPoints) || 0))}
                    orderNumber={billingOrder.orderNumber}
                  />
                )}

                {customerId && loyaltyPoints > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-amber-950">Loyalty Points Available: {loyaltyPoints} pts</p>
                      <p className="text-[10px] text-amber-800">1 point = ₹1.00 discount</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const maxRedeem = Math.min(loyaltyPoints, Math.floor(billingOrder.grandTotal));
                          setRedeemPoints(Number(redeemPoints) > 0 ? '' : String(maxRedeem));
                        }}
                        className="rounded-lg bg-amber-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-amber-700"
                      >
                        {Number(redeemPoints) > 0 ? 'Clear' : `Redeem Points (₹${Math.min(loyaltyPoints, Math.floor(billingOrder.grandTotal))})`}
                      </button>
                      <input
                        type="number"
                        min={0}
                        max={Math.min(loyaltyPoints, Math.floor(billingOrder.grandTotal))}
                        placeholder="Redeem pts"
                        value={redeemPoints}
                        onChange={(e) => setRedeemPoints(e.target.value)}
                        className="w-24 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold outline-none"
                      />
                    </div>
                  </div>
                )}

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

      {/* Open Shift / Blind Close Shift Modal (never displays expected cash) */}
      {shiftModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#F2EDE4] pb-3">
              <h2 className="text-base font-bold text-[#1F1A17] flex items-center gap-2">
                <Banknote size={18} className="text-[#C26D3A]" />
                {currentShift ? 'Blind Close Cash Shift' : 'Open Cash Shift'}
              </h2>
              <button type="button" onClick={() => setShiftModalOpen(false)} className="rounded-lg p-1 text-[#78716C] hover:bg-[#FAF7F2]">
                <X size={18} />
              </button>
            </div>

            {currentShift && (
              <div className="mt-4 rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] p-3 text-xs space-y-1">
                <p className="text-[#78716C]">
                  Opened at: <strong className="text-[#1F1A17]">{new Date(currentShift.openedAt).toLocaleString()}</strong>
                </p>
                <p className="text-[#78716C]">
                  Opening Float: <strong className="font-mono text-[#1F1A17]">₹{Number(currentShift.openingCash).toFixed(2)}</strong>
                </p>
              </div>
            )}

            <form onSubmit={handleShiftSubmit} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#1F1A17]">
                  {currentShift ? 'Counted Cash in Drawer (₹) *' : 'Opening Cash Float (₹) *'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={shiftCashInput}
                  onChange={(e) => setShiftCashInput(e.target.value)}
                  placeholder="0.00"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E7E2DA] px-3 py-2 font-mono text-sm font-bold outline-none focus:border-[#C26D3A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F1A17]">Notes (optional)</label>
                <input
                  type="text"
                  value={shiftNotesInput}
                  onChange={(e) => setShiftNotesInput(e.target.value)}
                  placeholder={currentShift ? 'Handover notes...' : 'Morning shift float...'}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E7E2DA] px-3 py-2 text-xs outline-none focus:border-[#C26D3A]"
                />
              </div>
              <div className="mt-4 flex justify-end gap-2 border-t border-[#F2EDE4] pt-3">
                <button
                  type="button"
                  onClick={() => setShiftModalOpen(false)}
                  className="min-h-[40px] rounded-xl border border-[#E7E2DA] px-4 py-2 text-xs font-semibold text-[#78716C] hover:bg-[#FAF7F2]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={shiftBusy}
                  className="min-h-[40px] rounded-xl bg-[#C26D3A] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#b05f2f] disabled:opacity-50"
                >
                  {shiftBusy ? 'Saving…' : currentShift ? 'Submit Blind Close' : 'Open Shift'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ManagerPinModal
        open={Boolean(pinModal)}
        title={pinModal?.title || 'Manager Approval'}
        subtitle={pinModal?.subtitle}
        requireReason={pinModal?.requireReason ?? true}
        defaultReason={pinModal?.defaultReason ?? ''}
        busy={pinBusy}
        error={pinError}
        onClose={() => {
          setPinModal(null);
          setPinError('');
        }}
        onConfirm={handleManagerPinConfirm}
      />
    </div>
  );
}
