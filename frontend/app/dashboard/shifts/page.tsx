'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Banknote, Calendar, LoaderCircle, Printer, ShieldAlert, Trash2 } from 'lucide-react';
import { useAuth } from '../../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../../src/api/client';

type Branch = { id: string; name: string; code: string; role: string };
type ZReportData = {
  branchId: string;
  date: string;
  payments: {
    cash: number;
    upi: number;
    card: number;
    other: number;
    grossTotal: number;
    refunds: number;
  };
  voids: {
    count: number;
    totalQty: number;
  };
  shifts: Array<{
    id: string;
    status: string;
    openingCash: number;
    expectedCash: number | null;
    actualCash: number | null;
    cashVariance: number | null;
    openedAt: string;
    closedAt: string | null;
    openedByName: string;
    closedByName: string | null;
  }>;
};

type VoidLog = {
  id: string;
  orderNumber: string;
  itemName: string;
  voidedQty: number;
  reason: string;
  voidedByName: string;
  approvedByName: string | null;
  createdAt: string;
};

const money = (v: number | null | undefined) => '₹' + Number(v || 0).toFixed(2);

export default function ShiftsPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState('');
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [activeTab, setActiveTab] = useState<'zreport' | 'voids'>('zreport');
  const [zReport, setZReport] = useState<ZReportData | null>(null);
  const [voidLogs, setVoidLogs] = useState<VoidLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  useEffect(() => {
    if (authLoading || !user) return;
    api.get<Branch[]>('/org/branches/accessible').then(({ data }) => {
      const allowed = data.filter((b) => ['OWNER', 'BRANCH_MANAGER'].includes(b.role));
      if (allowed.length === 0) {
        setDenied(true);
        setLoading(false);
        return;
      }
      setBranches(allowed);
      const saved = window.localStorage.getItem('active_branch_id');
      const sel = allowed.find((b) => b.id === saved) ?? allowed[0];
      if (sel) setBranchId(sel.id);
    }).catch((err) => {
      setError(getErrorMessage(err));
      setLoading(false);
    });
  }, [authLoading, user]);

  const loadData = useCallback(async () => {
    if (!branchId) return;
    setLoading(true);
    setError('');
    try {
      const [zRes, vRes] = await Promise.all([
        api.get<ZReportData>('/shifts/z-report', { params: { branchId, date: selectedDate } }),
        api.get<VoidLog[]>('/kots/void-logs', { params: { branchId } }),
      ]);
      setZReport(zRes.data);
      setVoidLogs(vRes.data ?? []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [branchId, selectedDate]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (authLoading || !user) return null;

  if (denied) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center">
        <ShieldAlert size={28} className="mx-auto text-rose-600 mb-2" />
        <h1 className="text-base font-bold text-rose-900">Manager / Owner Access Only</h1>
        <p className="mt-1 text-xs text-rose-700">
          Z-Reports and Void Audit Logs are restricted to Branch Managers and Owners.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-[#1F1A17] flex items-center gap-2">
            <Banknote className="text-[#C26D3A]" size={22} /> Z-Report & Void Audit
          </h1>
          <p className="text-xs text-[#78716C] mt-1">
            End-of-day Cash/UPI/Card reconciliation, shift variance, and manager-approved void audit trail.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-xl border border-[#E7E2DA] bg-white px-3 py-2 text-xs">
            <Calendar size={14} className="text-[#C26D3A]" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="outline-none font-semibold text-[#1F1A17]"
            />
          </div>

          {branches.length > 1 && (
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="min-h-[40px] rounded-xl border border-[#E7E2DA] bg-white px-3 text-xs font-semibold"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1F1A17] px-4 text-xs font-bold text-white hover:bg-[#332b27]"
          >
            <Printer size={14} /> Print Z-Report
          </button>
        </div>
      </header>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-[#E7E2DA] pb-2 print:hidden">
        <button
          type="button"
          onClick={() => setActiveTab('zreport')}
          className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
            activeTab === 'zreport'
              ? 'bg-[#C26D3A] text-white'
              : 'bg-white border border-[#E7E2DA] text-[#78716C]'
          }`}
        >
          Z-Report & Shifts ({zReport?.shifts.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('voids')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
            activeTab === 'voids'
              ? 'bg-rose-600 text-white'
              : 'bg-white border border-[#E7E2DA] text-[#78716C]'
          }`}
        >
          <Trash2 size={13} /> Void Audit Logs ({voidLogs.length})
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{error}</div>
      )}

      {loading ? (
        <div className="flex min-h-[240px] items-center justify-center rounded-2xl border border-[#E7E2DA] bg-white text-xs text-[#78716C]">
          <LoaderCircle className="mr-2 animate-spin text-[#C26D3A]" size={18} /> Loading audit report…
        </div>
      ) : activeTab === 'zreport' && zReport ? (
        <div className="space-y-6">
          {/* Daily Payment Summary Cards */}
          <section className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-2xl border border-[#E7E2DA] bg-white p-4">
              <p className="text-[11px] font-semibold text-[#78716C]">Gross Collections</p>
              <p className="mt-1 font-mono text-lg font-extrabold text-[#1F1A17]">{money(zReport.payments.grossTotal)}</p>
            </div>
            <div className="rounded-2xl border border-[#E7E2DA] bg-white p-4">
              <p className="text-[11px] font-semibold text-[#78716C]">Cash</p>
              <p className="mt-1 font-mono text-lg font-extrabold text-emerald-700">{money(zReport.payments.cash)}</p>
            </div>
            <div className="rounded-2xl border border-[#E7E2DA] bg-white p-4">
              <p className="text-[11px] font-semibold text-[#78716C]">UPI</p>
              <p className="mt-1 font-mono text-lg font-extrabold text-sky-700">{money(zReport.payments.upi)}</p>
            </div>
            <div className="rounded-2xl border border-[#E7E2DA] bg-white p-4">
              <p className="text-[11px] font-semibold text-[#78716C]">Card</p>
              <p className="mt-1 font-mono text-lg font-extrabold text-indigo-700">{money(zReport.payments.card)}</p>
            </div>
            <div className="rounded-2xl border border-[#E7E2DA] bg-white p-4">
              <p className="text-[11px] font-semibold text-[#78716C]">Refunds</p>
              <p className="mt-1 font-mono text-lg font-extrabold text-rose-700">-{money(zReport.payments.refunds)}</p>
            </div>
            <div className="rounded-2xl border border-[#E7E2DA] bg-white p-4">
              <p className="text-[11px] font-semibold text-[#78716C]">KOT Voids</p>
              <p className="mt-1 font-mono text-lg font-extrabold text-rose-700">{zReport.voids.count}</p>
            </div>
          </section>

          {/* Shift-wise Z-Report Cards */}
          <section className="space-y-3">
            <h2 className="text-sm font-bold text-[#1F1A17]">Shift-Wise Reconciliation ({zReport.date})</h2>
            {zReport.shifts.length === 0 ? (
              <div className="rounded-2xl border border-[#E7E2DA] bg-white p-6 text-xs text-[#78716C]">
                No shifts recorded on {zReport.date}.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {zReport.shifts.map((s) => {
                  const variance = Number(s.cashVariance ?? 0);
                  const isShortOrDiff = s.cashVariance !== null && variance !== 0;
                  return (
                    <article key={s.id} className="rounded-2xl border border-[#E7E2DA] bg-white p-5 shadow-xs space-y-3">
                      <div className="flex items-center justify-between border-b border-[#F2EDE4] pb-2.5">
                        <div>
                          <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            s.status === 'OPEN' ? 'bg-amber-100 text-amber-800' : 'bg-stone-100 text-stone-700'
                          }`}>
                            {s.status}
                          </span>
                          <p className="mt-1 text-xs font-bold text-[#1F1A17]">
                            Opened by {s.openedByName} {s.closedByName ? `· Closed by ${s.closedByName}` : ''}
                          </p>
                        </div>
                        <span className="text-[11px] text-[#78716C]">
                          {new Date(s.openedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                        <div className="rounded-xl bg-[#FAF7F2] p-2.5">
                          <span className="text-[#78716C]">Opening Cash</span>
                          <p className="font-mono font-bold text-[#1F1A17]">{money(s.openingCash)}</p>
                        </div>
                        <div className="rounded-xl bg-[#FAF7F2] p-2.5">
                          <span className="text-[#78716C]">Expected Cash</span>
                          <p className="font-mono font-bold text-[#1F1A17]">
                            {s.expectedCash !== null ? money(s.expectedCash) : 'Pending Close'}
                          </p>
                        </div>
                        <div className="rounded-xl bg-[#FAF7F2] p-2.5">
                          <span className="text-[#78716C]">Actual Counted</span>
                          <p className="font-mono font-bold text-[#1F1A17]">
                            {s.actualCash !== null ? money(s.actualCash) : '—'}
                          </p>
                        </div>
                        <div className={`rounded-xl p-2.5 ${
                          s.cashVariance === null
                            ? 'bg-[#FAF7F2] text-[#78716C]'
                            : isShortOrDiff
                              ? 'bg-rose-50 text-rose-800 border border-rose-200'
                              : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        }`}>
                          <span>Variance</span>
                          <p className="font-mono font-extrabold">
                            {s.cashVariance !== null ? money(s.cashVariance) : '—'}
                          </p>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        <section className="rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-xs">
          <h2 className="text-sm font-bold text-[#1F1A17] mb-4">KOT Void Audit Trail</h2>
          {voidLogs.length === 0 ? (
            <p className="text-xs text-[#78716C]">No voided KOT items recorded for this branch.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#F2EDE4] text-[#78716C]">
                    <th className="py-2.5 pr-3">Timestamp</th>
                    <th className="py-2.5 pr-3">Order #</th>
                    <th className="py-2.5 pr-3">Item</th>
                    <th className="py-2.5 pr-3">Qty</th>
                    <th className="py-2.5 pr-3">Reason</th>
                    <th className="py-2.5 pr-3">Voided By</th>
                    <th className="py-2.5">Approved By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2EDE4]">
                  {voidLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 pr-3 whitespace-nowrap text-[#78716C]">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-bold">#{log.orderNumber}</td>
                      <td className="py-2.5 pr-3 font-semibold text-[#1F1A17]">{log.itemName}</td>
                      <td className="py-2.5 pr-3 font-mono text-rose-700 font-bold">{log.voidedQty}</td>
                      <td className="py-2.5 pr-3 text-rose-800">{log.reason}</td>
                      <td className="py-2.5 pr-3">{log.voidedByName}</td>
                      <td className="py-2.5 font-semibold text-emerald-800">
                        {log.approvedByName || 'Manager Direct'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
