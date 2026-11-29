'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Globe,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Send,
  Key,
  Calendar,
  DollarSign,
  FileText,
  Clock,
  Layers,
  Sparkles,
  Lock,
  Plus,
  X,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../../src/api/client';

type Branch = {
  id: string;
  restaurantId: string;
  name: string;
  code: string;
};

interface PlatformIntegration {
  id: string;
  restaurantId: string;
  branchId: string;
  platform: 'ZOMATO' | 'SWIGGY';
  outletId: string;
  status: 'CONNECTED' | 'DISCONNECTED' | 'ERROR';
  credentials: Record<string, any>;
  syncSettings: Record<string, any>;
  lastSyncedAt: string | null;
  createdAt: string;
}

interface IntegrationLog {
  id: string;
  integrationId: string;
  platform: string;
  outletId: string;
  eventType: string;
  status: string;
  errorCode: string | null;
  errorMessage: string | null;
  retryCount: number;
  createdAt: string;
}

interface Settlement {
  id: string;
  integrationId: string;
  platform: string;
  periodStart: string;
  periodEnd: string;
  grossAmount: number;
  discounts: number;
  platformFees: number;
  otherCharges: number;
  netSettlement: number;
  status: string;
  settledAt: string | null;
  createdAt: string;
}

export default function IntegrationsPage() {
  const { user } = useAuth();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [activeBranchId, setActiveBranchId] = useState<string>('');
  const [integrations, setIntegrations] = useState<PlatformIntegration[]>([]);
  const [logs, setLogs] = useState<IntegrationLog[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);

  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'cards' | 'pricing' | 'logs' | 'settlements'>('cards');
  const [error, setError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [retryingLogId, setRetryingLogId] = useState<string | null>(null);
  const [savingPricing, setSavingPricing] = useState(false);
  const [platformPricing, setPlatformPricing] = useState<Array<{
    menuItemId: string;
    name: string;
    categoryName: string;
    posPrice: number;
    zomatoPrice: number | null;
    zomatoAvailable: boolean;
    swiggyPrice: number | null;
    swiggyAvailable: boolean;
  }>>([]);

  // Config Modal State
  const [configModalPlatform, setConfigModalPlatform] = useState<'ZOMATO' | 'SWIGGY' | null>(null);
  const [outletIdInput, setOutletIdInput] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [merchantIdInput, setMerchantIdInput] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  // Settlement Modal State
  const [settlementModalOpen, setSettlementModalOpen] = useState(false);
  const [settlePlatform, setSettlePlatform] = useState<'ZOMATO' | 'SWIGGY'>('ZOMATO');
  const [periodStart, setPeriodStart] = useState('2026-11-01');
  const [periodEnd, setPeriodEnd] = useState('2026-11-15');
  const [grossAmount, setGrossAmount] = useState('35000');
  const [discounts, setDiscounts] = useState('2000');
  const [platformFees, setPlatformFees] = useState('6300');
  const [otherCharges, setOtherCharges] = useState('350');
  const [savingSettlement, setSavingSettlement] = useState(false);

  // Syncing / Simulating State
  const [syncingPlatform, setSyncingPlatform] = useState<string | null>(null);
  const [simulatingPlatform, setSimulatingPlatform] = useState<string | null>(null);

  useEffect(() => {
    async function loadBranches() {
      try {
        const res = await api.get<Branch[] | { branches: Branch[] }>('/org/branches/accessible');
        const list = Array.isArray(res.data) ? res.data : res.data.branches || [];
        setBranches(list);
        if (list.length > 0) {
          setActiveBranchId(list[0].id);
        }
      } catch (err) {
        console.error('Failed to load branches:', err);
      }
    }
    loadBranches();
  }, []);

  const loadBranchData = async () => {
    if (!activeBranchId) return;
    setLoading(true);
    setError(null);
    try {
      const [intRes, logRes, setRes, ovRes] = await Promise.all([
        api.get<{ integrations: PlatformIntegration[] }>(`/integrations/branch/${activeBranchId}`),
        api.get<{ logs: IntegrationLog[] }>(`/integrations/branch/${activeBranchId}/logs`),
        api.get<{ settlements: Settlement[] }>(`/integrations/branch/${activeBranchId}/settlements`),
        api.get<{ items: typeof platformPricing }>(`/integrations/branch/${activeBranchId}/menu-overrides`).catch(() => ({ data: { items: [] } })),
      ]);
      setIntegrations(intRes.data.integrations || []);
      setLogs(logRes.data.logs || []);
      setSettlements(setRes.data.settlements || []);
      setPlatformPricing(ovRes.data.items || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBranchData();
  }, [activeBranchId]);

  const handleOpenConfig = (platform: 'ZOMATO' | 'SWIGGY') => {
    const existing = integrations.find((i) => i.platform === platform);
    setConfigModalPlatform(platform);
    setOutletIdInput(existing?.outletId || '');
    setApiKeyInput(existing?.credentials?.apiKey || '');
    setMerchantIdInput(existing?.credentials?.merchantId || '');
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configModalPlatform || !activeBranchId) return;
    setSavingConfig(true);
    setError(null);
    try {
      await api.post(`/integrations/branch/${activeBranchId}/config`, {
        platform: configModalPlatform,
        outletId: outletIdInput,
        credentials: {
          apiKey: apiKeyInput,
          merchantId: merchantIdInput,
        },
        syncSettings: {
          autoAccept: true,
          bufferMinutes: 20,
        },
      });
      setConfigModalPlatform(null);
      setActionSuccess(`${configModalPlatform} credentials encrypted & saved!`);
      loadBranchData();
      setTimeout(() => setActionSuccess(null), 3500);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSavingConfig(false);
    }
  };

  const handleRetryLog = async (logId: string) => {
    if (!activeBranchId) return;
    setRetryingLogId(logId);
    setError(null);
    try {
      await api.post(`/integrations/branch/${activeBranchId}/logs/${logId}/retry`);
      setActionSuccess('Integration log retried successfully.');
      await loadBranchData();
      setTimeout(() => setActionSuccess(null), 3000);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setRetryingLogId(null);
    }
  };

  const handleSavePricing = async () => {
    if (!activeBranchId) return;
    setSavingPricing(true);
    setError(null);
    try {
      const overrides = platformPricing.flatMap((row) => [
        {
          menuItemId: row.menuItemId,
          platform: 'ZOMATO' as const,
          priceOverride: row.zomatoPrice,
          isAvailable: row.zomatoAvailable,
        },
        {
          menuItemId: row.menuItemId,
          platform: 'SWIGGY' as const,
          priceOverride: row.swiggyPrice,
          isAvailable: row.swiggyAvailable,
        },
      ]);
      const { data } = await api.put<{ items: typeof platformPricing }>(
        `/integrations/branch/${activeBranchId}/menu-overrides`,
        { overrides },
      );
      setPlatformPricing(data.items || []);
      setActionSuccess('Platform pricing overrides saved!');
      setTimeout(() => setActionSuccess(null), 3000);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSavingPricing(false);
    }
  };

  const handleSyncMenu = async (platform: 'ZOMATO' | 'SWIGGY') => {
    if (!activeBranchId) return;
    setSyncingPlatform(platform);
    setError(null);
    try {
      const res = await api.post<{ result: { itemCount: number } }>(
        `/integrations/branch/${activeBranchId}/sync-menu`,
        { platform },
      );
      setActionSuccess(`Synced ${res.data.result.itemCount} items to ${platform} catalog successfully!`);
      loadBranchData();
      setTimeout(() => setActionSuccess(null), 3500);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSyncingPlatform(null);
    }
  };

  const handleSimulateOrder = async (platform: 'ZOMATO' | 'SWIGGY') => {
    if (!activeBranchId) return;
    setSimulatingPlatform(platform);
    setError(null);
    try {
      const res = await api.post<any>(`/integrations/branch/${activeBranchId}/simulate`, {
        platform,
      });
      setActionSuccess(
        `Webhook order #${res.data.orderNumber} ingested from ${platform} for ₹${res.data.grandTotal}! KOT and notifications generated.`,
      );
      loadBranchData();
      setTimeout(() => setActionSuccess(null), 4000);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSimulatingPlatform(null);
    }
  };

  const handleRecordSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBranchId) return;
    setSavingSettlement(true);
    setError(null);
    try {
      await api.post(`/integrations/branch/${activeBranchId}/settlements`, {
        platform: settlePlatform,
        periodStart,
        periodEnd,
        grossAmount: parseFloat(grossAmount),
        discounts: parseFloat(discounts) || 0,
        platformFees: parseFloat(platformFees) || 0,
        otherCharges: parseFloat(otherCharges) || 0,
        status: 'SETTLED',
      });
      setSettlementModalOpen(false);
      setActionSuccess(`Settlement reconciliation recorded for ${settlePlatform}!`);
      loadBranchData();
      setTimeout(() => setActionSuccess(null), 3500);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSavingSettlement(false);
    }
  };

  const zomatoInt = integrations.find((i) => i.platform === 'ZOMATO');
  const swiggyInt = integrations.find((i) => i.platform === 'SWIGGY');

  return (
    <div className="min-h-screen bg-[#faf7f2] pb-12">
      {/* Header */}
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
                <Globe size={20} className="text-[#2563eb]" />
                Online Delivery Integrations
              </h1>
              <p className="text-xs text-[#aaa29a]">
                Direct Zomato & Swiggy catalog sync, idempotent order webhooks & payout settlements
              </p>
            </div>
          </div>

          {branches.length > 0 && (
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
      </header>

      <main className="mx-auto max-w-6xl px-6 pt-6">
        {actionSuccess && (
          <div className="mb-6 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-xs font-medium text-emerald-800 animate-in fade-in">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            <span>{actionSuccess}</span>
          </div>
        )}

        {error && (
          <div className="mb-6 flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 p-4 text-xs font-medium text-red-800">
            <AlertCircle size={16} className="text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Tab Navigation */}
        <div className="flex items-center justify-between border-b border-[#eee8df] mb-6">
          <div className="flex gap-4">
            <button
              onClick={() => setActiveTab('cards')}
              className={`pb-3 text-xs font-semibold border-b-2 transition-all ${
                activeTab === 'cards'
                  ? 'border-[#2563eb] text-[#2563eb]'
                  : 'border-transparent text-[#aaa29a] hover:text-[#443b35]'
              }`}
            >
              Delivery Partner Outlets
            </button>
            <button
              onClick={() => setActiveTab('pricing')}
              className={`pb-3 text-xs font-semibold border-b-2 transition-all ${
                activeTab === 'pricing'
                  ? 'border-[#2563eb] text-[#2563eb]'
                  : 'border-transparent text-[#aaa29a] hover:text-[#443b35]'
              }`}
            >
              Platform Pricing
            </button>
            <button
              onClick={() => setActiveTab('logs')}
              className={`pb-3 text-xs font-semibold border-b-2 transition-all flex items-center gap-1.5 ${
                activeTab === 'logs'
                  ? 'border-[#2563eb] text-[#2563eb]'
                  : 'border-transparent text-[#aaa29a] hover:text-[#443b35]'
              }`}
            >
              Sync & Webhook Activity
              <span className="rounded-full bg-[#faf7f2] border border-[#eee8df] px-1.5 py-0.2 text-[10px] text-[#716a62]">
                {logs.length}
              </span>
            </button>
            <button
              onClick={() => setActiveTab('settlements')}
              className={`pb-3 text-xs font-semibold border-b-2 transition-all flex items-center gap-1.5 ${
                activeTab === 'settlements'
                  ? 'border-[#2563eb] text-[#2563eb]'
                  : 'border-transparent text-[#aaa29a] hover:text-[#443b35]'
              }`}
            >
              Settlement Payouts
              <span className="rounded-full bg-[#faf7f2] border border-[#eee8df] px-1.5 py-0.2 text-[10px] text-[#716a62]">
                {settlements.length}
              </span>
            </button>
          </div>

          {activeTab === 'settlements' && (
            <button
              onClick={() => setSettlementModalOpen(true)}
              className="flex items-center gap-1.5 rounded-xl bg-[#2563eb] px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#1d4ed8]"
            >
              <Plus size={13} />
              Record Settlement
            </button>
          )}
        </div>

        {/* Tab 1: Delivery Partner Cards */}
        {activeTab === 'cards' && (
          <div className="grid gap-6 md:grid-cols-2">
            {/* Zomato Card */}
            <div className="rounded-2xl border border-[#eee8df] bg-white p-6 shadow-xs relative overflow-hidden">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex size-11 items-center justify-center rounded-xl bg-red-50 text-red-600 font-bold text-lg border border-red-100">
                    Z
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-[#2e2925]">Zomato for Business</h2>
                    <p className="text-xs text-[#aaa29a]">Online food ordering & dining partner</p>
                  </div>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-[10px] font-semibold border ${
                    zomatoInt?.status === 'CONNECTED'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-stone-50 text-stone-600 border-stone-200'
                  }`}
                >
                  {zomatoInt?.status || 'DISCONNECTED'}
                </span>
              </div>

              <div className="mt-5 space-y-2 rounded-xl bg-[#faf7f2] p-3 text-xs border border-[#eee8df]">
                <div className="flex justify-between">
                  <span className="text-[#817a74]">Merchant Outlet ID:</span>
                  <span className="font-mono font-semibold text-[#2e2925]">
                    {zomatoInt?.outletId || 'Not connected'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#817a74]">Encrypted API Key:</span>
                  <span className="font-mono text-[#716a62]">
                    {zomatoInt?.credentials?.apiKey || '••••••••'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#817a74]">Last Catalog Sync:</span>
                  <span className="text-[#716a62]">
                    {zomatoInt?.lastSyncedAt
                      ? new Date(zomatoInt.lastSyncedAt).toLocaleString()
                      : 'Never'}
                  </span>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                <button
                  onClick={() => handleOpenConfig('ZOMATO')}
                  className="flex items-center gap-1.5 rounded-xl border border-[#eee8df] bg-white px-3.5 py-2 text-xs font-semibold text-[#443b35] hover:bg-[#faf7f2] transition-colors"
                >
                  <Key size={13} className="text-[#2563eb]" />
                  {zomatoInt ? 'Update Credentials' : 'Connect Outlet'}
                </button>
                <button
                  onClick={() => handleSyncMenu('ZOMATO')}
                  disabled={syncingPlatform === 'ZOMATO'}
                  className="flex items-center gap-1.5 rounded-xl border border-[#eee8df] bg-white px-3.5 py-2 text-xs font-semibold text-[#443b35] hover:bg-[#faf7f2] disabled:opacity-50 transition-colors"
                >
                  <RefreshCw
                    size={13}
                    className={`text-[#2563eb] ${syncingPlatform === 'ZOMATO' ? 'animate-spin' : ''}`}
                  />
                  {syncingPlatform === 'ZOMATO' ? 'Pushing...' : 'Sync Catalog'}
                </button>
                <button
                  onClick={() => handleSimulateOrder('ZOMATO')}
                  disabled={simulatingPlatform === 'ZOMATO'}
                  className="flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-red-700 disabled:opacity-50 transition-colors"
                >
                  <Sparkles size={13} />
                  {simulatingPlatform === 'ZOMATO' ? 'Simulating...' : 'Simulate Order'}
                </button>
              </div>
            </div>

            {/* Swiggy Card */}
            <div className="rounded-2xl border border-[#eee8df] bg-white p-6 shadow-xs relative overflow-hidden">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex size-11 items-center justify-center rounded-xl bg-orange-50 text-orange-600 font-bold text-lg border border-orange-100">
                    S
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-[#2e2925]">Swiggy Partner</h2>
                    <p className="text-xs text-[#aaa29a]">Cloud kitchen & delivery fulfillment</p>
                  </div>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-[10px] font-semibold border ${
                    swiggyInt?.status === 'CONNECTED'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-stone-50 text-stone-600 border-stone-200'
                  }`}
                >
                  {swiggyInt?.status || 'DISCONNECTED'}
                </span>
              </div>

              <div className="mt-5 space-y-2 rounded-xl bg-[#faf7f2] p-3 text-xs border border-[#eee8df]">
                <div className="flex justify-between">
                  <span className="text-[#817a74]">Merchant Outlet ID:</span>
                  <span className="font-mono font-semibold text-[#2e2925]">
                    {swiggyInt?.outletId || 'Not connected'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#817a74]">Encrypted API Key:</span>
                  <span className="font-mono text-[#716a62]">
                    {swiggyInt?.credentials?.apiKey || '••••••••'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#817a74]">Last Catalog Sync:</span>
                  <span className="text-[#716a62]">
                    {swiggyInt?.lastSyncedAt
                      ? new Date(swiggyInt.lastSyncedAt).toLocaleString()
                      : 'Never'}
                  </span>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                <button
                  onClick={() => handleOpenConfig('SWIGGY')}
                  className="flex items-center gap-1.5 rounded-xl border border-[#eee8df] bg-white px-3.5 py-2 text-xs font-semibold text-[#443b35] hover:bg-[#faf7f2] transition-colors"
                >
                  <Key size={13} className="text-[#2563eb]" />
                  {swiggyInt ? 'Update Credentials' : 'Connect Outlet'}
                </button>
                <button
                  onClick={() => handleSyncMenu('SWIGGY')}
                  disabled={syncingPlatform === 'SWIGGY'}
                  className="flex items-center gap-1.5 rounded-xl border border-[#eee8df] bg-white px-3.5 py-2 text-xs font-semibold text-[#443b35] hover:bg-[#faf7f2] disabled:opacity-50 transition-colors"
                >
                  <RefreshCw
                    size={13}
                    className={`text-[#2563eb] ${syncingPlatform === 'SWIGGY' ? 'animate-spin' : ''}`}
                  />
                  {syncingPlatform === 'SWIGGY' ? 'Pushing...' : 'Sync Catalog'}
                </button>
                <button
                  onClick={() => handleSimulateOrder('SWIGGY')}
                  disabled={simulatingPlatform === 'SWIGGY'}
                  className="flex items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-orange-700 disabled:opacity-50 transition-colors"
                >
                  <Sparkles size={13} />
                  {simulatingPlatform === 'SWIGGY' ? 'Simulating...' : 'Simulate Order'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Tab 1.5: Platform Pricing */}
        {activeTab === 'pricing' && (
          <div className="rounded-2xl border border-[#eee8df] bg-white shadow-xs overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eee8df] bg-[#faf7f2] px-5 py-3.5">
              <div>
                <h2 className="text-sm font-bold text-[#2e2925]">Per-Platform Menu Pricing & Availability</h2>
                <p className="text-[11px] text-[#817a74]">Override Zomato and Swiggy prices separately from dine-in POS prices.</p>
              </div>
              <button
                type="button"
                disabled={savingPricing}
                onClick={handleSavePricing}
                className="rounded-xl bg-[#2563eb] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#1d4ed8] disabled:opacity-50"
              >
                {savingPricing ? 'Saving…' : 'Save Platform Pricing'}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#eee8df] bg-[#faf7f2] text-[11px] font-semibold text-[#817a74] uppercase">
                    <th className="py-3 px-4">Item</th>
                    <th className="py-3 px-4">POS Price</th>
                    <th className="py-3 px-4">Zomato Price (₹)</th>
                    <th className="py-3 px-4">Zomato Avail</th>
                    <th className="py-3 px-4">Swiggy Price (₹)</th>
                    <th className="py-3 px-4">Swiggy Avail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f1eb]">
                  {platformPricing.map((item, idx) => (
                    <tr key={item.menuItemId}>
                      <td className="py-2.5 px-4">
                        <p className="font-bold text-[#2e2925]">{item.name}</p>
                        <p className="text-[10px] text-[#817a74]">{item.categoryName}</p>
                      </td>
                      <td className="py-2.5 px-4 font-mono font-semibold">₹{item.posPrice.toFixed(2)}</td>
                      <td className="py-2.5 px-4">
                        <input
                          type="number"
                          step="0.01"
                          placeholder={String(item.posPrice)}
                          value={item.zomatoPrice ?? ''}
                          onChange={(e) => {
                            const val = e.target.value === '' ? null : Number(e.target.value);
                            setPlatformPricing((prev) => prev.map((r, i) => (i === idx ? { ...r, zomatoPrice: val } : r)));
                          }}
                          className="w-24 rounded-lg border border-[#eee8df] px-2 py-1 font-mono text-xs"
                        />
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="checkbox"
                          checked={item.zomatoAvailable}
                          onChange={(e) =>
                            setPlatformPricing((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, zomatoAvailable: e.target.checked } : r)),
                            )
                          }
                        />
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="number"
                          step="0.01"
                          placeholder={String(item.posPrice)}
                          value={item.swiggyPrice ?? ''}
                          onChange={(e) => {
                            const val = e.target.value === '' ? null : Number(e.target.value);
                            setPlatformPricing((prev) => prev.map((r, i) => (i === idx ? { ...r, swiggyPrice: val } : r)));
                          }}
                          className="w-24 rounded-lg border border-[#eee8df] px-2 py-1 font-mono text-xs"
                        />
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="checkbox"
                          checked={item.swiggyAvailable}
                          onChange={(e) =>
                            setPlatformPricing((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, swiggyAvailable: e.target.checked } : r)),
                            )
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 2: Activity Logs */}
        {activeTab === 'logs' && (
          <div className="rounded-2xl border border-[#eee8df] bg-white shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#eee8df] bg-[#faf7f2] text-[11px] font-semibold text-[#817a74] uppercase">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Platform</th>
                    <th className="py-3 px-4">Event Type</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Details / Message</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f1eb] text-xs">
                  {logs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-[#aaa29a]">
                        No integration events recorded yet.
                      </td>
                    </tr>
                  ) : (
                    logs.map((log) => (
                      <tr key={log.id} className="hover:bg-[#fcfaf7]">
                        <td className="py-3 px-4 text-[#716a62] font-mono text-[11px] whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 font-bold text-[#2e2925]">
                          {log.platform}
                        </td>
                        <td className="py-3 px-4 font-semibold text-[#443b35]">
                          {log.eventType}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold border ${
                              log.status === 'SUCCESS'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-red-50 text-red-700 border-red-200'
                            }`}
                          >
                            {log.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-[#716a62]">
                          <div className="flex items-center justify-between gap-2">
                            <span>{log.errorMessage || 'Completed successfully'}</span>
                            {log.status === 'FAILED' && (
                              <button
                                type="button"
                                disabled={retryingLogId === log.id}
                                onClick={() => void handleRetryLog(log.id)}
                                className="rounded-lg bg-rose-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                              >
                                {retryingLogId === log.id ? 'Retrying…' : 'Retry'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 3: Settlements */}
        {activeTab === 'settlements' && (
          <div className="rounded-2xl border border-[#eee8df] bg-white shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#eee8df] bg-[#faf7f2] text-[11px] font-semibold text-[#817a74] uppercase">
                    <th className="py-3 px-4">Period</th>
                    <th className="py-3 px-4">Partner</th>
                    <th className="py-3 px-4">Gross Sales</th>
                    <th className="py-3 px-4">Commission & Fees</th>
                    <th className="py-3 px-4">Discounts</th>
                    <th className="py-3 px-4 font-bold text-[#2e2925]">Net Payout</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f1eb] text-xs">
                  {settlements.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-[#aaa29a]">
                        No settlement reconciliation records found.
                      </td>
                    </tr>
                  ) : (
                    settlements.map((s) => (
                      <tr key={s.id} className="hover:bg-[#fcfaf7]">
                        <td className="py-3 px-4 text-[#716a62] font-mono text-[11px] whitespace-nowrap">
                          {s.periodStart} to {s.periodEnd}
                        </td>
                        <td className="py-3 px-4 font-bold text-[#2e2925]">
                          {s.platform}
                        </td>
                        <td className="py-3 px-4">₹{s.grossAmount.toLocaleString()}</td>
                        <td className="py-3 px-4 text-red-600">
                          -₹{(s.platformFees + s.otherCharges).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-amber-600">
                          -₹{s.discounts.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 font-bold text-emerald-700">
                          ₹{s.netSettlement.toLocaleString()}
                        </td>
                        <td className="py-3 px-4">
                          <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                            {s.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Config Modal */}
      {configModalPlatform && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#eee8df] bg-white shadow-2xl overflow-hidden animate-in fade-in">
            <div className="flex items-center justify-between border-b border-[#eee8df] px-6 py-4 bg-[#fffdfa]">
              <h3 className="text-sm font-bold text-[#2e2925] flex items-center gap-2">
                <Lock size={15} className="text-[#2563eb]" />
                Configure {configModalPlatform} Credentials
              </h3>
              <button
                onClick={() => setConfigModalPlatform(null)}
                className="text-[#aaa29a] hover:text-[#554d45]"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveConfig} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#716a62] mb-1">
                  Outlet / Store ID
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. ZOM-OUTLET-9921"
                  value={outletIdInput}
                  onChange={(e) => setOutletIdInput(e.target.value)}
                  className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#716a62] mb-1">
                  Partner API Key / Token
                </label>
                <input
                  type="password"
                  required
                  placeholder="sk_live_..."
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#716a62] mb-1">
                  Merchant ID
                </label>
                <input
                  type="text"
                  placeholder="e.g. MID-10492"
                  value={merchantIdInput}
                  onChange={(e) => setMerchantIdInput(e.target.value)}
                  className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                />
              </div>

              <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 text-[11px] text-blue-800">
                🔒 Credentials are encrypted at rest with AES-256-GCM and never displayed in plain text.
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfigModalPlatform(null)}
                  className="rounded-xl border border-[#eee8df] px-4 py-2 text-xs font-semibold text-[#716a62] hover:bg-[#faf7f2]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="rounded-xl bg-[#2563eb] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#1d4ed8] disabled:opacity-50"
                >
                  {savingConfig ? 'Encrypting & Saving...' : 'Save Credentials'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Settlement Modal */}
      {settlementModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#eee8df] bg-white shadow-2xl overflow-hidden animate-in fade-in">
            <div className="flex items-center justify-between border-b border-[#eee8df] px-6 py-4 bg-[#fffdfa]">
              <h3 className="text-sm font-bold text-[#2e2925] flex items-center gap-2">
                <DollarSign size={15} className="text-[#2563eb]" />
                Record Partner Settlement
              </h3>
              <button
                onClick={() => setSettlementModalOpen(false)}
                className="text-[#aaa29a] hover:text-[#554d45]"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleRecordSettlement} className="p-6 space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#716a62] mb-1">Platform</label>
                <select
                  value={settlePlatform}
                  onChange={(e) => setSettlePlatform(e.target.value as any)}
                  className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                >
                  <option value="ZOMATO">Zomato</option>
                  <option value="SWIGGY">Swiggy</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#716a62] mb-1">Period Start</label>
                  <input
                    type="date"
                    required
                    value={periodStart}
                    onChange={(e) => setPeriodStart(e.target.value)}
                    className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#716a62] mb-1">Period End</label>
                  <input
                    type="date"
                    required
                    value={periodEnd}
                    onChange={(e) => setPeriodEnd(e.target.value)}
                    className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#716a62] mb-1">Gross Order Sales (₹)</label>
                <input
                  type="number"
                  required
                  step="0.01"
                  value={grossAmount}
                  onChange={(e) => setGrossAmount(e.target.value)}
                  className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#716a62] mb-1">Platform Fees & GST (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={platformFees}
                    onChange={(e) => setPlatformFees(e.target.value)}
                    className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#716a62] mb-1">Discounts & Promos (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={discounts}
                    onChange={(e) => setDiscounts(e.target.value)}
                    className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] px-3 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSettlementModalOpen(false)}
                  className="rounded-xl border border-[#eee8df] px-4 py-2 text-xs font-semibold text-[#716a62] hover:bg-[#faf7f2]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSettlement}
                  className="rounded-xl bg-[#2563eb] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#1d4ed8] disabled:opacity-50"
                >
                  {savingSettlement ? 'Recording...' : 'Record Payout'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
