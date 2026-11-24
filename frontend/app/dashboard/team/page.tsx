'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Edit2,
  HelpCircle,
  KeyRound,
  Layers,
  LoaderCircle,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../../src/api/client';
import { StatusBadge } from '../../../src/components/ui/StatusBadge';

type Branch = {
  id: string;
  restaurantId: string;
  restaurantName: string;
  name: string;
  code: string;
  role: string;
};

type MemberRole =
  | 'BRANCH_MANAGER'
  | 'CASHIER'
  | 'WAITER'
  | 'KITCHEN_STAFF'
  | 'INVENTORY_MANAGER'
  | 'ACCOUNTANT';

type SystemPermission = {
  id: string;
  code: string;
  module: string;
  name: string;
  description: string | null;
};

type RoleItem = {
  id: string;
  restaurantId: string;
  name: string;
  code: string;
  description: string | null;
  isSystem: boolean;
  memberCount: number;
  permissions: Array<{ id: string; code: string; module: string; name: string }>;
  createdAt: string;
  updatedAt: string;
};

type Member = {
  id: string;
  name: string;
  email: string;
  role: MemberRole;
  customRoleId?: string | null;
  customRoleName?: string | null;
  customRoleCode?: string | null;
};

const roles: MemberRole[] = [
  'BRANCH_MANAGER',
  'CASHIER',
  'WAITER',
  'KITCHEN_STAFF',
  'INVENTORY_MANAGER',
  'ACCOUNTANT',
];

