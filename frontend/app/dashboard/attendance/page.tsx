'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Filter,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
  UserX,
  Users,
  X,
  XCircle,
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

type AttendanceRecord = {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  designation: string;
  department: string;
  attendanceId: string | null;
  attendanceDate: string;
  checkIn: string | null;
  checkOut: string | null;
  status: 'PRESENT' | 'ABSENT' | 'HALF_DAY' | 'LEAVE' | 'LATE' | null;
  overtimeMinutes: number;
  notes: string | null;
};

type AttendanceBoardData = {
  branchId: string;
  date: string;
  totalEmployees: number;
  presentCount: number;
  absentCount: number;
  halfDayCount: number;
  leaveCount: number;
  lateCount: number;
  unmarkedCount: number;
  records: AttendanceRecord[];
};

type LeaveRequest = {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  designation: string;
  department: string;
  branchId: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  approvedById: string | null;
  approvedByName: string | null;
  createdAt: string;
};

export default function AttendancePage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranch, setSelectedBranch] = useState<Branch | null>(null);
  const [activeTab, setActiveTab] = useState<'attendance' | 'leaves'>('attendance');

  // Attendance state
  const [selectedDate, setSelectedDate] = useState<string>(
    new Date().toISOString().split('T')[0],
  );
  const [boardData, setBoardData] = useState<AttendanceBoardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingEmpId, setSavingEmpId] = useState<string | null>(null);

  // Leaves state
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [leaveStatusFilter, setLeaveStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');
  const [showApplyLeaveModal, setShowApplyLeaveModal] = useState(false);
  const [submittingLeave, setSubmittingLeave] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    employeeId: '',
    startDate: new Date().toISOString().split('T')[0],
    endDate: new Date().toISOString().split('T')[0],
    reason: '',
  });

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  // Load user branches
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

  // Load Attendance
  const loadAttendance = useCallback(async () => {
    if (!selectedBranch) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.get<AttendanceBoardData>(
        `/staff/attendance?branchId=${selectedBranch.id}&date=${selectedDate}`,
      );
      setBoardData(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [selectedBranch, selectedDate]);

  // Load Leaves
  const loadLeaves = useCallback(async () => {
    if (!selectedBranch) return;
    try {
      let query = `branchId=${selectedBranch.id}`;
      if (leaveStatusFilter !== 'ALL') query += `&status=${leaveStatusFilter}`;
      const res = await api.get<LeaveRequest[]>(`/staff/leaves?${query}`);
      setLeaves(res.data || []);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [selectedBranch, leaveStatusFilter]);

  useEffect(() => {
    if (selectedBranch) {
      if (activeTab === 'attendance') loadAttendance();
      else loadLeaves();
    }
  }, [selectedBranch, activeTab, loadAttendance, loadLeaves]);

  // Mark status for employee
  const handleMarkStatus = async (
    employeeId: string,
    status: 'PRESENT' | 'ABSENT' | 'HALF_DAY' | 'LEAVE' | 'LATE',
    overtimeMinutes: number = 0,
    notes: string | null = null,
  ) => {
    if (!selectedBranch) return;
    setSavingEmpId(employeeId);
    setError('');

    try {
      await api.post('/staff/attendance', {
        branchId: selectedBranch.id,
        employeeId,
        attendanceDate: selectedDate,
        status,
        overtimeMinutes,
        notes,
      });

      // Update local state smoothly
      setBoardData((prev) => {
        if (!prev) return null;
        const records = prev.records.map((r) =>
          r.employeeId === employeeId ? { ...r, status, overtimeMinutes, notes } : r,
        );

        let presentCount = 0;
        let absentCount = 0;
        let halfDayCount = 0;
        let leaveCount = 0;
        let lateCount = 0;
        let unmarkedCount = 0;

        for (const r of records) {
          if (r.status === 'PRESENT') presentCount++;
          else if (r.status === 'ABSENT') absentCount++;
          else if (r.status === 'HALF_DAY') halfDayCount++;
          else if (r.status === 'LEAVE') leaveCount++;
          else if (r.status === 'LATE') lateCount++;
          else unmarkedCount++;
        }

        return {
          ...prev,
          presentCount,
          absentCount,
          halfDayCount,
          leaveCount,
          lateCount,
          unmarkedCount,
          records,
        };
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSavingEmpId(null);
    }
  };

  // Submit Leave Application
  const handleSubmitLeave = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedBranch) return;

    setSubmittingLeave(true);
    setError('');
    setSuccess('');

    try {
      await api.post('/staff/leaves', {
        branchId: selectedBranch.id,
        employeeId: leaveForm.employeeId,
        startDate: leaveForm.startDate,
        endDate: leaveForm.endDate,
        reason: leaveForm.reason.trim(),
      });

      setSuccess('Leave request submitted successfully.');
      setShowApplyLeaveModal(false);
      setLeaveForm({
        employeeId: '',
        startDate: new Date().toISOString().split('T')[0],
        endDate: new Date().toISOString().split('T')[0],
        reason: '',
      });
      await loadLeaves();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmittingLeave(false);
    }
  };

  // Approve / Reject Leave
  const handleUpdateLeaveStatus = async (leaveId: string, status: 'APPROVED' | 'REJECTED') => {
    try {
      await api.patch(`/staff/leaves/${leaveId}/status`, { status });
      setSuccess(`Leave request marked as ${status}.`);
      await loadLeaves();
      if (activeTab === 'attendance') await loadAttendance();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const pendingLeavesCount = leaves.filter((l) => l.status === 'PENDING').length;

  return (
    <div className="min-h-screen bg-[#fbf9f5] text-[#2c2622]">
      {/* Header */}
      <header className="border-b border-[#eee8df] bg-[#fffdfa] px-6 py-4">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard/staff"
              className="flex items-center gap-1.5 rounded-lg border border-[#e5ded4] bg-[#fbf9f5] px-3 py-1.5 text-xs font-semibold text-[#665e55] transition-colors hover:border-[#b85c38] hover:text-[#b85c38]"
            >
              <ArrowLeft className="h-4 w-4" />
              Staff Directory
            </Link>
            <div className="h-4 w-px bg-[#e5ded4]" />
            <div className="flex items-center gap-2">
              <Calendar className="h-6 w-6 text-[#b85c38]" />
              <div>
                <h1 className="text-xl font-bold tracking-tight text-[#2c2622]">
                  Attendance & Leave Management
                </h1>
                <p className="text-xs text-[#7d7468]">
                  Daily check-in roster, overtime hours & leave approval workflow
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
              onClick={() => (activeTab === 'attendance' ? loadAttendance() : loadLeaves())}
              disabled={loading}
              className="flex items-center gap-1.5 rounded-xl border border-[#e5ded4] bg-white px-3.5 py-2 text-xs font-medium text-[#665e55] shadow-xs hover:border-[#b85c38] hover:text-[#b85c38] disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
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

        {/* Top Navigation Tabs */}
        <div className="mb-6 flex items-center justify-between border-b border-[#eee8df] pb-4">
          <div className="flex gap-2">
            <button
              onClick={() => setActiveTab('attendance')}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                activeTab === 'attendance'
                  ? 'bg-[#b85c38] text-white shadow-xs'
                  : 'bg-white border border-[#e5ded4] text-[#665e55] hover:text-[#2c2622]'
              }`}
            >
              <UserCheck className="h-4 w-4" />
              Daily Attendance Board
            </button>

            <button
              onClick={() => setActiveTab('leaves')}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                activeTab === 'leaves'
                  ? 'bg-[#b85c38] text-white shadow-xs'
                  : 'bg-white border border-[#e5ded4] text-[#665e55] hover:text-[#2c2622]'
              }`}
            >
              <Calendar className="h-4 w-4" />
              Leave Requests
              {pendingLeavesCount > 0 && (
                <span className="rounded-full bg-amber-500 text-white px-2 py-0.5 text-[10px] font-bold">
                  {pendingLeavesCount}
                </span>
              )}
            </button>
          </div>

          {activeTab === 'attendance' ? (
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-[#7d7468]">Date:</span>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="rounded-xl border border-[#e5ded4] bg-white px-3 py-1.5 text-xs font-semibold text-[#2c2622] shadow-xs focus:border-[#b85c38] focus:outline-hidden"
              />
            </div>
          ) : (
            <button
              onClick={() => {
                if (boardData?.records?.length) {
                  setLeaveForm((prev) => ({ ...prev, employeeId: boardData.records[0].employeeId }));
                }
                setShowApplyLeaveModal(true);
              }}
              className="flex items-center gap-1.5 rounded-xl bg-[#b85c38] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#a04e2e]"
            >
              <Plus className="h-4 w-4" />
              Apply Leave
            </button>
          )}
        </div>

        {/* TAB 1: DAILY ATTENDANCE BOARD */}
        {activeTab === 'attendance' && (
          <>
            {/* Daily Summary Bar */}
            <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-2xl border border-[#eee8df] bg-white p-4 shadow-xs">
                <span className="text-[11px] font-medium text-[#7d7468]">Total Staff</span>
                <div className="mt-1 text-xl font-bold text-[#2c2622]">
                  {boardData?.totalEmployees || 0}
                </div>
              </div>
              <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4 shadow-xs">
                <span className="text-[11px] font-medium text-emerald-800">Present</span>
                <div className="mt-1 text-xl font-bold text-emerald-700">
                  {boardData?.presentCount || 0}
                </div>
              </div>
              <div className="rounded-2xl border border-red-100 bg-red-50/50 p-4 shadow-xs">
                <span className="text-[11px] font-medium text-red-800">Absent</span>
                <div className="mt-1 text-xl font-bold text-red-700">
                  {boardData?.absentCount || 0}
                </div>
              </div>
              <div className="rounded-2xl border border-amber-100 bg-amber-50/50 p-4 shadow-xs">
                <span className="text-[11px] font-medium text-amber-800">Half Day</span>
                <div className="mt-1 text-xl font-bold text-amber-700">
                  {boardData?.halfDayCount || 0}
                </div>
              </div>
              <div className="rounded-2xl border border-blue-100 bg-blue-50/50 p-4 shadow-xs">
                <span className="text-[11px] font-medium text-blue-800">On Leave</span>
                <div className="mt-1 text-xl font-bold text-blue-700">
                  {boardData?.leaveCount || 0}
                </div>
              </div>
              <div className="rounded-2xl border border-purple-100 bg-purple-50/50 p-4 shadow-xs">
                <span className="text-[11px] font-medium text-purple-800">Late</span>
                <div className="mt-1 text-xl font-bold text-purple-700">
                  {boardData?.lateCount || 0}
                </div>
              </div>
            </div>

            {/* Attendance Roster Table */}
            <div className="overflow-hidden rounded-2xl border border-[#eee8df] bg-white shadow-xs">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#eee8df] bg-[#fbf9f5] text-[11px] font-semibold uppercase tracking-wider text-[#7d7468]">
                  <tr>
                    <th className="px-5 py-4">Employee</th>
                    <th className="px-5 py-4">Designation & Dept</th>
                    <th className="px-5 py-4">Quick Mark Status</th>
                    <th className="px-5 py-4">Current Status</th>
                    <th className="px-5 py-4">Overtime (Mins)</th>
                    <th className="px-5 py-4">Shift Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eee8df] text-[#2c2622]">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-[#7d7468]">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <LoaderCircle className="h-6 w-6 animate-spin text-[#b85c38]" />
                          <span>Loading attendance roster...</span>
                        </div>
                      </td>
                    </tr>
                  ) : !boardData || boardData.records.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-[#7d7468]">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <Users className="h-8 w-8 text-[#d1c7bc]" />
                          <span className="font-medium text-[#2c2622]">No active staff found</span>
                          <span className="text-[11px] text-[#7d7468]">
                            Add employees in the Staff Directory to track daily attendance.
                          </span>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    boardData.records.map((r) => {
                      const isSaving = savingEmpId === r.employeeId;

                      return (
                        <tr key={r.employeeId} className="transition-colors hover:bg-[#faf7f2]/60">
                          {/* Employee */}
                          <td className="px-5 py-4">
                            <span className="font-semibold text-[#2c2622]">{r.employeeName}</span>
                            <span className="block text-[11px] font-mono text-[#7d7468]">
                              {r.employeeCode}
                            </span>
                          </td>

                          {/* Designation */}
                          <td className="px-5 py-4">
                            <span className="font-medium text-[#2c2622]">{r.designation}</span>
                            <span className="block text-[11px] text-[#7d7468]">{r.department}</span>
                          </td>

                          {/* Quick Mark Buttons */}
                          <td className="px-5 py-4">
                            <div className="flex items-center gap-1.5">
                              <button
                                disabled={isSaving}
                                onClick={() => handleMarkStatus(r.employeeId, 'PRESENT')}
                                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                  r.status === 'PRESENT'
                                    ? 'bg-emerald-600 text-white shadow-xs'
                                    : 'border border-[#e5ded4] bg-white text-[#665e55] hover:bg-emerald-50 hover:text-emerald-700'
                                }`}
                              >
                                Present
                              </button>
                              <button
                                disabled={isSaving}
                                onClick={() => handleMarkStatus(r.employeeId, 'ABSENT')}
                                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                  r.status === 'ABSENT'
                                    ? 'bg-red-600 text-white shadow-xs'
                                    : 'border border-[#e5ded4] bg-white text-[#665e55] hover:bg-red-50 hover:text-red-700'
                                }`}
                              >
                                Absent
                              </button>
                              <button
                                disabled={isSaving}
                                onClick={() => handleMarkStatus(r.employeeId, 'HALF_DAY')}
                                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                  r.status === 'HALF_DAY'
                                    ? 'bg-amber-600 text-white shadow-xs'
                                    : 'border border-[#e5ded4] bg-white text-[#665e55] hover:bg-amber-50 hover:text-amber-700'
                                }`}
                              >
                                Half-Day
                              </button>
                              <button
                                disabled={isSaving}
                                onClick={() => handleMarkStatus(r.employeeId, 'LATE')}
                                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                  r.status === 'LATE'
                                    ? 'bg-purple-600 text-white shadow-xs'
                                    : 'border border-[#e5ded4] bg-white text-[#665e55] hover:bg-purple-50 hover:text-purple-700'
                                }`}
                              >
                                Late
                              </button>
                            </div>
                          </td>

                          {/* Current Status Badge */}
                          <td className="px-5 py-4">
                            {r.status ? (
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                                  r.status === 'PRESENT'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : r.status === 'ABSENT'
                                    ? 'bg-red-100 text-red-800'
                                    : r.status === 'HALF_DAY'
                                    ? 'bg-amber-100 text-amber-800'
                                    : r.status === 'LEAVE'
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-purple-100 text-purple-800'
                                }`}
                              >
                                {r.status}
                              </span>
                            ) : (
                              <span className="text-[11px] italic text-[#a3988b]">Unmarked</span>
                            )}
                          </td>

                          {/* Overtime */}
                          <td className="px-5 py-4">
                            <input
                              type="number"
                              min="0"
                              step="15"
                              value={r.overtimeMinutes}
                              onChange={(e) => {
                                const val = parseInt(e.target.value) || 0;
                                handleMarkStatus(r.employeeId, r.status || 'PRESENT', val, r.notes);
                              }}
                              className="w-20 rounded-lg border border-[#e5ded4] bg-white px-2 py-1 text-center font-medium focus:border-[#b85c38] focus:outline-hidden"
                            />
                          </td>

                          {/* Notes */}
                          <td className="px-5 py-4">
                            <input
                              type="text"
                              placeholder="Add shift remarks..."
                              defaultValue={r.notes || ''}
                              onBlur={(e) => {
                                handleMarkStatus(
                                  r.employeeId,
                                  r.status || 'PRESENT',
                                  r.overtimeMinutes,
                                  e.target.value,
                                );
                              }}
                              className="w-full rounded-lg border border-[#e5ded4] bg-white px-2 py-1 text-xs text-[#665e55] focus:border-[#b85c38] focus:outline-hidden"
                            />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* TAB 2: LEAVE REQUESTS */}
        {activeTab === 'leaves' && (
          <div className="overflow-hidden rounded-2xl border border-[#eee8df] bg-white shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#eee8df] bg-[#fbf9f5] text-[11px] font-semibold uppercase tracking-wider text-[#7d7468]">
                <tr>
                  <th className="px-5 py-4">Employee</th>
                  <th className="px-5 py-4">Duration & Dates</th>
                  <th className="px-5 py-4">Reason</th>
                  <th className="px-5 py-4">Status</th>
                  <th className="px-5 py-4">Approved / Handled By</th>
                  <th className="px-5 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eee8df] text-[#2c2622]">
                {leaves.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-[#7d7468]">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <Calendar className="h-8 w-8 text-[#d1c7bc]" />
                        <span className="font-medium text-[#2c2622]">No leave requests found</span>
                        <span className="text-[11px] text-[#7d7468]">
                          Staff leave requests will appear here for manager approval.
                        </span>
                      </div>
                    </td>
                  </tr>
                ) : (
                  leaves.map((l) => (
                    <tr key={l.id} className="transition-colors hover:bg-[#faf7f2]/60">
                      {/* Employee */}
                      <td className="px-5 py-4">
                        <span className="font-semibold text-[#2c2622]">{l.employeeName}</span>
                        <span className="block text-[11px] text-[#7d7468]">
                          {l.designation} ({l.department})
                        </span>
                      </td>

                      {/* Dates */}
                      <td className="px-5 py-4 font-medium text-[#2c2622]">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-[#a3988b]" />
                          {l.startDate} → {l.endDate}
                        </div>
                      </td>

                      {/* Reason */}
                      <td className="px-5 py-4 max-w-sm">
                        <p className="text-[#665e55]">{l.reason}</p>
                      </td>

                      {/* Status */}
                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                            l.status === 'APPROVED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : l.status === 'REJECTED'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {l.status}
                        </span>
                      </td>

                      {/* Approved By */}
                      <td className="px-5 py-4 text-[#7d7468]">{l.approvedByName || '—'}</td>

                      {/* Actions */}
                      <td className="px-5 py-4 text-right">
                        {l.status === 'PENDING' ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleUpdateLeaveStatus(l.id, 'APPROVED')}
                              className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-700"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Approve
                            </button>
                            <button
                              onClick={() => handleUpdateLeaveStatus(l.id, 'REJECTED')}
                              className="flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1 font-semibold text-white hover:bg-red-700"
                            >
                              <X className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-[#a3988b] font-medium">Decided</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {/* APPLY LEAVE MODAL */}
      {showApplyLeaveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-[#eee8df] bg-white shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[#eee8df] bg-[#fbf9f5] px-6 py-4">
              <div className="flex items-center gap-2">
                <Calendar className="h-5 w-5 text-[#b85c38]" />
                <h2 className="text-base font-bold text-[#2c2622]">Apply Staff Leave</h2>
              </div>
              <button
                onClick={() => setShowApplyLeaveModal(false)}
                className="rounded-xl p-1.5 text-[#7d7468] hover:bg-[#eee8df] hover:text-[#2c2622]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitLeave} className="space-y-4 p-6 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-[#2c2622]">Select Employee *</label>
                <select
                  aria-label="Select Employee"
                  value={leaveForm.employeeId}
                  onChange={(e) => setLeaveForm({ ...leaveForm, employeeId: e.target.value })}
                  className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                  required
                >
                  <option value="">Choose employee...</option>
                  {boardData?.records?.map((r) => (
                    <option key={r.employeeId} value={r.employeeId}>
                      {r.employeeName} ({r.employeeCode} - {r.designation})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#2c2622]">Start Date *</label>
                  <input
                    type="date"
                    value={leaveForm.startDate}
                    onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#2c2622]">End Date *</label>
                  <input
                    type="date"
                    value={leaveForm.endDate}
                    onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#2c2622]">Reason for Leave *</label>
                <textarea
                  rows={3}
                  placeholder="e.g. Medical emergency, Family wedding..."
                  value={leaveForm.reason}
                  onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                  className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#eee8df]">
                <button
                  type="button"
                  onClick={() => setShowApplyLeaveModal(false)}
                  className="rounded-xl border border-[#e5ded4] bg-white px-4 py-2 font-semibold text-[#665e55]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingLeave}
                  className="flex items-center gap-1.5 rounded-xl bg-[#b85c38] px-5 py-2 font-semibold text-white shadow-xs hover:bg-[#a04e2e] disabled:opacity-50"
                >
                  {submittingLeave ? <LoaderCircle className="h-4 w-4 animate-spin" /> : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

