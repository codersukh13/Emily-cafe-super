'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Coins,
  Copy,
  Edit2,
  Eye,
  EyeOff,
  Filter,
  KeyRound,
  LoaderCircle,
  Mail,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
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

type Employee = {
  id: string;
  restaurantId: string;
  branchId: string;
  branchName: string;
  userId: string | null;
  employeeCode: string;
  name: string;
  mobile: string;
  email: string | null;
  address: string | null;
  designation: string;
  department: string;
  joiningDate: string;
  salary: number | null;
  canViewSalary: boolean;
  status: 'active' | 'inactive' | 'terminated';
  createdAt: string;
};

export default function StaffPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranch, setSelectedBranch] = useState<Branch | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'active' | 'inactive'>('active');
  const [showSalaries, setShowSalaries] = useState(false);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [editEmployee, setEditEmployee] = useState<Employee | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Add Form
  const [addForm, setAddForm] = useState({
    employeeCode: '',
    name: '',
    mobile: '',
    email: '',
    address: '',
    designation: 'Staff',
    department: 'Service',
    joiningDate: new Date().toISOString().split('T')[0],
    salary: '',
    createLogin: false,
    branchRole: 'WAITER' as 'BRANCH_MANAGER' | 'CASHIER' | 'WAITER' | 'KITCHEN_STAFF' | 'INVENTORY_MANAGER' | 'ACCOUNTANT',
    password: '',
  });
  const [showAddPassword, setShowAddPassword] = useState(false);
  const [credentialsModal, setCredentialsModal] = useState<{
    title: string;
    email: string;
    temporaryPassword: string;
    role: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);
  const [resettingId, setResettingId] = useState('');

  // Edit Form
  const [editForm, setEditForm] = useState({
    name: '',
    mobile: '',
    email: '',
    address: '',
    designation: '',
    department: '',
    joiningDate: '',
    salary: '',
    status: 'active' as 'active' | 'inactive' | 'terminated',
  });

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

  // Load Employees
  const loadEmployees = useCallback(async () => {
    if (!selectedBranch) return;
    setLoading(true);
    setError('');
    try {
      let query = `branchId=${selectedBranch.id}`;
      if (statusFilter !== 'ALL') query += `&status=${statusFilter}`;
      if (departmentFilter !== 'ALL') query += `&department=${departmentFilter}`;

      const res = await api.get<Employee[]>(`/staff/employees?${query}`);
      setEmployees(res.data || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [selectedBranch, statusFilter, departmentFilter]);

  useEffect(() => {
    if (selectedBranch) loadEmployees();
  }, [selectedBranch, loadEmployees]);

  const generateClientPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$';
    let out = '';
    for (let i = 0; i < 10; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  };

  // Open add modal with auto-generated code
  const openAddModal = () => {
    const nextSeq = employees.length + 1;
    const code = `EMP-${String(nextSeq).padStart(3, '0')}`;
    setAddForm({
      employeeCode: code,
      name: '',
      mobile: '',
      email: '',
      address: '',
      designation: 'Waiter',
      department: 'Service',
      joiningDate: new Date().toISOString().split('T')[0],
      salary: '',
      createLogin: false,
      branchRole: 'WAITER',
      password: '',
    });
    setShowAddPassword(false);
    setShowAddModal(true);
  };

  // Open edit modal
  const openEditModal = (emp: Employee) => {
    setEditEmployee(emp);
    setEditForm({
      name: emp.name,
      mobile: emp.mobile,
      email: emp.email || '',
      address: emp.address || '',
      designation: emp.designation,
      department: emp.department,
      joiningDate: emp.joiningDate,
      salary: emp.salary !== null ? String(emp.salary) : '',
      status: emp.status,
    });
  };

  // Submit new employee
  const handleAddEmployee = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedBranch) return;

    setSubmitting(true);
    setError('');
    setSuccess('');

    try {
      const { data } = await api.post<{ credentials?: { email: string; temporaryPassword: string; role: string } }>('/staff/employees', {
        branchId: selectedBranch.id,
        employeeCode: addForm.employeeCode.trim(),
        name: addForm.name.trim(),
        mobile: addForm.mobile.trim(),
        email: addForm.email.trim() || null,
        address: addForm.address.trim() || null,
        designation: addForm.designation.trim(),
        department: addForm.department.trim(),
        joiningDate: addForm.joiningDate,
        salary: parseFloat(addForm.salary) || 0,
        createLogin: addForm.createLogin,
        ...(addForm.createLogin
          ? {
              branchRole: addForm.branchRole,
              ...(addForm.password.trim() ? { password: addForm.password.trim() } : {}),
            }
          : {}),
      });

      setSuccess(`Employee "${addForm.name}" created successfully.`);
      setShowAddModal(false);
      if (data.credentials) {
        setCopiedCreds(false);
        setCredentialsModal({
          title: 'Staff Login Credentials Ready',
          ...data.credentials,
        });
      }
      await loadEmployees();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (emp: Employee) => {
    setResettingId(emp.id);
    setError('');
    try {
      const { data } = await api.post<{ email: string; temporaryPassword: string; role: string }>(
        `/staff/employees/${encodeURIComponent(emp.id)}/reset-password`,
        {},
      );
      setCopiedCreds(false);
      setCredentialsModal({
        title: `Password Reset — ${emp.name}`,
        email: data.email,
        temporaryPassword: data.temporaryPassword,
        role: data.role,
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setResettingId('');
    }
  };

  // Submit edit employee
  const handleEditEmployee = async (e: FormEvent) => {
    e.preventDefault();
    if (!editEmployee) return;

    setSubmitting(true);
    setError('');
    setSuccess('');

    try {
      const updateData: any = {
        name: editForm.name.trim(),
        mobile: editForm.mobile.trim(),
        email: editForm.email.trim() || null,
        address: editForm.address.trim() || null,
        designation: editForm.designation.trim(),
        department: editForm.department.trim(),
        joiningDate: editForm.joiningDate,
        status: editForm.status,
      };

      if (editForm.salary !== '' && editEmployee.canViewSalary) {
        updateData.salary = parseFloat(editForm.salary) || 0;
      }

      await api.patch(`/staff/employees/${editEmployee.id}`, updateData);

      setSuccess(`Employee "${editForm.name}" updated successfully.`);
      setEditEmployee(null);
      await loadEmployees();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  // Deactivate employee
  const handleDeactivate = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to deactivate ${name}?`)) return;
    try {
      await api.delete(`/staff/employees/${id}`);
      setSuccess(`Employee "${name}" deactivated.`);
      await loadEmployees();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  // Filtered employees
  const departments = Array.from(new Set(employees.map((e) => e.department)));
  const filteredEmployees = employees.filter((emp) => {
    const term = search.toLowerCase();
    const matchesSearch =
      emp.name.toLowerCase().includes(term) ||
      emp.employeeCode.toLowerCase().includes(term) ||
      emp.designation.toLowerCase().includes(term) ||
      emp.department.toLowerCase().includes(term) ||
      emp.mobile.includes(term);
    return matchesSearch;
  });

  const totalStaff = employees.length;
  const activeStaff = employees.filter((e) => e.status === 'active').length;
  const canViewAnySalary = employees.some((e) => e.canViewSalary);
  const totalPayroll = employees
    .filter((e) => e.status === 'active' && e.salary !== null)
    .reduce((sum, e) => sum + (e.salary || 0), 0);

  return (
    <div className="min-h-screen bg-[#fbf9f5] text-[#2c2622]">
      {/* Header */}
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
              <Users className="h-6 w-6 text-[#b85c38]" />
              <div>
                <h1 className="text-xl font-bold tracking-tight text-[#2c2622]">Staff Directory</h1>
                <p className="text-xs text-[#7d7468]">
                  Manage branch employees, designations, departments & role-protected payroll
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

            <Link
              href="/dashboard/attendance"
              className="flex items-center gap-1.5 rounded-xl border border-[#e5ded4] bg-white px-3.5 py-2 text-xs font-medium text-[#665e55] shadow-xs hover:border-[#b85c38] hover:text-[#b85c38]"
            >
              <Calendar className="h-4 w-4 text-[#b85c38]" />
              Attendance & Leaves
            </Link>

            <button
              onClick={openAddModal}
              className="flex items-center gap-2 rounded-xl bg-[#b85c38] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#a04e2e] transition-colors"
            >
              <UserPlus className="h-4 w-4" />
              Add Employee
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

        {/* Metrics Row */}
        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#7d7468]">Total Staff</span>
              <div className="rounded-xl bg-[#fbf9f5] p-2 text-[#7d7468]">
                <Users className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-[#2c2622]">{totalStaff}</div>
            <span className="text-[11px] text-[#7d7468]">Registered branch employees</span>
          </div>

          <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#7d7468]">Active Staff</span>
              <div className="rounded-xl bg-emerald-50 p-2 text-emerald-600">
                <UserCheck className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-emerald-700">{activeStaff}</div>
            <span className="text-[11px] text-emerald-600 font-medium">Currently on duty roster</span>
          </div>

          <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#7d7468]">Monthly Payroll</span>
              <div className="rounded-xl bg-[#b85c38]/10 p-2 text-[#b85c38]">
                <Coins className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-[#b85c38]">
              {canViewAnySalary ? (
                `₹${totalPayroll.toLocaleString('en-IN')}`
              ) : (
                <span className="text-sm font-normal text-[#a3988b]">Protected</span>
              )}
            </div>
            <span className="text-[11px] text-[#7d7468]">Active employee salaries</span>
          </div>

          <div className="rounded-2xl border border-[#eee8df] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#7d7468]">Departments</span>
              <div className="rounded-xl bg-blue-50 p-2 text-blue-600">
                <Building2 className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-[#2c2622]">
              {departments.length || 0}
            </div>
            <span className="text-[11px] text-blue-600 font-medium">Functional job divisions</span>
          </div>
        </div>

        {/* Filters and Controls */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#eee8df] bg-white p-4 shadow-xs">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            {/* Search */}
            <div className="relative min-w-[220px] flex-1 max-w-sm">
              <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#a3988b]" />
              <input
                type="text"
                placeholder="Search name, code, designation, mobile..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-xl border border-[#e5ded4] bg-[#fbf9f5] py-2.5 pl-10 pr-4 text-xs font-medium text-[#2c2622] placeholder-[#a3988b] focus:border-[#b85c38] focus:bg-white focus:outline-hidden"
              />
            </div>

            {/* Department Filter */}
            <div className="flex items-center gap-1.5 overflow-x-auto py-1">
              <button
                onClick={() => setDepartmentFilter('ALL')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  departmentFilter === 'ALL'
                    ? 'bg-[#2c2622] text-white'
                    : 'bg-[#fbf9f5] text-[#7d7468] hover:bg-[#eee8df]'
                }`}
              >
                All Depts
              </button>
              {departments.map((d) => (
                <button
                  key={d}
                  onClick={() => setDepartmentFilter(d)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    departmentFilter === d
                      ? 'bg-[#b85c38] text-white'
                      : 'bg-[#fbf9f5] text-[#7d7468] hover:bg-[#eee8df]'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Salary privacy toggle */}
            {canViewAnySalary && (
              <button
                onClick={() => setShowSalaries(!showSalaries)}
                className="flex items-center gap-1.5 rounded-xl border border-[#e5ded4] bg-[#fbf9f5] px-3 py-2 text-xs font-medium text-[#665e55] hover:border-[#b85c38]"
              >
                {showSalaries ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                {showSalaries ? 'Hide Salaries' : 'Show Salaries'}
              </button>
            )}

            {/* Status Tabs */}
            <div className="flex rounded-xl border border-[#e5ded4] bg-[#fbf9f5] p-1">
              <button
                onClick={() => setStatusFilter('active')}
                className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                  statusFilter === 'active'
                    ? 'bg-white font-semibold text-emerald-700 shadow-xs'
                    : 'text-[#7d7468] hover:text-[#2c2622]'
                }`}
              >
                Active
              </button>
              <button
                onClick={() => setStatusFilter('inactive')}
                className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                  statusFilter === 'inactive'
                    ? 'bg-white font-semibold text-amber-700 shadow-xs'
                    : 'text-[#7d7468] hover:text-[#2c2622]'
                }`}
              >
                Inactive
              </button>
              <button
                onClick={() => setStatusFilter('ALL')}
                className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                  statusFilter === 'ALL'
                    ? 'bg-white font-semibold text-[#2c2622] shadow-xs'
                    : 'text-[#7d7468] hover:text-[#2c2622]'
                }`}
              >
                All
              </button>
            </div>
          </div>
        </div>

        {/* Staff Table */}
        <div className="overflow-hidden rounded-2xl border border-[#eee8df] bg-white shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#eee8df] bg-[#fbf9f5] text-[11px] font-semibold uppercase tracking-wider text-[#7d7468]">
              <tr>
                <th className="px-5 py-4">Employee</th>
                <th className="px-5 py-4">Code</th>
                <th className="px-5 py-4">Designation & Dept</th>
                <th className="px-5 py-4">Contact</th>
                <th className="px-5 py-4">Joining Date</th>
                <th className="px-5 py-4">Salary</th>
                <th className="px-5 py-4">Status</th>
                <th className="px-5 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eee8df] text-[#2c2622]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[#7d7468]">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <LoaderCircle className="h-6 w-6 animate-spin text-[#b85c38]" />
                      <span>Loading staff directory...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[#7d7468]">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Users className="h-8 w-8 text-[#d1c7bc]" />
                      <span className="font-medium text-[#2c2622]">No employees found</span>
                      <span className="text-[11px] text-[#7d7468]">
                        Click "Add Employee" to register staff for this branch.
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => (
                  <tr key={emp.id} className="transition-colors hover:bg-[#faf7f2]/60">
                    {/* Name with Avatar */}
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#b85c38]/10 font-bold text-[#b85c38]">
                          {emp.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <span className="font-semibold text-[#2c2622]">{emp.name}</span>
                          {emp.address && (
                            <span className="block text-[10px] text-[#a3988b] truncate max-w-xs">
                              {emp.address}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Code */}
                    <td className="px-5 py-4 font-mono font-medium text-[#665e55]">
                      {emp.employeeCode}
                    </td>

                    {/* Designation & Dept */}
                    <td className="px-5 py-4">
                      <span className="font-semibold text-[#2c2622]">{emp.designation}</span>
                      <span className="block text-[11px] text-[#7d7468]">{emp.department}</span>
                    </td>

                    {/* Contact */}
                    <td className="px-5 py-4 text-[#665e55]">
                      <div className="flex items-center gap-1.5">
                        <Phone className="h-3 w-3 text-[#a3988b]" />
                        {emp.mobile}
                      </div>
                      {emp.email && (
                        <div className="flex items-center gap-1.5 text-[10px] text-[#a3988b]">
                          <Mail className="h-3 w-3" />
                          {emp.email}
                        </div>
                      )}
                    </td>

                    {/* Joining Date */}
                    <td className="px-5 py-4 text-[#7d7468]">{emp.joiningDate}</td>

                    {/* Salary (Role-Protected) */}
                    <td className="px-5 py-4 font-semibold">
                      {emp.canViewSalary ? (
                        showSalaries ? (
                          <span className="text-[#2c2622]">₹{emp.salary?.toFixed(2)}</span>
                        ) : (
                          <span className="text-[#a3988b] font-mono tracking-widest">••••••</span>
                        )
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded bg-[#eee8df] px-1.5 py-0.5 text-[10px] text-[#7d7468]">
                          <Shield className="h-2.5 w-2.5" />
                          Restricted
                        </span>
                      )}
                    </td>

                    {/* Status */}
                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                          emp.status === 'active'
                            ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border border-zinc-200 bg-zinc-50 text-zinc-600'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            emp.status === 'active' ? 'bg-emerald-600' : 'bg-zinc-400'
                          }`}
                        />
                        {emp.status}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="px-5 py-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {emp.userId && (
                          <button
                            type="button"
                            disabled={resettingId === emp.id}
                            onClick={() => handleResetPassword(emp)}
                            className="rounded-lg p-1.5 text-[#7d7468] hover:bg-amber-50 hover:text-amber-700 transition-colors disabled:opacity-50"
                            title="Reset app login password"
                          >
                            {resettingId === emp.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                          </button>
                        )}
                        <button
                          onClick={() => openEditModal(emp)}
                          className="rounded-lg p-1.5 text-[#7d7468] hover:bg-[#eee8df] hover:text-[#2c2622] transition-colors"
                          title="Edit employee"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        {emp.status === 'active' && (
                          <button
                            onClick={() => handleDeactivate(emp.id, emp.name)}
                            className="rounded-lg p-1.5 text-[#7d7468] hover:bg-red-50 hover:text-red-600 transition-colors"
                            title="Deactivate employee"
                          >
                            <Trash2 className="h-4 w-4" />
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
      </main>

      {/* ADD EMPLOYEE MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-3xl border border-[#eee8df] bg-white shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[#eee8df] bg-[#fbf9f5] px-6 py-4">
              <div className="flex items-center gap-2">
                <UserPlus className="h-5 w-5 text-[#b85c38]" />
                <h2 className="text-base font-bold text-[#2c2622]">Add New Employee</h2>
              </div>
              <button
                onClick={() => setShowAddModal(false)}
                className="rounded-xl p-1.5 text-[#7d7468] hover:bg-[#eee8df] hover:text-[#2c2622]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddEmployee} className="space-y-4 p-6 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#2c2622]">Employee Code *</label>
                  <input
                    type="text"
                    value={addForm.employeeCode}
                    onChange={(e) => setAddForm({ ...addForm, employeeCode: e.target.value })}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-mono font-semibold text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#2c2622]">Full Name *</label>
                  <input
                    type="text"
                    placeholder="e.g. Ramesh Kumar"
                    value={addForm.name}
                    onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#2c2622]">Mobile Number *</label>
                  <input
                    type="tel"
                    placeholder="+91 9876543210"
                    value={addForm.mobile}
                    onChange={(e) => setAddForm({ ...addForm, mobile: e.target.value })}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#2c2622]">
                    Email Address {addForm.createLogin ? '*' : ''}
                  </label>
                  <input
                    type="email"
                    placeholder="ramesh@cafe.com"
                    value={addForm.email}
                    onChange={(e) => setAddForm({ ...addForm, email: e.target.value })}
                    required={addForm.createLogin}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#2c2622]">Designation *</label>
                  <input
                    type="text"
                    placeholder="e.g. Head Chef, Waiter"
                    value={addForm.designation}
                    onChange={(e) => setAddForm({ ...addForm, designation: e.target.value })}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#2c2622]">Department *</label>
                  <select
                    aria-label="Department"
                    value={addForm.department}
                    onChange={(e) => setAddForm({ ...addForm, department: e.target.value })}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                  >
                    <option value="Kitchen">Kitchen</option>
                    <option value="Service">Service / Front of House</option>
                    <option value="Bar">Bar & Beverage</option>
                    <option value="Management">Management</option>
                    <option value="Cleaning">Cleaning / Stewarding</option>
                    <option value="Accounts">Accounts</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#2c2622]">Joining Date *</label>
                  <input
                    type="date"
                    value={addForm.joiningDate}
                    onChange={(e) => setAddForm({ ...addForm, joiningDate: e.target.value })}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#2c2622]">Monthly Salary (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    placeholder="e.g. 25000"
                    value={addForm.salary}
                    onChange={(e) => setAddForm({ ...addForm, salary: e.target.value })}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-semibold text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#2c2622]">Residential Address</label>
                <textarea
                  rows={2}
                  placeholder="Street address, city, pincode"
                  value={addForm.address}
                  onChange={(e) => setAddForm({ ...addForm, address: e.target.value })}
                  className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                />
              </div>

              {/* Enable App Login Account Toggle */}
              <div className="rounded-2xl border border-[#e5ded4] bg-[#fbf9f5] p-3.5 space-y-3">
                <label className="flex items-center justify-between cursor-pointer">
                  <div>
                    <span className="font-bold text-[#2c2622] block">Enable App Login Account</span>
                    <span className="text-[11px] text-[#7d7468]">Create login credentials & assign branch role in one step</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={addForm.createLogin}
                    onChange={(e) => setAddForm({ ...addForm, createLogin: e.target.checked })}
                    className="h-4 w-4 accent-[#b85c38]"
                  />
                </label>

                {addForm.createLogin && (
                  <div className="grid grid-cols-1 gap-3 pt-2 border-t border-[#eee8df] sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-semibold text-[#2c2622]">App Role *</label>
                      <select
                        value={addForm.branchRole}
                        onChange={(e) => setAddForm({ ...addForm, branchRole: e.target.value as typeof addForm.branchRole })}
                        className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                      >
                        <option value="WAITER">Waiter</option>
                        <option value="CASHIER">Cashier / Receptionist</option>
                        <option value="KITCHEN_STAFF">Kitchen Staff</option>
                        <option value="BRANCH_MANAGER">Branch Manager</option>
                        <option value="INVENTORY_MANAGER">Inventory Manager</option>
                        <option value="ACCOUNTANT">Accountant</option>
                      </select>
                    </div>
                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label className="font-semibold text-[#2c2622]">Login Password</label>
                        <button
                          type="button"
                          onClick={() => setAddForm({ ...addForm, password: generateClientPassword() })}
                          className="text-[11px] font-bold text-[#b85c38] hover:underline"
                        >
                          Auto-Generate
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          type={showAddPassword ? 'text' : 'password'}
                          value={addForm.password}
                          onChange={(e) => setAddForm({ ...addForm, password: e.target.value })}
                          placeholder="Leave blank to auto-generate"
                          className="w-full rounded-xl border border-[#e5ded4] bg-white pl-3 pr-9 py-2 font-mono text-xs text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                        />
                        <button
                          type="button"
                          onClick={() => setShowAddPassword((s) => !s)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7d7468]"
                          aria-label={showAddPassword ? 'Hide password' : 'Show password'}
                        >
                          {showAddPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#eee8df]">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-xl border border-[#e5ded4] bg-white px-4 py-2 font-semibold text-[#665e55]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-1.5 rounded-xl bg-[#b85c38] px-5 py-2 font-semibold text-white shadow-xs hover:bg-[#a04e2e] disabled:opacity-50"
                >
                  {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : 'Create Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT EMPLOYEE MODAL */}
      {editEmployee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-3xl border border-[#eee8df] bg-white shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[#eee8df] bg-[#fbf9f5] px-6 py-4">
              <div className="flex items-center gap-2">
                <Edit2 className="h-5 w-5 text-[#b85c38]" />
                <h2 className="text-base font-bold text-[#2c2622]">
                  Edit Employee: {editEmployee.employeeCode}
                </h2>
              </div>
              <button
                onClick={() => setEditEmployee(null)}
                className="rounded-xl p-1.5 text-[#7d7468] hover:bg-[#eee8df] hover:text-[#2c2622]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleEditEmployee} className="space-y-4 p-6 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#2c2622]">Full Name *</label>
                  <input
                    type="text"
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#2c2622]">Status</label>
                  <select
                    aria-label="Status"
                    value={editForm.status}
                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value as any })}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="terminated">Terminated</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#2c2622]">Mobile *</label>
                  <input
                    type="tel"
                    value={editForm.mobile}
                    onChange={(e) => setEditForm({ ...editForm, mobile: e.target.value })}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#2c2622]">Email</label>
                  <input
                    type="email"
                    value={editForm.email}
                    onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#2c2622]">Designation *</label>
                  <input
                    type="text"
                    value={editForm.designation}
                    onChange={(e) => setEditForm({ ...editForm, designation: e.target.value })}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#2c2622]">Department *</label>
                  <input
                    type="text"
                    value={editForm.department}
                    onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-medium text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                    required
                  />
                </div>
              </div>

              {editEmployee.canViewSalary && (
                <div>
                  <label className="mb-1 block font-semibold text-[#2c2622]">Monthly Salary (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={editForm.salary}
                    onChange={(e) => setEditForm({ ...editForm, salary: e.target.value })}
                    className="w-full rounded-xl border border-[#e5ded4] bg-white px-3 py-2 font-semibold text-[#2c2622] focus:border-[#b85c38] focus:outline-hidden"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#eee8df]">
                <button
                  type="button"
                  onClick={() => setEditEmployee(null)}
                  className="rounded-xl border border-[#e5ded4] bg-white px-4 py-2 font-semibold text-[#665e55]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-1.5 rounded-xl bg-[#b85c38] px-5 py-2 font-semibold text-white shadow-xs hover:bg-[#a04e2e] disabled:opacity-50"
                >
                  {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* STAFF LOGIN CREDENTIALS MODAL */}
      {credentialsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-[#eee8df] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#eee8df] pb-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                <h2 className="text-base font-bold text-[#2c2622]">{credentialsModal.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => setCredentialsModal(null)}
                className="rounded-xl p-1 text-[#7d7468] hover:bg-[#eee8df]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
              Save or copy these credentials now — the temporary password is shown only once.
            </div>

            <div className="space-y-2.5 rounded-2xl border border-[#eee8df] bg-[#fbf9f5] p-4 text-xs">
              <div className="flex justify-between">
                <span className="text-[#7d7468]">Login URL</span>
                <strong className="font-mono text-[#2c2622]">/login</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#7d7468]">Email</span>
                <strong className="font-mono text-[#2c2622]">{credentialsModal.email}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#7d7468]">Password</span>
                <strong className="font-mono text-[#b85c38]">{credentialsModal.temporaryPassword}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#7d7468]">Role</span>
                <strong className="font-bold text-[#2c2622]">{credentialsModal.role}</strong>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  const text = `Login URL: ${window.location.origin}/login\nEmail: ${credentialsModal.email}\nPassword: ${credentialsModal.temporaryPassword}\nRole: ${credentialsModal.role}`;
                  void navigator.clipboard?.writeText(text);
                  setCopiedCreds(true);
                }}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#b85c38] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#a04e2e]"
              >
                <Copy className="h-3.5 w-3.5" />
                {copiedCreds ? 'Copied!' : 'Copy Credentials'}
              </button>
              <button
                type="button"
                onClick={() => setCredentialsModal(null)}
                className="rounded-xl border border-[#e5ded4] px-4 py-2.5 text-xs font-semibold text-[#665e55]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