export default function TeamPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState('');
  const [activeTab, setActiveTab] = useState<'MEMBERS' | 'ROLES'>('MEMBERS');

  // Members state
  const [members, setMembers] = useState<Member[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<MemberRole>('WAITER');
  const [customRoleId, setCustomRoleId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Roles & Permissions state
  const [rolesList, setRolesList] = useState<RoleItem[]>([]);
  const [permissionsList, setPermissionsList] = useState<SystemPermission[]>([]);
  const [rolesLoading, setRolesLoading] = useState(false);

  // Role Create/Edit Modal state
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [roleName, setRoleName] = useState('');
  const [roleCode, setRoleCode] = useState('');
  const [roleDesc, setRoleDesc] = useState('');
  const [selectedPermCodes, setSelectedPermCodes] = useState<string[]>([]);
  const [roleSaving, setRoleSaving] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  useEffect(() => {
    if (authLoading || !user) return;
    let active = true;
    api
      .get<Branch[]>('/org/branches/accessible')
      .then(({ data }) => {
        if (!active) return;
        setBranches(data);
        const saved = window.localStorage.getItem('active_branch_id');
        const branch = data.find((item) => item.id === saved) ?? data[0];
        if (branch) setBranchId(branch.id);
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, user]);

  const branch = branches.find((item) => item.id === branchId);

  const loadMembers = useCallback(async () => {
    if (!branch) return;
    setError('');
    setLoading(true);
    try {
      const { data } = await api.get<{ members: Member[] }>(
        `/org/branches/${encodeURIComponent(branch.id)}/members`,
      );
      setMembers(data.members ?? []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [branch]);

  const loadRolesAndPermissions = useCallback(async () => {
    if (!branch) return;
    setRolesLoading(true);
    try {
      const [permsRes, rolesRes] = await Promise.all([
        api.get<SystemPermission[]>('/org/permissions'),
        api.get<RoleItem[]>('/org/roles', { params: { restaurantId: branch.restaurantId } }),
      ]);
      setPermissionsList(permsRes.data ?? []);
      setRolesList(rolesRes.data ?? []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setRolesLoading(false);
    }
  }, [branch]);

  useEffect(() => {
    void loadMembers();
    void loadRolesAndPermissions();
  }, [loadMembers, loadRolesAndPermissions]);

  async function addMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!branch) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await api.post(`/org/branches/${encodeURIComponent(branch.id)}/members`, {
        email: email.trim(),
        role,
        customRoleId: customRoleId || null,
      });
      setEmail('');
      setCustomRoleId('');
      setNotice('Branch role and permissions assigned.');
      await loadMembers();
      setTimeout(() => setNotice(''), 4000);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function changeRole(memberId: string, nextRole: MemberRole, nextCustomRoleId?: string | null) {
    if (!branch) return;
    setError('');
    setNotice('');
    try {
      await api.patch(
        `/org/branches/${encodeURIComponent(branch.id)}/members/${encodeURIComponent(memberId)}`,
        { role: nextRole, customRoleId: nextCustomRoleId !== undefined ? nextCustomRoleId : null },
      );
      setNotice('Branch role updated.');
      await loadMembers();
      setTimeout(() => setNotice(''), 4000);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function removeMember(member: Member) {
    if (!branch || !window.confirm(`Remove ${member.name} from ${branch.name}?`)) return;
    setError('');
    setNotice('');
    try {
      await api.delete(
        `/org/branches/${encodeURIComponent(branch.id)}/members/${encodeURIComponent(member.id)}`,
      );
      setNotice('Branch access removed.');
      await loadMembers();
      setTimeout(() => setNotice(''), 4000);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  function openCreateRoleModal() {
    setEditingRoleId(null);
    setRoleName('');
    setRoleCode('');
    setRoleDesc('');
    setSelectedPermCodes([]);
    setRoleModalOpen(true);
  }

  function openEditRoleModal(role: RoleItem) {
    setEditingRoleId(role.id);
    setRoleName(role.name);
    setRoleCode(role.code);
    setRoleDesc(role.description || '');
    setSelectedPermCodes(role.permissions.map((p) => p.code));
    setRoleModalOpen(true);
  }

  function togglePermissionCode(code: string) {
    setSelectedPermCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  }

  function toggleModulePermissions(modulePerms: SystemPermission[]) {
    const codes = modulePerms.map((p) => p.code);
    const allSelected = codes.every((c) => selectedPermCodes.includes(c));
    if (allSelected) {
      setSelectedPermCodes((prev) => prev.filter((c) => !codes.includes(c)));
    } else {
      setSelectedPermCodes((prev) => [...new Set([...prev, ...codes])]);
    }
  }

  async function handleSaveRole(e: FormEvent) {
    e.preventDefault();
    if (!branch || !roleName.trim()) return;
    setRoleSaving(true);
    setError('');
    try {
      if (editingRoleId) {
        await api.put(`/org/roles/${encodeURIComponent(editingRoleId)}`, {
          restaurantId: branch.restaurantId,
          name: roleName.trim(),
          description: roleDesc.trim() || null,
          permissions: selectedPermCodes,
        });
        setNotice(`Custom role "${roleName}" updated.`);
      } else {
        await api.post('/org/roles', {
          restaurantId: branch.restaurantId,
          name: roleName.trim(),
          code: roleCode.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_'),
          description: roleDesc.trim() || null,
          permissions: selectedPermCodes,
        });
        setNotice(`Custom role "${roleName}" created.`);
      }
      setRoleModalOpen(false);
      await loadRolesAndPermissions();
      setTimeout(() => setNotice(''), 4000);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setRoleSaving(false);
    }
  }

  async function handleDeleteRole(role: RoleItem) {
    if (!branch || !window.confirm(`Delete custom role "${role.name}"?`)) return;
    setError('');
    try {
      await api.delete(`/org/roles/${encodeURIComponent(role.id)}`, {
        params: { restaurantId: branch.restaurantId },
      });
      setNotice(`Role "${role.name}" deleted.`);
      await loadRolesAndPermissions();
      setTimeout(() => setNotice(''), 4000);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  const permissionsByModule = useMemo(() => {
    const map = new Map<string, SystemPermission[]>();
    for (const p of permissionsList) {
      const list = map.get(p.module) ?? [];
      list.push(p);
      map.set(p.module, list);
    }
    return map;
  }, [permissionsList]);

  if (authLoading || (loading && branches.length === 0)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#FAF7F2] text-sm text-[#78716C]">
        <LoaderCircle className="mr-2 animate-spin text-[#C26D3A]" size={18} /> Loading team access...
      </main>
    );
  }
  if (!user) return null;

  const isOwner = branch?.role === 'OWNER';
  const customRoles = rolesList.filter((r) => !r.isSystem);

  return (
    <main className="min-h-screen bg-[#FAF7F2] px-5 py-8 text-[#1F1A17] sm:px-8">
      <div className="mx-auto max-w-6xl">
        <Link
          href={isOwner ? '/dashboard' : '/dashboard/pos'}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#78716C] hover:text-[#C26D3A]"
        >
          <ArrowLeft size={15} /> {isOwner ? 'Dashboard' : 'POS'}
        </Link>

        {/* Page Header */}
        <header className="mb-6 mt-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex size-7 items-center justify-center rounded-lg bg-[#C26D3A]/10 text-[#C26D3A]">
                <Users size={16} />
              </span>
              <h1 className="text-2xl font-bold tracking-tight text-[#1F1A17]">Team & Access Control</h1>
            </div>
            <p className="mt-1 text-xs text-[#78716C]">
              Manage branch personnel, configure dynamic custom roles, and fine-tune granular module permissions.
            </p>
          </div>

          {branches.length > 1 && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[#78716C]">Branch:</span>
              <select
                value={branchId}
                onChange={(event) => {
                  setBranchId(event.target.value);
                  setRole('WAITER');
                  setMembers([]);
                  window.localStorage.setItem('active_branch_id', event.target.value);
                }}
                className="min-h-[44px] rounded-xl border border-[#E7E2DA] bg-white px-3.5 py-2 text-xs font-semibold text-[#1F1A17] shadow-xs outline-none focus:border-[#C26D3A]"
              >
                {branches.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.role.replaceAll('_', ' ')}
                  </option>
                ))}
              </select>
            </div>
          )}
        </header>

        {error && (
          <p role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 shadow-xs">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 shadow-xs">
            {notice}
          </p>
        )}

        {/* Navigation Tabs */}
        <div className="mb-6 flex items-center gap-2 border-b border-[#F2EDE4] pb-2">
          <button
            type="button"
            onClick={() => setActiveTab('MEMBERS')}
            className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-bold transition flex items-center gap-2 ${
              activeTab === 'MEMBERS'
                ? 'bg-[#1F1A17] text-white shadow-xs'
                : 'border border-[#E7E2DA] bg-white text-[#78716C] hover:bg-[#FAF7F2]'
            }`}
          >
            <Users size={15} /> Team Members ({members.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ROLES')}
            className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-bold transition flex items-center gap-2 ${
              activeTab === 'ROLES'
                ? 'bg-[#C26D3A] text-white shadow-xs'
                : 'border border-[#E7E2DA] bg-white text-[#78716C] hover:bg-[#FAF7F2]'
            }`}
          >
            <ShieldCheck size={15} /> Roles & Permissions Matrix ({rolesList.length})
          </button>
        </div>

        {!branch ? (
          <section className="rounded-2xl border border-dashed border-[#E7E2DA] bg-white px-6 py-14 text-center">
            <h2 className="text-base font-bold text-[#1F1A17]">No branch is available</h2>
            <p className="mt-1 text-xs text-[#78716C]">Create a branch before assigning team access.</p>
          </section>
        ) : activeTab === 'MEMBERS' ? (
          /* Members Tab */
          <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
            {/* Invite / Assign Form */}
            <form onSubmit={addMember} className="h-fit rounded-2xl border border-[#E7E2DA] bg-white p-5 shadow-xs">
              <div className="mb-4 flex items-center gap-2 border-b border-[#F2EDE4] pb-3">
                <Plus className="text-[#C26D3A]" size={18} />
                <h2 className="text-sm font-bold text-[#1F1A17]">Assign Branch Member</h2>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[#1F1A17] mb-1">
                    Team Member Email <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-medium text-[#1F1A17] outline-none transition focus:border-[#C26D3A] focus:bg-white"
                    placeholder="name@example.com"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1F1A17] mb-1">
                    Base Operational Role <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={role}
                    onChange={(event) => setRole(event.target.value as MemberRole)}
                    className="min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-semibold text-[#1F1A17] outline-none focus:border-[#C26D3A] focus:bg-white"
                  >
                    {roles
                      .filter((item) => isOwner || item !== 'BRANCH_MANAGER')
                      .map((item) => (
                        <option key={item} value={item}>
                          {item.replaceAll('_', ' ')}
                        </option>
                      ))}
                  </select>
                </div>

                {customRoles.length > 0 && (
                  <div>
                    <label className="block text-xs font-bold text-[#1F1A17] mb-1">
                      Custom Role Override (Optional)
                    </label>
                    <select
                      value={customRoleId}
                      onChange={(event) => setCustomRoleId(event.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-semibold text-[#1F1A17] outline-none focus:border-[#C26D3A] focus:bg-white"
                    >
                      <option value="">Standard Base Role Permissions</option>
                      {customRoles.map((cr) => (
                        <option key={cr.id} value={cr.id}>
                          {cr.name} ({cr.code})
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-[11px] text-[#78716C]">
                      If set, the member will inherit dynamic custom role permissions.
                    </p>
                  </div>
                )}

                <p className="text-[11px] leading-relaxed text-[#78716C]">
                  The user must already have a registered account in Emily Cafe. Their permissions apply strictly to <strong>{branch.name}</strong>.
                </p>

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#C26D3A] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#b05f2f] disabled:opacity-50"
                >
                  {saving ? (
                    <>
                      <LoaderCircle size={16} className="animate-spin" /> Saving...
                    </>
                  ) : (
                    'Assign Branch Member'
                  )}
                </button>
              </div>
            </form>

            {/* Members List */}
            <section className="rounded-2xl border border-[#E7E2DA] bg-white p-5 shadow-xs">
              <div className="mb-4 flex items-center justify-between border-b border-[#F2EDE4] pb-3">
                <div className="flex items-center gap-2">
                  <UserCheck className="text-[#C26D3A]" size={18} />
                  <h2 className="text-sm font-bold text-[#1F1A17]">Assigned Branch Personnel</h2>
                </div>
                <span className="text-xs text-[#78716C]">{members.length} member(s)</span>
              </div>

              {loading ? (
                <div className="flex min-h-32 items-center justify-center text-xs text-[#78716C]">
                  <LoaderCircle size={17} className="mr-2 animate-spin text-[#C26D3A]" /> Loading members...
                </div>
              ) : members.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#E7E2DA] bg-[#FAF7F2] p-8 text-center text-xs text-[#78716C]">
                  No team members are assigned to this branch yet. Use the form on the left to invite staff.
                </p>
              ) : (
                <div className="divide-y divide-[#F2EDE4]">
                  {members.map((member) => (
                    <div
                      key={member.id}
                      className="flex flex-col justify-between gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-bold text-sm text-[#1F1A17]">{member.name}</p>
                          <span className="rounded-md bg-stone-100 border border-stone-200 px-2 py-0.5 text-[10px] font-bold text-stone-700">
                            {member.role.replaceAll('_', ' ')}
                          </span>
                          {member.customRoleName && (
                            <span className="rounded-md bg-purple-50 border border-purple-200 px-2 py-0.5 text-[10px] font-bold text-purple-800">
                              Custom: {member.customRoleName}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#78716C] mt-0.5">{member.email}</p>
                      </div>

                      <div className="flex items-center gap-2">
                        {/* Custom Role Picker */}
                        {customRoles.length > 0 && (
                          <select
                            aria-label={`Custom role for ${member.name}`}
                            value={member.customRoleId ?? ''}
                            onChange={(event) =>
                              void changeRole(member.id, member.role, event.target.value || null)
                            }
                            className="min-h-[36px] rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-2.5 py-1 text-xs font-semibold text-[#1F1A17] outline-none"
                          >
                            <option value="">Base Permissions</option>
                            {customRoles.map((cr) => (
                              <option key={cr.id} value={cr.id}>
                                {cr.name}
                              </option>
                            ))}
                          </select>
                        )}

                        {/* Base Role Picker */}
                        <select
                          aria-label={`Role for ${member.name}`}
                          value={member.role}
                          onChange={(event) =>
                            void changeRole(member.id, event.target.value as MemberRole, member.customRoleId)
                          }
                          className="min-h-[36px] rounded-xl border border-[#E7E2DA] bg-white px-2.5 py-1 text-xs font-semibold text-[#1F1A17] outline-none"
                        >
                          {roles
                            .filter((item) => isOwner || item !== 'BRANCH_MANAGER')
                            .map((item) => (
                              <option key={item} value={item}>
                                {item.replaceAll('_', ' ')}
                              </option>
                            ))}
                        </select>

                        <button
                          type="button"
                          onClick={() => void removeMember(member)}
                          aria-label={`Remove ${member.name}`}
                          className="flex size-9 items-center justify-center rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : (
          /* Roles & Permissions Matrix Tab */
          <section className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-[#1F1A17] flex items-center gap-2">
                  <ShieldCheck size={18} className="text-[#C26D3A]" /> Roles & Granular Permissions Matrix
                </h2>
                <p className="mt-0.5 text-xs text-[#78716C]">
                  View system roles and create restaurant-scoped custom roles with tailored privileges.
                </p>
              </div>

              {isOwner && (
                <button
                  type="button"
                  onClick={openCreateRoleModal}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#C26D3A] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#b05f2f]"
                >
                  <Plus size={15} /> Create Custom Role
                </button>
              )}
            </div>

            {rolesLoading ? (
              <div className="flex min-h-60 items-center justify-center rounded-2xl border border-[#E7E2DA] bg-white text-xs text-[#78716C]">
                <LoaderCircle size={18} className="mr-2 animate-spin text-[#C26D3A]" /> Loading RBAC matrix...
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-[#E7E2DA] bg-white shadow-xs">
                <table className="w-full min-w-[800px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E7E2DA] bg-[#FAF7F2]/80">
                      <th className="p-3.5 font-bold text-[#1F1A17] sticky left-0 bg-[#FAF7F2] z-10 w-72">
                        Permission / Capability
                      </th>
                      {rolesList.map((r) => (
                        <th key={r.id} className="p-3.5 font-bold text-center text-[#1F1A17] min-w-[120px]">
                          <div className="flex flex-col items-center gap-1">
                            <span>{r.name}</span>
                            <div className="flex items-center gap-1">
                              <span
                                className={`rounded px-1.5 py-0.2 text-[9px] font-bold ${
                                  r.isSystem ? 'bg-stone-100 text-stone-600' : 'bg-purple-100 text-purple-800'
                                }`}
                              >
                                {r.isSystem ? 'System' : 'Custom'}
                              </span>
                              {!r.isSystem && isOwner && (
                                <div className="flex items-center gap-1 ml-1">
                                  <button
                                    type="button"
                                    onClick={() => openEditRoleModal(r)}
                                    title="Edit Custom Role"
                                    className="p-0.5 text-stone-500 hover:text-[#C26D3A]"
                                  >
                                    <Edit2 size={11} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteRole(r)}
                                    title="Delete Custom Role"
                                    className="p-0.5 text-stone-500 hover:text-rose-600"
                                  >
                                    <Trash2 size={11} />
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2EDE4]">
                    {[...permissionsByModule.entries()].map(([moduleName, perms]) => (
                      <tr key={moduleName} className="bg-transparent">
                        <td colSpan={rolesList.length + 1} className="p-0">
                          <div className="bg-[#FAF7F2]/60 px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#78716C] border-y border-[#F2EDE4]">
                            Module: {moduleName}
                          </div>
                          <table className="w-full text-xs">
                            <tbody className="divide-y divide-[#F2EDE4]">
                              {perms.map((p) => (
                                <tr key={p.code} className="hover:bg-[#FAF7F2]/40">
                                  <td className="p-3.5 sticky left-0 bg-white w-72">
                                    <p className="font-bold text-[#1F1A17]">{p.name}</p>
                                    <p className="text-[10px] text-[#A8A29E] font-mono">{p.code}</p>
                                    {p.description && (
                                      <p className="text-[11px] text-[#78716C] mt-0.5">{p.description}</p>
                                    )}
                                  </td>
                                  {rolesList.map((r) => {
                                    const hasPerm = r.permissions.some((perm) => perm.code === p.code);
                                    return (
                                      <td key={r.id} className="p-3.5 text-center min-w-[120px]">
                                        {hasPerm ? (
                                          <CheckCircle2 size={16} className="mx-auto text-emerald-600" />
                                        ) : (
                                          <span className="text-[#D6CEBE] text-xs font-bold">—</span>
                                        )}
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Create / Edit Custom Role Modal */}
        {roleModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
            <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-[#E7E2DA] bg-white shadow-xl animate-in fade-in zoom-in-95">
              <div className="flex items-center justify-between border-b border-[#F2EDE4] p-5 pb-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={20} className="text-[#C26D3A]" />
                  <h2 className="text-base font-bold text-[#1F1A17]">
                    {editingRoleId ? 'Edit Custom Role' : 'Create Custom Role'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setRoleModalOpen(false)}
                  className="rounded-lg p-1 text-[#78716C] hover:bg-[#FAF7F2]"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSaveRole} className="flex-1 overflow-y-auto p-5 space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-bold text-[#1F1A17] mb-1">
                      Role Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Floor Supervisor"
                      value={roleName}
                      onChange={(e) => setRoleName(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-medium text-[#1F1A17] outline-none focus:border-[#C26D3A] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#1F1A17] mb-1">
                      Role Code <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      disabled={Boolean(editingRoleId)}
                      placeholder="e.g. FLOOR_SUPERVISOR"
                      value={roleCode}
                      onChange={(e) => setRoleCode(e.target.value.toUpperCase())}
                      className="min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-mono font-bold text-[#1F1A17] uppercase outline-none focus:border-[#C26D3A] focus:bg-white disabled:opacity-60"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1F1A17] mb-1">Description (Optional)</label>
                  <input
                    type="text"
                    placeholder="Short description of role responsibilities..."
                    value={roleDesc}
                    onChange={(e) => setRoleDesc(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-medium text-[#1F1A17] outline-none focus:border-[#C26D3A] focus:bg-white"
                  />
                </div>

                {/* Permissions Selector Grouped by Module */}
                <div className="border-t border-[#F2EDE4] pt-4">
                  <div className="flex items-center justify-between mb-3">
                    <label className="text-xs font-bold text-[#1F1A17]">
                      Granular Module Permissions ({selectedPermCodes.length} selected)
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedPermCodes(permissionsList.map((p) => p.code))}
                        className="text-[11px] font-bold text-[#C26D3A] hover:underline"
                      >
                        Select All
                      </button>
                      <span className="text-stone-300">·</span>
                      <button
                        type="button"
                        onClick={() => setSelectedPermCodes([])}
                        className="text-[11px] font-bold text-[#78716C] hover:underline"
                      >
                        Clear All
                      </button>
                    </div>
                  </div>

                  <div className="space-y-4 max-h-72 overflow-y-auto rounded-xl border border-[#E7E2DA] p-3.5 bg-[#FAF7F2]/40">
                    {[...permissionsByModule.entries()].map(([modName, perms]) => {
                      const allModuleSelected = perms.every((p) => selectedPermCodes.includes(p.code));
                      return (
                        <div key={modName} className="rounded-xl border border-[#E7E2DA] bg-white p-3">
                          <div className="flex items-center justify-between border-b border-[#F2EDE4] pb-2 mb-2">
                            <span className="font-mono text-xs font-bold text-[#1F1A17]">{modName}</span>
                            <button
                              type="button"
                              onClick={() => toggleModulePermissions(perms)}
                              className="text-[10px] font-bold text-[#C26D3A] hover:underline"
                            >
                              {allModuleSelected ? 'Deselect Module' : 'Select All'}
                            </button>
                          </div>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {perms.map((p) => {
                              const checked = selectedPermCodes.includes(p.code);
                              return (
                                <label
                                  key={p.code}
                                  className={`flex items-start gap-2 rounded-lg border p-2 text-xs transition cursor-pointer ${
                                    checked
                                      ? 'border-[#C26D3A] bg-[#C26D3A]/5 text-[#1F1A17]'
                                      : 'border-[#E7E2DA] bg-white text-[#78716C]'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => togglePermissionCode(p.code)}
                                    className="mt-0.5 size-4 accent-[#C26D3A]"
                                  />
                                  <div className="min-w-0">
                                    <p className="font-bold text-[11px] leading-tight">{p.name}</p>
                                    <p className="text-[10px] text-[#A8A29E] font-mono">{p.code}</p>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#F2EDE4]">
                  <button
                    type="button"
                    onClick={() => setRoleModalOpen(false)}
                    className="min-h-[40px] rounded-xl border border-[#E7E2DA] px-4 py-2 text-xs font-semibold text-[#78716C] hover:bg-[#FAF7F2]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={roleSaving || selectedPermCodes.length === 0}
                    className="min-h-[40px] rounded-xl bg-[#C26D3A] px-5 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#b05f2f] disabled:opacity-50"
                  >
                    {roleSaving ? 'Saving...' : editingRoleId ? 'Update Role' : 'Create Custom Role'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
