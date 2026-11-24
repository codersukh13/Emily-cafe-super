'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ShieldCheck,
  Search,
  Filter,
  Eye,
  X,
  Clock,
  User,
  Activity,
  Layers,
  ChevronLeft,
  ChevronRight,
  Lock,
} from 'lucide-react';
import { useAuth } from '../../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../../src/api/client';

interface AuditLog {
  id: string;
  actorUserId: string | null;
  actorName: string;
  actorEmail: string | null;
  restaurantId: string | null;
  branchId: string | null;
  branchName: string | null;
  action: string;
  module: string;
  recordId: string | null;
  oldValue: any;
  newValue: any;
  ipAddress: string | null;
  createdAt: string;
}

const MODULES = [
  'ALL',
  'SETTINGS',
  'INTEGRATIONS',
  'BILLING',
  'ORDERS',
  'MENU',
  'EXPENSES',
  'STAFF',
  'AUTH',
];

export default function AuditLogsPage() {
  const { user } = useAuth();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedModule, setSelectedModule] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const pageSize = 25;

  const [inspectLog, setInspectLog] = useState<AuditLog | null>(null);

  const fetchLogs = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (selectedModule !== 'ALL') params.append('module', selectedModule);
      if (search.trim()) params.append('search', search.trim());
      params.append('limit', String(pageSize));
      params.append('offset', String(page * pageSize));

      const res = await api.get<{ logs: AuditLog[]; pagination: { total: number } }>(
        `/audit-logs?${params.toString()}`,
      );
      setLogs(res.data.logs || []);
      setTotal(res.data.pagination?.total || 0);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, [selectedModule, page]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(0);
    fetchLogs();
  };

  const getModuleBadgeTone = (module: string) => {
    switch (module.toUpperCase()) {
      case 'INTEGRATIONS':
        return 'bg-purple-50 text-purple-700 border-purple-200';
      case 'BILLING':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'SETTINGS':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'EXPENSES':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'MENU':
        return 'bg-orange-50 text-orange-700 border-orange-200';
      default:
        return 'bg-stone-50 text-stone-700 border-stone-200';
    }
  };

  return (
    <div className="min-h-screen bg-[#faf7f2] pb-12">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-[#eee8df] bg-[#fffdfa]/90 backdrop-blur-md px-6 py-4">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="flex size-9 items-center justify-center rounded-xl border border-[#eee8df] bg-white text-[#817a74] hover:bg-[#f6f2ec] transition-colors"
            >
              <ArrowLeft size={16} />
            </Link>
            <div>
              <h1 className="text-lg font-bold text-[#2e2925] flex items-center gap-2">
                <ShieldCheck size={20} className="text-[#2563eb]" />
                Immutable Audit Trail
              </h1>
              <p className="text-xs text-[#aaa29a]">
                Append-only historical ledger of all sensitive operations, configuration shifts, and financial events
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl bg-blue-50 border border-blue-200 px-3 py-1.5 text-[11px] font-medium text-blue-800">
            <Lock size={12} className="text-blue-600" />
            Append-only Security Guarantee
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 pt-6">
        {/* Filter Bar */}
        <div className="rounded-2xl border border-[#eee8df] bg-white p-4 shadow-xs mb-6">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
            <form onSubmit={handleSearchSubmit} className="relative flex-1 max-w-md">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#aaa29a]" />
              <input
                type="text"
                placeholder="Search by action, actor, or details..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-xl border border-[#eee8df] bg-[#faf7f2] pl-10 pr-4 py-2 text-xs text-[#2e2925] outline-none focus:border-[#2563eb]"
              />
            </form>

            <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
              <span className="text-xs font-semibold text-[#817a74] shrink-0">Module:</span>
              {MODULES.map((mod) => (
                <button
                  key={mod}
                  onClick={() => {
                    setSelectedModule(mod);
                    setPage(0);
                  }}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium shrink-0 transition-colors ${
                    selectedModule === mod
                      ? 'bg-[#2563eb] text-white shadow-xs'
                      : 'bg-[#faf7f2] text-[#716a62] hover:bg-[#eee8df]'
                  }`}
                >
                  {mod}
                </button>
              ))}
            </div>
          </div>
        </div>

        {error && (
          <div className="mb-6 rounded-xl bg-red-50 border border-red-200 p-4 text-xs text-red-800">
            {error}
          </div>
        )}

        {/* Audit Log Table */}
        <div className="rounded-2xl border border-[#eee8df] bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#eee8df] bg-[#faf7f2] text-[11px] font-semibold text-[#817a74] uppercase tracking-wider">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-4">Module</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Branch Context</th>
                  <th className="py-3 px-4">IP Address</th>
                  <th className="py-3 px-4 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f5f1eb] text-xs">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-[#aaa29a]">
                      Loading audit records...
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-[#aaa29a]">
                      No audit log records found matching your filters.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#fcfaf7] transition-colors">
                      <td className="py-3.5 px-4 font-mono text-[11px] text-[#716a62] whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString(undefined, {
                          dateStyle: 'short',
                          timeStyle: 'medium',
                        })}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <div className="flex size-6 items-center justify-center rounded-full bg-blue-100 text-[10px] font-bold text-blue-700">
                            {log.actorName.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-semibold text-[#2e2925] leading-tight">{log.actorName}</p>
                            {log.actorEmail && (
                              <p className="text-[10px] text-[#aaa29a]">{log.actorEmail}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-semibold ${getModuleBadgeTone(log.module)}`}>
                          {log.module}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-medium text-[#2e2925]">
                        {log.action}
                      </td>
                      <td className="py-3.5 px-4 text-[#716a62]">
                        {log.branchName || 'Global Restaurant'}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[11px] text-[#aaa29a]">
                        {log.ipAddress || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => setInspectLog(log)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#eee8df] bg-white px-2.5 py-1 text-xs font-medium text-[#2563eb] hover:bg-blue-50 transition-colors"
                        >
                          <Eye size={12} />
                          Diff
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between border-t border-[#eee8df] px-4 py-3 bg-[#fffdfa]">
            <span className="text-xs text-[#aaa29a]">
              Showing {logs.length > 0 ? page * pageSize + 1 : 0} to{' '}
              {Math.min((page + 1) * pageSize, total)} of {total} events
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0}
                className="flex size-7 items-center justify-center rounded-lg border border-[#eee8df] bg-white text-[#817a74] hover:bg-[#f6f2ec] disabled:opacity-40"
              >
                <ChevronLeft size={14} />
              </button>
              <span className="text-xs font-semibold text-[#443b35]">
                Page {page + 1}
              </span>
              <button
                onClick={() => setPage((p) => p + 1)}
                disabled={(page + 1) * pageSize >= total}
                className="flex size-7 items-center justify-center rounded-lg border border-[#eee8df] bg-white text-[#817a74] hover:bg-[#f6f2ec] disabled:opacity-40"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>
      </main>

      {/* JSON Diff / Payload Inspector Modal */}
      {inspectLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-3xl rounded-2xl border border-[#eee8df] bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#eee8df] px-6 py-4 bg-[#fffdfa]">
              <div>
                <h3 className="text-sm font-bold text-[#2e2925] flex items-center gap-2">
                  <ShieldCheck size={16} className="text-[#2563eb]" />
                  Audit Event Diff Inspector
                </h3>
                <p className="text-xs text-[#aaa29a] mt-0.5">
                  Action: <span className="font-semibold text-[#443b35]">{inspectLog.action}</span> • Record:{' '}
                  <span className="font-mono">{inspectLog.recordId || 'N/A'}</span>
                </p>
              </div>
              <button
                onClick={() => setInspectLog(null)}
                className="rounded-lg p-1 text-[#aaa29a] hover:bg-[#eee8df] transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 max-h-[500px] overflow-y-auto space-y-4">
              <div className="grid grid-cols-2 gap-4">
                {/* Old Value */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-semibold text-red-600">Previous State (Old)</span>
                  </div>
                  <pre className="rounded-xl border border-red-200 bg-red-50/40 p-3 text-[11px] font-mono text-[#302a26] overflow-x-auto min-h-[160px]">
                    {inspectLog.oldValue ? JSON.stringify(inspectLog.oldValue, null, 2) : 'null (No previous record)'}
                  </pre>
                </div>

                {/* New Value */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-semibold text-emerald-600">Updated State (New)</span>
                  </div>
                  <pre className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 text-[11px] font-mono text-[#302a26] overflow-x-auto min-h-[160px]">
                    {inspectLog.newValue ? JSON.stringify(inspectLog.newValue, null, 2) : 'null (Deleted / Nullified)'}
                  </pre>
                </div>
              </div>

              {/* Event Metadata */}
              <div className="rounded-xl border border-[#eee8df] bg-[#faf7f2] p-3 text-xs grid grid-cols-3 gap-2">
                <div>
                  <span className="text-[#aaa29a] block text-[10px]">Actor:</span>
                  <span className="font-semibold text-[#2e2925]">{inspectLog.actorName}</span>
                </div>
                <div>
                  <span className="text-[#aaa29a] block text-[10px]">Client IP:</span>
                  <span className="font-mono text-[#2e2925]">{inspectLog.ipAddress || 'Internal'}</span>
                </div>
                <div>
                  <span className="text-[#aaa29a] block text-[10px]">Logged At:</span>
                  <span className="text-[#2e2925]">{new Date(inspectLog.createdAt).toLocaleString()}</span>
                </div>
              </div>
            </div>

            <div className="border-t border-[#eee8df] px-6 py-3 bg-[#faf7f2] text-right">
              <button
                onClick={() => setInspectLog(null)}
                className="rounded-xl bg-[#2e2925] px-4 py-2 text-xs font-semibold text-white hover:bg-black transition-colors"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
