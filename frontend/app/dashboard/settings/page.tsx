'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Settings,
  Save,
  CheckCircle2,
  AlertCircle,
  Building,
  Store,
  DollarSign,
  BellRing,
  Clock,
  Printer,
  Sliders,
  Shield,
  Layers,
  Upload,
  Trash2,
  LoaderCircle,
  Image as ImageIcon,
} from 'lucide-react';
import { useAuth } from '../../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../../src/api/client';

type Branch = {
  id: string;
  restaurantId: string;
  name: string;
  code: string;
  upiVpa?: string | null;
  maxCashierDiscountPct?: number | string;
};

export default function SettingsPage() {
  const { user } = useAuth();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [activeBranchId, setActiveBranchId] = useState<string>('');
  const [restaurantId, setRestaurantId] = useState<string>('');

  const [scopeType, setScopeType] = useState<'RESTAURANT' | 'BRANCH'>('RESTAURANT');
  const [activeTab, setActiveTab] = useState<'branding' | 'billing' | 'operations' | 'features'>('branding');
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const [settings, setSettings] = useState<Record<string, any>>({
    taxRate: 5,
    currency: 'INR',
    orderPrefix: 'ORD',
    invoicePrefix: 'INV',
    kotPrintCopies: 1,
    roundOff: true,
    autoAcceptOnlineOrders: true,
    defaultOrderType: 'DINE_IN',
    soundAlerts: true,
    lowStockAlerts: true,
    onlineDeliveryEnabled: true,
    storeOpenTime: '09:00',
    storeCloseTime: '23:00',
    serviceChargePercent: 0,
    enableSplitPayments: true,
    logoUrl: '',
    brandName: '',
    receiptTagline: '',
    receiptFooter: '',
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [branchUpiVpa, setBranchUpiVpa] = useState('');
  const [managerPinInput, setManagerPinInput] = useState('');
  const [counterSaving, setCounterSaving] = useState(false);
  const [counterMessage, setCounterMessage] = useState('');

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.post<{ url: string }>('/uploads/restaurant-logo', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data?.url) {
        updateField('logoUrl', res.data.url);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  // Fetch branches
  useEffect(() => {
    async function loadBranches() {
      try {
        const res = await api.get<Branch[] | { branches: Branch[] }>('/org/branches/accessible');
        const list = Array.isArray(res.data) ? res.data : res.data.branches || [];
        setBranches(list);
        if (list.length > 0) {
          const first = list[0];
          setActiveBranchId(first.id);
          setRestaurantId(first.restaurantId || (first as any).restaurant_id || '');
          setBranchUpiVpa(first.upiVpa || '');
          setSettings((prev) => ({
            ...prev,
            maxCashierDiscountPct: Number(first.maxCashierDiscountPct ?? 10),
          }));
        }
      } catch (err) {
        console.error('Failed to load branches:', err);
      }
    }
    loadBranches();
  }, []);

  // Sync branch counter settings when activeBranchId changes
  useEffect(() => {
    const selected = branches.find((b) => b.id === activeBranchId);
    if (!selected) return;
    setBranchUpiVpa(selected.upiVpa || '');
    setSettings((prev) => ({
      ...prev,
      maxCashierDiscountPct: Number(selected.maxCashierDiscountPct ?? 10),
    }));
  }, [activeBranchId, branches]);

  // Fetch settings for active scope
  useEffect(() => {
    async function loadSettings() {
      if (!restaurantId && !activeBranchId) return;
      setLoading(true);
      setError(null);
      try {
        const targetScopeId = scopeType === 'RESTAURANT' ? restaurantId : activeBranchId;
        const res = await api.get<{ settings: Record<string, any> }>(
          `/settings?scopeType=${scopeType}&scopeId=${targetScopeId}&restaurantId=${restaurantId}&branchId=${activeBranchId}`,
        );
        if (res.data.settings) {
          setSettings((prev) => ({ ...prev, ...res.data.settings }));
        }
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
      }
    }
    loadSettings();
  }, [scopeType, activeBranchId, restaurantId]);

  const handleSave = async () => {
    setSaving(true);
    setSaveSuccess(false);
    setError(null);
    try {
      const scopeId = scopeType === 'RESTAURANT' ? restaurantId : activeBranchId;
      await api.put('/settings', {
        scopeType,
        scopeId,
        restaurantId,
        branchId: activeBranchId,
        settings,
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const updateField = (key: string, val: any) => {
    setSettings((prev) => ({ ...prev, [key]: val }));
  };

  const handleSaveCounterSecurity = async () => {
    if (!activeBranchId) return;
    setCounterSaving(true);
    setCounterMessage('');
    setError(null);
    try {
      const nextUpi = branchUpiVpa.trim() || null;
      const nextCap = Number(settings.maxCashierDiscountPct ?? 10);
      const { data: updated } = await api.patch<{ upiVpa: string | null; maxCashierDiscountPct: number }>(
        `/org/branches/${encodeURIComponent(activeBranchId)}/counter-settings`,
        {
          upiVpa: nextUpi,
          maxCashierDiscountPct: nextCap,
        },
      );
      setBranches((prev) =>
        prev.map((b) =>
          b.id === activeBranchId
            ? { ...b, upiVpa: updated.upiVpa, maxCashierDiscountPct: updated.maxCashierDiscountPct }
            : b,
        ),
      );
      if (managerPinInput.trim()) {
        await api.put(`/org/branches/${encodeURIComponent(activeBranchId)}/manager-pin`, {
          pin: managerPinInput.trim(),
        });
        setManagerPinInput('');
      }
      setCounterMessage('Branch UPI VPA, Cashier Discount Cap & Manager PIN updated.');
      setTimeout(() => setCounterMessage(''), 3500);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setCounterSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#faf7f2] pb-12">
      {/* Top Header */}
      <header className="sticky top-0 z-20 border-b border-[#eee8df] bg-[#fffdfa]/90 backdrop-blur-md px-6 py-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="flex size-9 items-center justify-center rounded-xl border border-[#eee8df] bg-white text-[#817a74] hover:bg-[#f6f2ec] transition-colors"
            >
              <ArrowLeft size={16} />
            </Link>
            <div>
              <h1 className="text-lg font-bold text-[#2e2925] flex items-center gap-2">
                <Settings size={20} className="text-[#2563eb]" />
                Store & Branch Configuration
              </h1>
              <p className="text-xs text-[#aaa29a]">
                Manage scoped system preferences, billing rules, and store operations
              </p>
            </div>
          </div>

          <button
            onClick={handleSave}
            disabled={saving || loading}
            className="flex items-center gap-2 rounded-xl bg-[#2563eb] px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-[#1d4ed8] disabled:opacity-50 transition-colors"
          >
            <Save size={15} />
            {saving ? 'Saving Changes...' : 'Save Settings'}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 pt-6">
        {saveSuccess && (
          <div className="mb-6 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-xs font-medium text-emerald-800 animate-in fade-in">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            <span>Settings saved and applied successfully across active scope!</span>
          </div>
        )}

        {error && (
          <div className="mb-6 flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 p-4 text-xs font-medium text-red-800">
            <AlertCircle size={16} className="text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Scope Selector Card */}
        <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-xs mb-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[#2e2925] uppercase tracking-wider">
                Configuration Scope Level
              </p>
              <p className="text-xs text-[#aaa29a] mt-0.5">
                Apply globally across the entire restaurant brand or configure custom branch overrides
              </p>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex rounded-xl bg-[#faf7f2] p-1 border border-[#eee8df]">
                <button
                  onClick={() => setScopeType('RESTAURANT')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    scopeType === 'RESTAURANT'
                      ? 'bg-white text-[#2563eb] shadow-xs'
                      : 'text-[#817a74] hover:text-[#443b35]'
                  }`}
                >
                  <Building size={14} />
                  Restaurant Default
                </button>
                <button
                  onClick={() => setScopeType('BRANCH')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    scopeType === 'BRANCH'
                      ? 'bg-white text-[#2563eb] shadow-xs'
                      : 'text-[#817a74] hover:text-[#443b35]'
                  }`}
                >
                  <Store size={14} />
                  Branch Override
                </button>
              </div>

              {scopeType === 'BRANCH' && branches.length > 0 && (
                <select
                  value={activeBranchId}
                  onChange={(e) => setActiveBranchId(e.target.value)}
                  className="rounded-xl border border-[#eee8df] bg-white px-3 py-2 text-xs font-medium text-[#443b35] outline-none focus:border-[#2563eb]"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        </div>

        {/* Setting Tabs */}
        <div className="flex border-b border-[#eee8df] mb-6">
          <button
            onClick={() => setActiveTab('branding')}
            className={`flex items-center gap-2 pb-3 px-4 text-xs font-semibold border-b-2 transition-all ${
              activeTab === 'branding'
                ? 'border-[#2563eb] text-[#2563eb]'
                : 'border-transparent text-[#aaa29a] hover:text-[#443b35]'
            }`}
          >
            <Building size={15} />
            Branding & Profile
          </button>
          <button
            onClick={() => setActiveTab('billing')}
            className={`flex items-center gap-2 pb-3 px-4 text-xs font-semibold border-b-2 transition-all ${
              activeTab === 'billing'
                ? 'border-[#2563eb] text-[#2563eb]'
                : 'border-transparent text-[#aaa29a] hover:text-[#443b35]'
            }`}
          >
            <DollarSign size={15} />
            Billing & Invoicing
          </button>
          <button
            onClick={() => setActiveTab('operations')}
            className={`flex items-center gap-2 pb-3 px-4 text-xs font-semibold border-b-2 transition-all ${
              activeTab === 'operations'
                ? 'border-[#2563eb] text-[#2563eb]'
                : 'border-transparent text-[#aaa29a] hover:text-[#443b35]'
            }`}
          >
            <Sliders size={15} />
            Operations & Timings
          </button>
          <button
            onClick={() => setActiveTab('features')}
            className={`flex items-center gap-2 pb-3 px-4 text-xs font-semibold border-b-2 transition-all ${
              activeTab === 'features'
                ? 'border-[#2563eb] text-[#2563eb]'
                : 'border-transparent text-[#aaa29a] hover:text-[#443b35]'
            }`}
          >
            <Layers size={15} />
            Features & Integrations
          </button>
        </div>

        {/* Tab 0: Branding & Profile */}
        {activeTab === 'branding' && (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-[#eee8df] bg-white p-6 shadow-xs">
              <h2 className="text-sm font-semibold text-[#2e2925] mb-2 flex items-center gap-2">
                <Building size={16} className="text-[#2563eb]" />
                Brand Logo & Visual Identity
              </h2>
              <p className="text-xs text-[#aaa29a] mb-5">
                Upload your official brand logo for receipts, digital invoices, and dashboard navigation.
              </p>

              <div className="space-y-4">
                {settings.logoUrl ? (
                  <div className="flex items-center gap-4 rounded-2xl border border-[#eee8df] bg-[#faf7f2] p-4">
                    <img
                      src={settings.logoUrl}
                      alt="Brand Logo"
                      className="h-20 w-20 rounded-xl object-contain bg-white border border-[#eee8df] p-1.5 shadow-2xs"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-[#2e2925]">Active Brand Logo</p>
                      <p className="text-[10px] text-[#aaa29a] truncate mt-0.5">{settings.logoUrl}</p>
                      <div className="mt-2.5 flex items-center gap-2">
                        <label className="cursor-pointer rounded-lg bg-white border border-[#eee8df] px-3 py-1.5 text-xs font-semibold text-[#2563eb] hover:bg-blue-50 transition-colors">
                          Change
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={handleLogoUpload}
                            disabled={uploadingLogo}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => updateField('logoUrl', '')}
                          className="rounded-lg bg-white border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#eee8df] bg-[#faf7f2] p-8 text-center transition hover:border-[#2563eb] hover:bg-white">
                    {uploadingLogo ? (
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#2563eb]">
                        <LoaderCircle className="h-5 w-5 animate-spin" />
                        Uploading logo...
                      </div>
                    ) : (
                      <>
                        <Upload className="h-8 w-8 text-[#aaa29a]" />
                        <span className="mt-2 text-xs font-bold text-[#2e2925]">
                          Upload Restaurant Brand Logo
                        </span>
                        <span className="text-[11px] text-[#aaa29a] mt-0.5">
                          PNG, JPEG, or WebP format (max 5 MB)
                        </span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      disabled={uploadingLogo}
                      onChange={handleLogoUpload}
                    />
                  </label>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-[#eee8df] bg-white p-6 shadow-xs">
              <h2 className="text-sm font-semibold text-[#2e2925] mb-2 flex items-center gap-2">
                <Store size={16} className="text-[#2563eb]" />
                Brand Details & Bill Header
              </h2>
              <p className="text-xs text-[#aaa29a] mb-5">
                Customize the cafe name, tagline, and contact info displayed on print tickets and invoices.
              </p>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#716a62] mb-1">
                    Display Brand / Restaurant Name
                  </label>
                  <input
                    type="text"
                    value={settings.brandName || ''}
                    placeholder="e.g. Emily Cafe & Bakery"
                    onChange={(e) => updateField('brandName', e.target.value)}
                    className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#716a62] mb-1">
                    Receipt Header / Tagline
                  </label>
                  <input
                    type="text"
                    value={settings.receiptTagline || ''}
                    placeholder="e.g. Artisanal Bakes & Specialty Brews"
                    onChange={(e) => updateField('receiptTagline', e.target.value)}
                    className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#716a62] mb-1">
                    Receipt Footer Note
                  </label>
                  <input
                    type="text"
                    value={settings.receiptFooter || ''}
                    placeholder="e.g. Thank you for visiting! Follow us on Instagram @emilycafe"
                    onChange={(e) => updateField('receiptFooter', e.target.value)}
                    className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 1: Billing & Invoicing */}
        {activeTab === 'billing' && (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-[#eee8df] bg-white p-6 shadow-xs md:col-span-2">
              <h2 className="text-sm font-semibold text-[#2e2925] mb-4 flex items-center gap-2">
                <Shield size={16} className="text-[#C26D3A]" />
                Branch Counter Security, UPI QR & Cashier Discount Cap
              </h2>
              {counterMessage && (
                <p className="mb-3 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800">
                  {counterMessage}
                </p>
              )}
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-[#716a62] mb-1">
                    Branch UPI VPA (Dynamic QR)
                  </label>
                  <input
                    type="text"
                    value={branchUpiVpa}
                    onChange={(e) => setBranchUpiVpa(e.target.value)}
                    placeholder="emilycafe@okicici"
                    className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#716a62] mb-1">
                    Max Cashier Discount %
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={settings.maxCashierDiscountPct ?? 10}
                    onChange={(e) => updateField('maxCashierDiscountPct', parseFloat(e.target.value) || 0)}
                    className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#716a62] mb-1">
                    Set / Reset Manager 4-Digit PIN
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={managerPinInput}
                    onChange={(e) => setManagerPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="4 digits (e.g. 4321)"
                    className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 font-mono text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                  />
                </div>
              </div>
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  disabled={counterSaving}
                  onClick={handleSaveCounterSecurity}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#C26D3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#b05f2f] disabled:opacity-50"
                >
                  {counterSaving ? 'Saving…' : 'Update UPI & Manager PIN'}
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-[#eee8df] bg-white p-6 shadow-xs">
              <h2 className="text-sm font-semibold text-[#2e2925] mb-4 flex items-center gap-2">
                <DollarSign size={16} className="text-[#2563eb]" />
                Taxation & Currency
              </h2>
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#716a62] mb-1">
                    Currency Symbol / Code
                  </label>
                  <select
                    value={settings.currency || 'INR'}
                    onChange={(e) => updateField('currency', e.target.value)}
                    className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                  >
                    <option value="INR">INR (₹) - Indian Rupee</option>
                    <option value="USD">USD ($) - US Dollar</option>
                    <option value="EUR">EUR (€) - Euro</option>
                    <option value="GBP">GBP (£) - British Pound</option>
                    <option value="AED">AED (د.إ) - UAE Dirham</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#716a62] mb-1">
                    Default GST / VAT Rate (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={settings.taxRate ?? 5}
                    onChange={(e) => updateField('taxRate', parseFloat(e.target.value) || 0)}
                    className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                  />
                  <p className="text-[10px] text-[#aaa29a] mt-1">Standard restaurant GST (split into CGST + SGST).</p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#716a62] mb-1">
                    Service Charge (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={settings.serviceChargePercent ?? 0}
                    onChange={(e) => updateField('serviceChargePercent', parseFloat(e.target.value) || 0)}
                    className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                  />
                  <p className="text-[10px] text-[#aaa29a] mt-1">Optional dining service charge rate.</p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[#eee8df] bg-white p-6 shadow-xs">
              <h2 className="text-sm font-semibold text-[#2e2925] mb-4 flex items-center gap-2">
                <Printer size={16} className="text-[#2563eb]" />
                Invoice & POS Numbering
              </h2>
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#716a62] mb-1">
                    Invoice Number Prefix
                  </label>
                  <input
                    type="text"
                    value={settings.invoicePrefix || 'INV'}
                    onChange={(e) => updateField('invoicePrefix', e.target.value)}
                    className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                  />
                  <p className="text-[10px] text-[#aaa29a] mt-1">e.g. INV-2026-0001</p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#716a62] mb-1">
                    Order Number Prefix
                  </label>
                  <input
                    type="text"
                    value={settings.orderPrefix || 'ORD'}
                    onChange={(e) => updateField('orderPrefix', e.target.value)}
                    className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                  />
                </div>

                <div className="pt-2">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(settings.roundOff)}
                      onChange={(e) => updateField('roundOff', e.target.checked)}
                      className="size-4 rounded border-[#eee8df] text-[#2563eb] focus:ring-0"
                    />
                    <div>
                      <span className="text-xs font-semibold text-[#2e2925]">Auto-Round Off Grand Total</span>
                      <p className="text-[10px] text-[#aaa29a]">Rounds final payable bill amount to nearest integer rupee.</p>
                    </div>
                  </label>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Operations & Timings */}
        {activeTab === 'operations' && (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-[#eee8df] bg-white p-6 shadow-xs">
              <h2 className="text-sm font-semibold text-[#2e2925] mb-4 flex items-center gap-2">
                <Clock size={16} className="text-[#2563eb]" />
                Store Timings & Kitchen
              </h2>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#716a62] mb-1">Opening Time</label>
                    <input
                      type="time"
                      value={settings.storeOpenTime || '09:00'}
                      onChange={(e) => updateField('storeOpenTime', e.target.value)}
                      className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#716a62] mb-1">Closing Time</label>
                    <input
                      type="time"
                      value={settings.storeCloseTime || '23:00'}
                      onChange={(e) => updateField('storeCloseTime', e.target.value)}
                      className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#716a62] mb-1">
                    KOT Print Ticket Copies
                  </label>
                  <select
                    value={settings.kotPrintCopies || 1}
                    onChange={(e) => updateField('kotPrintCopies', parseInt(e.target.value, 10))}
                    className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                  >
                    <option value={1}>1 Copy (Kitchen Display / Station)</option>
                    <option value={2}>2 Copies (Kitchen + Expediter)</option>
                    <option value={3}>3 Copies (Kitchen + Bar + Expediter)</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[#eee8df] bg-white p-6 shadow-xs">
              <h2 className="text-sm font-semibold text-[#2e2925] mb-4 flex items-center gap-2">
                <BellRing size={16} className="text-[#2563eb]" />
                Sound Alerts & Notifications
              </h2>
              <div className="space-y-4 pt-1">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(settings.soundAlerts)}
                    onChange={(e) => updateField('soundAlerts', e.target.checked)}
                    className="size-4 rounded border-[#eee8df] text-[#2563eb] focus:ring-0 mt-0.5"
                  />
                  <div>
                    <span className="text-xs font-semibold text-[#2e2925]">Audible Alert on Incoming Orders</span>
                    <p className="text-[10px] text-[#aaa29a]">Plays a notification chime when a new POS or online delivery order arrives.</p>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(settings.lowStockAlerts)}
                    onChange={(e) => updateField('lowStockAlerts', e.target.checked)}
                    className="size-4 rounded border-[#eee8df] text-[#2563eb] focus:ring-0 mt-0.5"
                  />
                  <div>
                    <span className="text-xs font-semibold text-[#2e2925]">Low Raw Material Stock Warning</span>
                    <p className="text-[10px] text-[#aaa29a]">Triggers proactive notification banner when inventory levels dip below reorder threshold.</p>
                  </div>
                </label>
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Features & Integrations */}
        {activeTab === 'features' && (
          <div className="rounded-2xl border border-[#eee8df] bg-white p-6 shadow-xs max-w-2xl">
            <h2 className="text-sm font-semibold text-[#2e2925] mb-4 flex items-center gap-2">
              <Layers size={16} className="text-[#2563eb]" />
              System Features & Payment Modes
            </h2>
            <div className="space-y-4">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settings.enableSplitPayments)}
                  onChange={(e) => updateField('enableSplitPayments', e.target.checked)}
                  className="size-4 rounded border-[#eee8df] text-[#2563eb] focus:ring-0 mt-0.5"
                />
                <div>
                  <span className="text-xs font-semibold text-[#2e2925]">Enable Split / Partial Bill Payments</span>
                  <p className="text-[10px] text-[#aaa29a]">Allows cashiers to record partial cash/card/UPI payments against a single table bill.</p>
                </div>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settings.autoAcceptOnlineOrders)}
                  onChange={(e) => updateField('autoAcceptOnlineOrders', e.target.checked)}
                  className="size-4 rounded border-[#eee8df] text-[#2563eb] focus:ring-0 mt-0.5"
                />
                <div>
                  <span className="text-xs font-semibold text-[#2e2925]">Auto-Accept Zomato & Swiggy Orders</span>
                  <p className="text-[10px] text-[#aaa29a]">Automatically generates KOT tickets immediately upon webhook order arrival.</p>
                </div>
              </label>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
