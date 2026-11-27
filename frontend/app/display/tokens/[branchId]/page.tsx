'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, ChefHat, Coffee } from 'lucide-react';
import { api } from '../../../../src/api/client';

type TokenItem = {
  id: string;
  tokenNumber: number;
  orderNumber: string;
  orderType: string;
  createdAt: string;
};

export default function TokenDisplayTvPage() {
  const params = useParams();
  const branchId = params.branchId as string;
  const [branchName, setBranchName] = useState('Emily Cafe');
  const [preparing, setPreparing] = useState<TokenItem[]>([]);
  const [ready, setReady] = useState<TokenItem[]>([]);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const loadTokens = useCallback(async () => {
    if (!branchId) return;
    try {
      const { data } = await api.get<{
        branchName: string;
        preparing: TokenItem[];
        ready: TokenItem[];
      }>(`/orders/tokens/${encodeURIComponent(branchId)}`);
      setBranchName(data.branchName || 'Emily Cafe');
      setPreparing(data.preparing ?? []);
      setReady(data.ready ?? []);
      setLastUpdated(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } catch {
      // retry on next tick
    }
  }, [branchId]);

  useEffect(() => {
    void loadTokens();
    const timer = setInterval(() => void loadTokens(), 4000);
    return () => clearInterval(timer);
  }, [loadTokens]);

  return (
    <main className="min-h-screen bg-[#14110F] text-white flex flex-col p-6 lg:p-10">
      <header className="flex items-center justify-between border-b border-white/10 pb-5 mb-8">
        <div className="flex items-center gap-3">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-[#C26D3A] text-white">
            <Coffee size={26} />
          </span>
          <div>
            <h1 className="text-2xl lg:text-3xl font-extrabold tracking-tight">{branchName} — Order Pickup Status</h1>
            <p className="text-xs text-stone-400">Live QSR Token Display · Auto-syncing</p>
          </div>
        </div>
        <div className="text-right">
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-4 py-1.5 text-xs font-bold text-emerald-300">
            <span className="size-2 rounded-full bg-emerald-400 animate-pulse" /> LIVE
          </span>
          {lastUpdated && <p className="mt-1 font-mono text-[11px] text-stone-400">Updated {lastUpdated}</p>}
        </div>
      </header>

      <div className="grid flex-1 gap-6 lg:grid-cols-2">
        {/* Preparing Column */}
        <section className="rounded-3xl border border-amber-500/30 bg-amber-950/20 p-6 flex flex-col">
          <div className="flex items-center justify-between border-b border-amber-500/20 pb-4 mb-6">
            <h2 className="text-2xl font-extrabold text-amber-400 flex items-center gap-2.5">
              <ChefHat size={28} /> PREPARING
            </h2>
            <span className="rounded-full bg-amber-500/20 px-3.5 py-1 font-mono text-sm font-bold text-amber-300">
              {preparing.length}
            </span>
          </div>

          {preparing.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-stone-500 text-lg font-medium">
              No orders currently preparing
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {preparing.map((t) => (
                <div key={t.id} className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-5 text-center">
                  <div className="font-mono text-5xl font-black text-amber-300">#{t.tokenNumber}</div>
                  <p className="mt-2 text-[11px] font-bold uppercase tracking-wider text-amber-200/70">
                    {t.orderType}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Ready for Pickup Column */}
        <section className="rounded-3xl border border-emerald-500/40 bg-emerald-950/25 p-6 flex flex-col">
          <div className="flex items-center justify-between border-b border-emerald-500/20 pb-4 mb-6">
            <h2 className="text-2xl font-extrabold text-emerald-400 flex items-center gap-2.5">
              <CheckCircle2 size={28} /> READY FOR PICKUP
            </h2>
            <span className="rounded-full bg-emerald-500/20 px-3.5 py-1 font-mono text-sm font-bold text-emerald-300">
              {ready.length}
            </span>
          </div>

          {ready.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-stone-500 text-lg font-medium">
              Ready tokens will appear here
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {ready.map((t) => (
                <div key={t.id} className="rounded-2xl border-2 border-emerald-400 bg-emerald-500/20 p-5 text-center shadow-lg">
                  <div className="font-mono text-5xl font-black text-emerald-300">#{t.tokenNumber}</div>
                  <p className="mt-2 text-[11px] font-bold uppercase tracking-wider text-emerald-200">
                    {t.orderType} · PICK UP
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

