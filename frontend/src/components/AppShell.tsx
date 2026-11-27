'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Coffee,
  LayoutDashboard,
  ShoppingBag,
  ChefHat,
  TableProperties,
  CalendarDays,
  Users,
  UtensilsCrossed,
  Box,
  Layers,
  FileText,
  UserCheck,
  Receipt,
  BarChart3,
  Globe,
  ShieldCheck,
  Settings,
  LogOut,
  Menu as MenuIcon,
  X,
  ChevronDown,
  Store,
  Sparkles,
} from 'lucide-react';
import { useAuth, User } from '../auth/AuthContext';
import { api, getErrorMessage } from '../api/client';
import { NotificationBell } from './NotificationBell';

export interface Branch {
  id: string;
  restaurantId?: string;
  name: string;
  code?: string;
  role?: string;
}

interface NavItem {
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  href: string;
  roles?: string[];
  soon?: boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Operations',
    items: [
      {
        label: 'Dashboard',
        icon: LayoutDashboard,
        href: '/dashboard',
        roles: ['OWNER', 'BRANCH_MANAGER', 'SUPER_ADMIN'],
      },
      {
        label: 'POS Terminal',
        icon: ShoppingBag,
        href: '/dashboard/pos',
        roles: ['OWNER', 'BRANCH_MANAGER', 'CASHIER', 'WAITER'],
      },
      {
        label: 'Captain Mode',
        icon: Sparkles,
        href: '/dashboard/captain',
        roles: ['OWNER', 'BRANCH_MANAGER', 'WAITER', 'CASHIER'],
      },
      {
        label: 'Cash Shifts',
        icon: Receipt,
        href: '/dashboard/shifts',
        roles: ['OWNER', 'BRANCH_MANAGER', 'CASHIER', 'ACCOUNTANT'],
      },
      {
        label: 'Kitchen (KDS)',
        icon: ChefHat,
        href: '/dashboard/kitchen',
        roles: ['OWNER', 'BRANCH_MANAGER', 'WAITER', 'KITCHEN_STAFF'],
      },
      {
        label: 'Floor & Tables',
        icon: TableProperties,
        href: '/dashboard/tables',
        roles: ['OWNER', 'BRANCH_MANAGER', 'CASHIER', 'WAITER'],
      },
      {
        label: 'Reservations',
        icon: CalendarDays,
        href: '/dashboard/reservations',
        roles: ['OWNER', 'BRANCH_MANAGER', 'CASHIER', 'WAITER'],
      },
      {
        label: 'Customers',
        icon: Users,
        href: '/dashboard/customers',
        roles: ['OWNER', 'BRANCH_MANAGER', 'CASHIER', 'WAITER'],
      },
    ],
  },
  {
    title: 'Menu & Stock',
    items: [
      {
        label: 'Menu Catalog',
        icon: UtensilsCrossed,
        href: '/menu',
        roles: ['OWNER', 'BRANCH_MANAGER'],
      },
      {
        label: 'Inventory',
        icon: Box,
        href: '/dashboard/inventory',
        roles: ['OWNER', 'BRANCH_MANAGER', 'INVENTORY_MANAGER'],
      },
      {
        label: 'Recipes & BOM',
        icon: Layers,
        href: '/dashboard/recipes',
        roles: ['OWNER', 'BRANCH_MANAGER', 'INVENTORY_MANAGER'],
      },
      {
        label: 'Purchase Orders',
        icon: FileText,
        href: '/dashboard/purchases',
        roles: ['OWNER', 'BRANCH_MANAGER', 'INVENTORY_MANAGER'],
      },
    ],
  },
  {
    title: 'Staff & Finance',
    items: [
      {
        label: 'Staff Directory',
        icon: Users,
        href: '/dashboard/staff',
        roles: ['OWNER', 'BRANCH_MANAGER'],
      },
      {
        label: 'Attendance',
        icon: UserCheck,
        href: '/dashboard/attendance',
        roles: ['OWNER', 'BRANCH_MANAGER'],
      },
      {
        label: 'Expenses',
        icon: Receipt,
        href: '/dashboard/expenses',
        roles: ['OWNER', 'BRANCH_MANAGER', 'ACCOUNTANT'],
      },
      {
        label: 'Reports & Analytics',
        icon: BarChart3,
        href: '/dashboard/reports',
        roles: ['OWNER', 'BRANCH_MANAGER', 'ACCOUNTANT'],
      },
    ],
  },
  {
    title: 'Configuration',
    items: [
      {
        label: 'Delivery Partners',
        icon: Globe,
        href: '/dashboard/integrations',
        roles: ['OWNER', 'BRANCH_MANAGER'],
      },
      {
        label: 'Audit Trail',
        icon: ShieldCheck,
        href: '/dashboard/audit-logs',
        roles: ['OWNER', 'BRANCH_MANAGER'],
      },
      {
        label: 'Settings',
        icon: Settings,
        href: '/dashboard/settings',
        roles: ['OWNER', 'BRANCH_MANAGER'],
      },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAuth();

  const [branches, setBranches] = useState<Branch[]>([]);
  const [activeBranchId, setActiveBranchId] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Load accessible branches
  useEffect(() => {
    let active = true;
    async function loadBranches() {
      try {
        const res = await api.get<any>('/org/branches/accessible').catch(() => api.get<any>('/org/branches'));
        const list: Branch[] = Array.isArray(res.data) ? res.data : res.data?.branches || [];
        if (!active) return;
        setBranches(list);

        const savedBranchId = typeof window !== 'undefined' ? localStorage.getItem('active_branch_id') : null;
        const matched = list.find((b) => b.id === savedBranchId) || list[0];
        if (matched) {
          setActiveBranchId(matched.id);
          if (typeof window !== 'undefined') {
            localStorage.setItem('active_branch_id', matched.id);
          }
        }
      } catch (err) {
        console.error('Failed to load branches for AppShell:', err);
      }
    }

    if (user) {
      loadBranches();
    }

    return () => {
      active = false;
    };
  }, [user]);

  const handleBranchChange = (newBranchId: string) => {
    setActiveBranchId(newBranchId);
    if (typeof window !== 'undefined') {
      localStorage.setItem('active_branch_id', newBranchId);
      window.dispatchEvent(new CustomEvent('active-branch-changed', { detail: { branchId: newBranchId } }));
    }
  };

  const activeBranch = useMemo(
    () => branches.find((b) => b.id === activeBranchId) || branches[0],
    [branches, activeBranchId],
  );

  const effectiveRole = activeBranch?.role || user?.role || 'OWNER';

  const userInitials = useMemo(() => {
    if (!user?.name) return 'U';
    const parts = user.name.trim().split(/\s+/);
    return parts.length > 1
      ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
      : parts[0].slice(0, 2).toUpperCase();
  }, [user?.name]);

  const handleLogout = async () => {
    try {
      await logout();
      router.push('/login');
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  // Close mobile drawer on route navigation
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1F1A17] flex">
      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-black/30 backdrop-blur-xs lg:hidden"
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[260px] flex-col border-r border-[#EEE8DF] bg-[#FFFFFF] transition-transform duration-300 ease-in-out lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#EEE8DF] px-5">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-xl bg-[#C26D3A] text-white shadow-xs">
              <Coffee size={19} />
            </div>
            <div>
              <span className="text-[17px] font-bold tracking-tight text-[#1F1A17] block leading-tight">
                Emily Cafe
              </span>
              <span className="text-[10px] font-semibold text-[#C26D3A] uppercase tracking-wider block">
                Restaurant OS
              </span>
            </div>
          </Link>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-[#78716C] hover:bg-[#FAF7F2] lg:hidden"
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation Links Scroll Container */}
        <nav className="flex-1 overflow-y-auto px-3.5 py-4 space-y-6">
          {NAV_GROUPS.map((group) => {
            // Filter items by role
            const visibleItems = group.items.filter((item) => {
              if (!item.roles || item.roles.length === 0) return true;
              return item.roles.includes(effectiveRole) || item.roles.includes(user?.role || '');
            });

            if (visibleItems.length === 0) return null;

            return (
              <div key={group.title}>
                <p className="px-3 mb-2 text-[10px] font-bold uppercase tracking-wider text-[#A8A29E]">
                  {group.title}
                </p>
                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const isActive =
                      pathname === item.href ||
                      (item.href !== '/dashboard' && pathname?.startsWith(item.href));

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`group flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition-all ${
                          isActive
                            ? 'bg-[#C26D3A]/10 text-[#C26D3A] shadow-xs'
                            : 'text-[#57534E] hover:bg-[#FAF7F2] hover:text-[#1F1A17]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <Icon
                            size={16}
                            className={`transition-colors ${
                              isActive ? 'text-[#C26D3A]' : 'text-[#78716C] group-hover:text-[#1F1A17]'
                            }`}
                          />
                          <span>{item.label}</span>
                        </div>
                        {item.soon && (
                          <span className="rounded-md bg-stone-100 px-1.5 py-0.5 text-[9px] font-medium text-stone-600">
                            Soon
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        {/* User Card at bottom of sidebar */}
        <div className="border-t border-[#EEE8DF] p-3.5 bg-[#FAF7F2]/50">
          <div className="flex items-center justify-between rounded-xl p-2 bg-white border border-[#EEE8DF] shadow-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#C26D3A] text-xs font-bold text-white">
                {userInitials}
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[#1F1A17]">{user?.name || 'Chef'}</p>
                <p className="truncate text-[10px] text-[#78716C] capitalize">
                  {effectiveRole.toLowerCase().replace(/_/g, ' ')}
                </p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              title="Sign Out"
              className="text-[#78716C] hover:text-rose-600 p-1.5 rounded-lg transition-colors"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Container */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between border-b border-[#EEE8DF] bg-white/90 backdrop-blur-md px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-xl border border-[#EEE8DF] p-2 text-[#78716C] hover:bg-[#FAF7F2] lg:hidden"
              aria-label="Open navigation menu"
            >
              <MenuIcon size={18} />
            </button>

            {/* Branch Selector Dropdown */}
            {branches.length > 0 && (
              <div className="flex items-center gap-2 rounded-xl bg-[#FAF7F2] border border-[#EEE8DF] px-3 py-1.5 shadow-xs">
                <Store size={14} className="text-[#C26D3A] shrink-0" />
                <select
                  aria-label="Select active branch"
                  value={activeBranchId}
                  onChange={(e) => handleBranchChange(e.target.value)}
                  className="bg-transparent text-xs font-bold text-[#1F1A17] outline-none cursor-pointer pr-1"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id} className="bg-white text-[#1F1A17]">
                      {b.name} {b.code ? `(${b.code})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            {/* Real-time In-App Notification Bell */}
            <NotificationBell branchId={activeBranchId} />

            {/* Quick Live Mode Indicator */}
            <div className="hidden sm:flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
              <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>Live POS & Kitchen</span>
            </div>
          </div>
        </header>

        {/* Page Content Viewport */}
        <div className="flex-1 min-w-0">
          {children}
        </div>
      </div>
    </div>
  );
}

