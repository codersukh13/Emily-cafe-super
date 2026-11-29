'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../src/auth/AuthContext';
import RestaurantDashboard from '../../src/components/RestaurantDashboard';

export default function DashboardPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  const effectiveRole = user?.branches?.[0]?.role || user?.branches?.[0]?.customRoleCode || user?.role;
  const isDashboardManager = effectiveRole === 'OWNER' || effectiveRole === 'BRANCH_MANAGER';

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace('/login');
    } else if (user.role === 'SUPER_ADMIN') {
      router.replace('/super-admin');
    } else if (effectiveRole === 'WAITER') {
      router.replace('/dashboard/captain');
    } else if (effectiveRole === 'KITCHEN_STAFF') {
      router.replace('/dashboard/kitchen');
    } else if (effectiveRole === 'CASHIER') {
      router.replace('/dashboard/pos');
    } else if (!isDashboardManager) {
      router.replace(user.landingPath || '/dashboard/pos');
    }
  }, [user, loading, effectiveRole, isDashboardManager, router]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#faf7f2] text-sm text-[#817a74]">
        Loading dashboard...
      </div>
    );
  }

  if (!user || !isDashboardManager) return null;

  return <RestaurantDashboard />;
}