'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Banknote, CheckCircle2, Clock, LoaderCircle, Printer, Receipt } from 'lucide-react';
import { useAuth } from '../../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../../src/api/client';

type Branch = { id: string; name: string; code: string; role: string };
type ShiftMetrics = {
  cashPayments: number;
  upiPayments: number;
  cardPayments: number;
  otherPayments: number;
  cashRefunds: number;
  cashExpenses: number;
  totalSales: number;
  voidCount: number;
};
type OpenShift = {
  id: string;
  branchId: string;
  openedByName: string;
  openingCash: number;
  expectedCash: number;
  status: string;
  notes: string | null;
  openedAt: string;
  metrics: ShiftMetrics;
};
type ClosedShift = {
  id: string;
  openedByName: string;
  closedByName: string | null;
  openingCash: number;
  expectedCash: number | null;
  actualCash: number | null;
  cashVariance: number | null;
  openedAt: string;
  closedAt: string | null;
};

const money = (v: number | null | undefined) => '₹' + Number(v || 0).toFixed(2);

export default function ShiftsPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState('');
  const [current, setCurrent] = useState<OpenShift | null>(null);
  const [history, setHistory] = useState<ClosedShift[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [openingCash, setOpeningCash] = useState('1000');
  const [actualCash, setActualCash] = useState('');
  const [notes, setNotes] = useState('');
  const [closedReport, setClosedReport] = useState<{
    openingCash: number;
    expectedCash: number;
    actualCash: number;
    cashVariance: number;
    metrics: ShiftMetrics;
  } | null>(null);

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  useEffect(() => {
    if (authLoading || !user) return;
    api.get<Branch[]>('/org/branches/accessible').then(({ data }) => {
      const allowed = data.filter((b) => ['OWNER', 'BRANCH_MANAGER', 'CASHIER', 'ACCOUNTANT'].includes(b.role));
      setBranches(allowed);
      const saved = window.localStorage.getItem('active_branch_id');
      const sel = allowed.find((b) => b.id === saved) ?? allowed[0];
      if (sel) setBranchId(sel.id);
    }).catch((err) => setError(getErrorMessage(err)));
  }, [authLoading, user]);

  const loadShift = useCallback(async () => {
    if (!branchId) return;
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get<{ current: OpenShift | null; history: ClosedShift[] }>('/shifts/current', {
        params: { branchId },
      });
      setCurrent(data.current);
      setHistory(data.history ?? []);
      if (data.current) setActualCash(String(data.current.expectedCash));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [branchId]);

  useEffect(() => {
    void loadShift();
  }, [loadShift]);

  async function handleOpenShift(e: FormEvent) {
    e.preventDefault();
    if (!branchId) return;
    setSaving(true);
    setError('');
    setClosedReport(null);
    try {
      await api.post('/shifts/open', {
        branchId,
        openingCash: Number(openingCash) || 0,
        notes: notes.trim() || null,
      });
      setNotes('');
      await loadShift();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleCloseShift(e: FormEvent) {
    e.preventDefault();
    if (!current) return;
    setSaving(true);
    setError('');
    try {
      const { data } = await api.post(`/shifts/${encodeURIComponent(current.id)}/close`, {
        actualCash: Number(actualCash) || 0,
        notes: notes.trim() || null,
      });
      setClosedReport(data);
      setNotes('');
      await loadShift();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if (authLoading || !user) return null;

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1F1A17] flex items-center gap-2">
            <Banknote className="text-[#C26D3A]" size={22} /> Cash Drawer Shifts & Z-Report
          </h1>
          <p className="text-xs text-[#78716C] mt-1">
            Track opening float, live cash/UPI/card collections, cash expenses, and end-of-day variance.
          </p>
        </div>
        {branches.length > 1 && (
          <select
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            className="min-h-[42px] rounded-xl border border-[#E7E2DA] bg-white px-3 text-xs font-semibold"
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
            ))}
          </select>
        )}
      </header>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{error}</div>
      )}

      {closedReport && (
        <section className="rounded-2xl border-2 border-emerald-300 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between border-b border-[#F2EDE4] pb-3">
            <h2 className="text-base font-bold text-emerald-900 flex items-center gap-2">
              <CheckCircle2 size={18} /> Z-Report Summary (Shift Closed)
            </h2>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1F1A17] px-3.5 py-2 text-xs font-bold text-white"
            >
              <Printer size={14} /> Print Z-Report
            </button>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-xl bg-[#FAF7F2] p-3"><span className="text-[#78716C]">Total Sales</span><p className="font-mono text-base font-extrabold text-[#1F1A17]">{money(closedReport.metrics.totalSales)}</p></div>
            <div className="rounded-xl bg-[#FAF7F2] p-3"><span className="text-[#78716C]">Expected Cash</span><p className="font-mono text-base font-extrabold text-[#1F1A17]">{money(closedReport.expectedCash)}</p></div>
            <div className="rounded-xl bg-[#FAF7F2] p-3"><span className="text-[#78716C]">Actual Cash</span><p className="font-mono text-base font-extrabold text-[#1F1A17]">{money(closedReport.actualCash)}</p></div>
            <div className={`rounded-xl p-3 ${closedReport.cashVariance === 0 ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'}`}>
              <span>Cash Variance</span>
              <p className="font-mono text-base font-extrabold">{money(closedReport.cashVariance)}</p>
            </div>
          </div>
        </section>
      )}

      {loading ? (
        <div className="flex min-h-[240px] items-center justify-center rounded-2xl border border-[#E7E2DA] bg-white text-xs text-[#78716C]">
          <LoaderCircle className="mr-2 animate-spin text-[#C26D3A]" size={18} /> Loading shift data…
        </div>
      ) : current ? (
        <section className="grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-[#F2EDE4] pb-3">
              <div>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">SHIFT OPEN</span>
                <h2 className="mt-1 text-base font-bold text-[#1F1A17]">Live Drawer Breakdown</h2>
                <p className="text-[11px] text-[#78716C]">Opened by {current.openedByName} · {new Date(current.openedAt).toLocaleString()}</p>
              </div>
              <Clock className="text-[#C26D3A]" size={20} />
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between"><span className="text-[#78716C]">Opening Float</span><strong className="font-mono">{money(current.openingCash)}</strong></div>
              <div className="flex justify-between"><span className="text-[#78716C]">Cash Payments (+)</span><strong className="font-mono text-emerald-700">{money(current.metrics.cashPayments)}</strong></div>
              <div className="flex justify-between"><span className="text-[#78716C]">UPI Collections</span><strong className="font-mono">{money(current.metrics.upiPayments)}</strong></div>
              <div className="flex justify-between"><span className="text-[#78716C]">Card Collections</span><strong className="font-mono">{money(current.metrics.cardPayments)}</strong></div>
              <div className="flex justify-between"><span className="text-[#78716C]">Cash Refunds (-)</span><strong className="font-mono text-rose-700">-{money(current.metrics.cashRefunds)}</strong></div>
              <div className="flex justify-between"><span className="text-[#78716C]">Cash Expenses (-)</span><strong className="font-mono text-rose-700">-{money(current.metrics.cashExpenses)}</strong></div>
              <div className="flex justify-between"><span className="text-[#78716C]">Voided KOT Items</span><strong className="font-mono">{current.metrics.voidCount}</strong></div>
              <div className="flex justify-between border-t border-[#F2EDE4] pt-2 text-sm font-extrabold">
                <span>Expected Drawer Cash</span>
                <span className="font-mono text-[#C26D3A]">{money(current.expectedCash)}</span>
              </div>
            </div>
          </div>

          <form onSubmit={handleCloseShift} className="rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-xs space-y-4">
            <h2 className="text-base font-bold text-[#1F1A17] flex items-center gap-2">
              <Receipt size={18} className="text-[#C26D3A]" /> Close Shift & Generate Z-Report
            </h2>
            <div>
              <label className="block text-xs font-bold text-[#1F1A17] mb-1">Actual Cash Counted in Drawer (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={actualCash}
                onChange={(e) => setActualCash(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 font-mono text-sm font-bold outline-none focus:border-[#C26D3A]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#1F1A17] mb-1">Closing Notes (optional)</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any cash overage/shortage explanation..."
                className="w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] p-3 text-xs outline-none focus:border-[#C26D3A]"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[46px] w-full rounded-xl bg-[#1F1A17] text-xs font-bold text-white shadow-sm hover:bg-[#332b27] disabled:opacity-50"
            >
              {saving ? 'Closing Shift…' : 'Close Shift & Lock Z-Report'}
            </button>
          </form>
        </section>
      ) : (
        <form onSubmit={handleOpenShift} className="max-w-md rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-xs space-y-4">
          <h2 className="text-base font-bold text-[#1F1A17]">Open New Cash Shift</h2>
          <div>
            <label className="block text-xs font-bold text-[#1F1A17] mb-1">Opening Cash Float (₹)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              required
              value={openingCash}
              onChange={(e) => setOpeningCash(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 font-mono text-sm font-bold outline-none focus:border-[#C26D3A]"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] w-full rounded-xl bg-[#C26D3A] text-xs font-bold text-white shadow-xs hover:bg-[#b05f2f] disabled:opacity-50"
          >
            {saving ? 'Opening…' : 'Open Shift'}
          </button>
        </form>
      )}

      {history.length > 0 && (
        <section className="rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-xs">
          <h2 className="text-sm font-bold text-[#1F1A17] mb-3">Recent Closed Shifts</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#F2EDE4] text-[#78716C]">
                  <th className="py-2">Closed At</th>
                  <th className="py-2">Opened / Closed By</th>
                  <th className="py-2">Opening</th>
                  <th className="py-2">Expected</th>
                  <th className="py-2">Actual</th>
                  <th className="py-2">Variance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2EDE4]">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2.5">{h.closedAt ? new Date(h.closedAt).toLocaleString() : '—'}</td>
                    <td className="py-2.5">{h.openedByName} / {h.closedByName || '—'}</td>
                    <td className="py-2.5 font-mono">{money(h.openingCash)}</td>
                    <td className="py-2.5 font-mono">{money(h.expectedCash)}</td>
                    <td className="py-2.5 font-mono font-bold">{money(h.actualCash)}</td>
                    <td className={`py-2.5 font-mono font-bold ${Number(h.cashVariance) === 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {money(h.cashVariance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

