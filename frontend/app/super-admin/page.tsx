'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Calendar,
  CheckCircle2,
  CreditCard,
  Edit,
  ExternalLink,
  Layers,
  LoaderCircle,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Store,
  TrendingUp,
  Users,
  X,
  Copy,
  Check,
  Database,
  Download,
  KeyRound,
  HardDrive,
} from 'lucide-react';
import { useAuth } from '../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../src/api/client';

type DashboardData = {
  restaurants: {
    total: number;
    active: number;
    suspended: number;
    inactive: number;
  };
  branches: {
    total: number;
    active: number;
  };
  users: {
    total: number;
  };
  today: {
    ordersCount: number;
    revenue: number;
  };
  month: {
    ordersCount: number;
    revenue: number;
  };
  subscriptionRevenue: number;
  expiringSubscriptions: Array<{
    id: string;
    restaurantId: string;
    restaurantName: string;
    planName: string;
    expiresAt: string;
    daysRemaining: number;
    status: string;
  }>;
  expiredSubscriptions: Array<{
    id: string;
    restaurantId: string;
    restaurantName: string;
    planName: string;
    expiresAt: string;
    status: string;
  }>;
  recentSignups: Array<{
    id: string;
    name: string;
    status: string;
    createdAt: string;
    ownerName: string;
    ownerEmail: string;
  }>;
  planDistribution: Array<{
    planName: string;
    activeCount: number;
  }>;
};

type RestaurantItem = {
  id: string;
  name: string;
  status: 'pending_approval' | 'active' | 'suspended' | 'inactive';
  address: string | null;
  phone: string | null;
  email: string | null;
  createdAt: string;
  owner: {
    id: string;
    name: string;
    email: string;
  };
  branchCount: number;
  currentSubscription: {
    id: string;
    status: string;
    expiresAt: string;
    graceDays: number;
    plan: {
      id: string;
      name: string;
      branchLimit: number;
      userLimit: number;
    };
  } | null;
};

type PlanItem = {
  id: string;
  name: string;
  price: number;
  billingCycle: string;
  branchLimit: number;
  userLimit: number;
  features: string[];
  isActive: boolean;
  activeSubscribersCount: number;
  createdAt: string;
  updatedAt: string;
};

type RestaurantDetails = {
  restaurant: {
    id: string;
    name: string;
    status: string;
    address: string | null;
    phone: string | null;
    email: string | null;
    gstNumber: string | null;
    createdAt: string;
  };
  owner: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
  };
  branches: Array<{
    id: string;
    code: string;
    name: string;
    status: string;
    address: string | null;
  }>;
  subscriptions: Array<{
    id: string;
    planName: string;
    starts_at: string;
    expires_at: string;
    grace_days: number;
    status: string;
    payment_status: string;
  }>;
  payments: Array<{
    id: string;
    planName: string;
    amount: number;
    currency: string;
    provider_ref: string | null;
    status: string;
    paid_at: string;
  }>;
  orderSummary: {
    totalOrders: number;
    totalRevenue: number;
  };
};

export default function SuperAdminPage() {
  const { user, loading: authLoading, login, verifyOtp, resendOtp, logout } = useAuth();
  const router = useRouter();

  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminLoginBusy, setAdminLoginBusy] = useState(false);
  const [adminLoginError, setAdminLoginError] = useState('');
  const [adminOtpStep, setAdminOtpStep] = useState(false);
  const [adminOtpToken, setAdminOtpToken] = useState('');
  const [adminOtpCode, setAdminOtpCode] = useState('');
  const [adminMaskedEmail, setAdminMaskedEmail] = useState('');
  const [adminOtpNotice, setAdminOtpNotice] = useState('');

  const [activeTab, setActiveTab] = useState<'restaurants' | 'plans' | 'alerts' | 'backups' | 'integrations' | 'security'>('restaurants');
  const [integrationHealth, setIntegrationHealth] = useState<Array<{
    branchId: string;
    branchName: string;
    branchCode: string;
    restaurantName: string;
    zomatoStatus: 'Healthy' | 'Attention' | 'Not Connected';
    swiggyStatus: 'Healthy' | 'Attention' | 'Not Connected';
    lastSyncedAt: string | null;
    failedCount: number;
  }>>([]);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [restaurants, setRestaurants] = useState<RestaurantItem[]>([]);
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Backups state
  type BackupItem = {
    id: string;
    filename: string;
    fileSizeBytes: number;
    status: string;
    errorMessage: string | null;
    triggeredByName: string;
    createdAt: string;
    fileExists: boolean;
  };

  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [runningBackup, setRunningBackup] = useState(false);
  const [runningExpiryCheck, setRunningExpiryCheck] = useState(false);

  // 2FA Security state
  const [totpEnabled, setTotpEnabled] = useState(false);
  const [totpSetupData, setTotpSetupData] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [totpVerifyCode, setTotpVerifyCode] = useState('');
  const [disableModalOpen, setDisableModalOpen] = useState(false);
  const [disablePasswordOrCode, setDisablePasswordOrCode] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Modals
  const [createRestModal, setCreateRestModal] = useState(false);
  const [assignSubModal, setAssignSubModal] = useState<RestaurantItem | null>(null);
  const [viewDetailsModal, setViewDetailsModal] = useState<RestaurantDetails | null>(null);
  const [viewDetailsLoading, setViewDetailsLoading] = useState(false);
  const [planModal, setPlanModal] = useState<PlanItem | null | 'NEW'>(null);

  // Form states
  const [restForm, setRestForm] = useState({
    name: '',
    ownerName: '',
    ownerEmail: '',
    ownerPassword: '',
    ownerPhone: '',
    planId: 'plan-basic-default',
    address: '',
  });

  const [subForm, setSubForm] = useState({
    planId: '',
    durationMonths: 1,
    amount: '',
    providerRef: 'SUPER_ADMIN_MANUAL',
    paymentStatus: 'PAID' as 'PAID' | 'PENDING' | 'FAILED',
    graceDays: 3,
  });

  const [planForm, setPlanForm] = useState({
    name: '',
    price: 999,
    billingCycle: 'MONTHLY' as 'MONTHLY' | 'YEARLY',
    branchLimit: 1,
    userLimit: 5,
    features: 'pos, kot, billing, tables',
    isActive: true,
  });

  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleAdminLogin(e: FormEvent) {
    e.preventDefault();
    setAdminLoginError('');
    setAdminOtpNotice('');
    setAdminLoginBusy(true);
    try {
      const res = await login(adminEmail, adminPassword);
      if ('require2fa' in res && res.require2fa) {
        setAdminLoginError('2FA is active on this Super Admin account. Please sign in via the main Login screen to complete the 6-digit authentication challenge.');
        return;
      }
      if ('otpRequired' in res && res.otpRequired) {
        setAdminOtpToken(res.otpToken);
        setAdminMaskedEmail(res.maskedEmail);
        setAdminOtpCode('');
        setAdminOtpStep(true);
        return;
      }
      if ('user' in res && res.user.role !== 'SUPER_ADMIN') {
        setAdminLoginError(`Logged in as ${res.user.email}, but this account has role "${res.user.role}". SUPER_ADMIN role is required.`);
      }
    } catch (err) {
      setAdminLoginError(getErrorMessage(err));
    } finally {
      setAdminLoginBusy(false);
    }
  }

  async function handleAdminVerifyOtp(e: FormEvent) {
    e.preventDefault();
    setAdminLoginError('');
    setAdminOtpNotice('');
    setAdminLoginBusy(true);
    try {
      const loggedUser = await verifyOtp(adminOtpToken, adminOtpCode);
      if (loggedUser.role !== 'SUPER_ADMIN') {
        setAdminLoginError(`Logged in as ${loggedUser.email}, but this account has role "${loggedUser.role}". SUPER_ADMIN role is required.`);
      }
      setAdminOtpStep(false);
    } catch (err) {
      setAdminLoginError(getErrorMessage(err));
    } finally {
      setAdminLoginBusy(false);
    }
  }

  async function handleAdminResendOtp() {
    if (adminLoginBusy) return;
    setAdminLoginError('');
    setAdminOtpNotice('');
    setAdminLoginBusy(true);
    try {
      const res = await resendOtp(adminOtpToken);
      setAdminOtpToken(res.otpToken);
      setAdminMaskedEmail(res.maskedEmail);
      setAdminOtpNotice('A fresh 6-digit verification code has been sent to your email.');
    } catch (err) {
      setAdminLoginError(getErrorMessage(err));
    } finally {
      setAdminLoginBusy(false);
    }
  }

  const loadBackups = useCallback(async () => {
    setLoadingBackups(true);
    try {
      const res = await api.get<{ backups: BackupItem[] }>('/super-admin/backups');
      setBackups(res.data.backups || []);
    } catch (err) {
      console.error('Failed to load backups:', err);
    } finally {
      setLoadingBackups(false);
    }
  }, []);

  const load2faStatus = useCallback(async () => {
    try {
      const res = await api.get<{ enabled: boolean }>('/auth/2fa/status');
      setTotpEnabled(res.data.enabled);
    } catch (err) {
      console.error('Failed to load 2FA status:', err);
    }
  }, []);

  const handleRunBackup = async () => {
    setRunningBackup(true);
    setActionError('');
    setActionSuccess('');
    try {
      const res = await api.post<{ filename: string; fileSizeBytes: number }>('/super-admin/backups/run');
      setActionSuccess(`Database backup created: ${res.data.filename} (${(res.data.fileSizeBytes / 1024).toFixed(1)} KB)`);
      await loadBackups();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setRunningBackup(false);
    }
  };

  const handleRunExpiryCheck = async () => {
    setRunningExpiryCheck(true);
    setActionError('');
    setActionSuccess('');
    try {
      const res = await api.post<{ checkedCount: number; suspendedCount: number }>('/super-admin/jobs/run-expiry-check');
      setActionSuccess(`Scan complete: ${res.data.checkedCount} subscriptions inspected, ${res.data.suspendedCount} accounts updated.`);
      await loadData();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setRunningExpiryCheck(false);
    }
  };

  const handleStartTotpSetup = async () => {
    setActionError('');
    try {
      const res = await api.post<{ secret: string; otpauthUrl: string }>('/auth/2fa/setup');
      setTotpSetupData(res.data);
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  };

  const handleVerifyEnableTotp = async (e: FormEvent) => {
    e.preventDefault();
    setActionError('');
    try {
      await api.post('/auth/2fa/verify-enable', { code: totpVerifyCode });
      setActionSuccess('Two-factor authentication has been enabled on your Super Admin account!');
      setTotpSetupData(null);
      setTotpVerifyCode('');
      setTotpEnabled(true);
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  };

  const handleDisableTotp = async (e: FormEvent) => {
    e.preventDefault();
    setActionError('');
    try {
      await api.post('/auth/2fa/disable', { passwordOrCode: disablePasswordOrCode });
      setActionSuccess('Two-factor authentication has been disabled.');
      setDisableModalOpen(false);
      setDisablePasswordOrCode('');
      setTotpEnabled(false);
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [dashRes, restRes, plansRes] = await Promise.all([
        api.get<DashboardData>('/super-admin/dashboard'),
        api.get<RestaurantItem[]>('/super-admin/restaurants'),
        api.get<PlanItem[]>('/super-admin/plans'),
      ]);
      setDashboard(dashRes.data);
      setRestaurants(restRes.data);
      setPlans(plansRes.data);
      await Promise.all([
        loadBackups(),
        load2faStatus(),
        api.get<{ branches: typeof integrationHealth }>('/super-admin/integrations/health')
          .then((r) => setIntegrationHealth(r.data.branches || []))
          .catch(() => undefined),
      ]);
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user && user.role === 'SUPER_ADMIN') {
      loadData();
    }
  }, [user, loadData]);

  async function handleToggleStatus(restaurantId: string, currentStatus: string) {
    const nextStatus = currentStatus === 'active' ? 'suspended' : 'active';
    try {
      await api.patch(`/super-admin/restaurants/${restaurantId}/status`, { status: nextStatus });
      setActionSuccess(`Restaurant status updated to ${nextStatus}.`);
      loadData();
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  }

  async function handleActivateRestaurant(restaurantId: string, restaurantName: string) {
    try {
      await api.post(`/super-admin/restaurants/${restaurantId}/activate`);
      setActionSuccess(`${restaurantName} approved and activated. Owner has been notified via email.`);
      loadData();
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  }

  async function handleViewDetails(restaurantId: string) {
    setViewDetailsLoading(true);
    setActionError('');
    try {
      const res = await api.get<RestaurantDetails>(`/super-admin/restaurants/${restaurantId}`);
      setViewDetailsModal(res.data);
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setViewDetailsLoading(false);
    }
  }

  async function handleCreateRestaurant(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setActionError('');
    try {
      await api.post('/super-admin/restaurants', {
        name: restForm.name,
        ownerName: restForm.ownerName,
        ownerEmail: restForm.ownerEmail,
        ownerPassword: restForm.ownerPassword,
        ownerPhone: restForm.ownerPhone || undefined,
        planId: restForm.planId,
        address: restForm.address || undefined,
      });
      setActionSuccess(`Restaurant "${restForm.name}" created successfully!`);
      setCreateRestModal(false);
      setRestForm({
        name: '',
        ownerName: '',
        ownerEmail: '',
        ownerPassword: '',
        ownerPhone: '',
        planId: plans[0]?.id || 'plan-basic-default',
        address: '',
      });
      loadData();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAssignSubscription(e: FormEvent) {
    e.preventDefault();
    if (!assignSubModal) return;
    setSubmitting(true);
    setActionError('');
    try {
      const payload: any = {
        planId: subForm.planId,
        durationMonths: Number(subForm.durationMonths),
        providerRef: subForm.providerRef || undefined,
        paymentStatus: subForm.paymentStatus,
        graceDays: Number(subForm.graceDays),
      };
      if (subForm.amount) {
        payload.amount = Number(subForm.amount);
      }
      await api.post(`/super-admin/restaurants/${assignSubModal.id}/subscription`, payload);
      setActionSuccess(`Subscription for "${assignSubModal.name}" updated successfully!`);
      setAssignSubModal(null);
      loadData();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSavePlan(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setActionError('');
    try {
      const featuresArray = planForm.features
        .split(',')
        .map((f) => f.trim())
        .filter(Boolean);

      if (planModal === 'NEW') {
        await api.post('/super-admin/plans', {
          name: planForm.name,
          price: Number(planForm.price),
          billingCycle: planForm.billingCycle,
          branchLimit: Number(planForm.branchLimit),
          userLimit: Number(planForm.userLimit),
          features: featuresArray,
          isActive: planForm.isActive,
        });
        setActionSuccess(`Plan "${planForm.name}" created successfully!`);
      } else if (planModal && typeof planModal === 'object') {
        await api.patch(`/super-admin/plans/${planModal.id}`, {
          name: planForm.name,
          price: Number(planForm.price),
          billingCycle: planForm.billingCycle,
          branchLimit: Number(planForm.branchLimit),
          userLimit: Number(planForm.userLimit),
          features: featuresArray,
          isActive: planForm.isActive,
        });
        setActionSuccess(`Plan "${planForm.name}" updated successfully!`);
      }
      setPlanModal(null);
      loadData();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  const filteredRestaurants = restaurants.filter((r) => {
    const matchesSearch =
      r.name.toLowerCase().includes(search.toLowerCase()) ||
      r.owner.name.toLowerCase().includes(search.toLowerCase()) ||
      r.owner.email.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'ALL' || r.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#070d1e] text-slate-300">
        <LoaderCircle className="h-8 w-8 animate-spin text-cyan-400" />
      </div>
    );
  }

  if (!user || user.role !== 'SUPER_ADMIN') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#070d1e] p-4 text-white">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0c142b] p-8 shadow-2xl">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-tr from-cyan-500 to-blue-600 shadow-lg shadow-cyan-500/20">
              <ShieldCheck className="h-6 w-6 text-slate-950" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white">Super Admin Portal</h1>
              <p className="text-xs text-slate-400">Emily Cafe SaaS Control Plane</p>
            </div>
          </div>

          {user && user.role !== 'SUPER_ADMIN' ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
                You are currently signed in as <strong>{user.name}</strong> ({user.email}) with role{' '}
                <span className="font-semibold text-white">{user.role}</span>. Super Admin privileges are required to access this dashboard.
              </div>
              <div className="flex flex-col gap-2 pt-2">
                <button
                  onClick={() => logout()}
                  className="w-full rounded-xl bg-cyan-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-cyan-400 transition"
                >
                  Sign Out & Login as Super Admin
                </button>
                <button
                  onClick={() => router.push('/dashboard')}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-700 transition"
                >
                  Return to Restaurant Dashboard
                </button>
              </div>
            </div>
          ) : adminOtpStep ? (
            <form onSubmit={handleAdminVerifyOtp} className="space-y-4">
              <p className="text-xs text-slate-400">
                Enter the 6-digit verification code sent to <strong className="text-white">{adminMaskedEmail}</strong>.
              </p>

              <div>
                <label className="block text-xs font-medium text-slate-300">6-Digit Email OTP</label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={adminOtpCode}
                  onChange={(e) => setAdminOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  className="mt-1.5 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2.5 text-center text-base font-bold tracking-[0.35em] text-white outline-none focus:border-cyan-500"
                  required
                />
              </div>

              {adminOtpNotice && (
                <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 p-3 text-xs text-cyan-200">
                  {adminOtpNotice}
                </div>
              )}

              {adminLoginError && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                  {adminLoginError}
                </div>
              )}

              <button
                type="submit"
                disabled={adminLoginBusy || adminOtpCode.length !== 6}
                className="w-full rounded-xl bg-cyan-500 py-3 text-xs font-bold text-slate-950 transition-opacity hover:opacity-90 disabled:opacity-50 shadow-lg shadow-cyan-500/20"
              >
                {adminLoginBusy ? 'Verifying...' : 'Verify & Sign In'}
              </button>

              <div className="flex items-center justify-between pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setAdminOtpStep(false);
                    setAdminLoginError('');
                    setAdminOtpNotice('');
                  }}
                  className="text-slate-400 hover:text-white"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleAdminResendOtp}
                  disabled={adminLoginBusy}
                  className="text-cyan-400 hover:underline disabled:opacity-50"
                >
                  Resend OTP
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleAdminLogin} className="space-y-4">
              <p className="text-xs text-slate-400">
                Enter your Super Admin credentials to manage restaurants, subscriptions, and SaaS metrics.
              </p>

              <div>
                <label className="block text-xs font-medium text-slate-300">Admin Email</label>
                <input
                  type="email"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="Enter Super Admin email"
                  className="mt-1.5 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2.5 text-xs text-white outline-none focus:border-cyan-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Admin Password</label>
                <input
                  type="password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Enter password"
                  className="mt-1.5 w-full rounded-xl border border-slate-800 bg-[#070d1e] px-3.5 py-2.5 text-xs text-white outline-none focus:border-cyan-500"
                  required
                />
              </div>

              {adminLoginError && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                  {adminLoginError}
                </div>
              )}

              <button
                type="submit"
                disabled={adminLoginBusy}
                className="w-full rounded-xl bg-cyan-500 py-3 text-xs font-bold text-slate-950 transition-opacity hover:opacity-90 disabled:opacity-50 shadow-lg shadow-cyan-500/20"
              >
                {adminLoginBusy ? 'Signing in...' : 'Sign In as Super Admin'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#070d1e] text-slate-100 antialiased selection:bg-cyan-500 selection:text-black">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#0c142b]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-cyan-500 to-blue-600 shadow-lg shadow-cyan-500/20">
              <ShieldCheck className="h-5 w-5 sm:h-6 sm:w-6 text-slate-950" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate font-bold tracking-tight text-white text-sm sm:text-base">Emily Cafe</span>
                <span className="shrink-0 rounded-full bg-cyan-500/10 px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold tracking-wide text-cyan-400 border border-cyan-500/20">
                  SUPER ADMIN
                </span>
              </div>
              <p className="hidden sm:block text-xs text-slate-400">Multi-Tenant Platform Control Plane</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3 sm:gap-4">
            <div className="text-right hidden sm:block">
              <p className="text-xs font-medium text-slate-200">{user?.name}</p>
              <p className="text-[11px] text-slate-400">{user?.email}</p>
            </div>
            <button
              onClick={() => logout()}
              className="flex items-center gap-1.5 sm:gap-2 rounded-lg border border-slate-700/80 bg-slate-800/60 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-red-500/10 hover:border-red-500/30 hover:text-red-400"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
        {/* Feedback alerts */}
        {actionError && (
          <div className="flex items-center justify-between rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-300">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
              <span>{actionError}</span>
            </div>
            <button onClick={() => setActionError('')} className="text-red-400 hover:text-red-200">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {actionSuccess && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-sm text-emerald-300">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{actionSuccess}</span>
            </div>
            <button onClick={() => setActionSuccess('')} className="text-emerald-400 hover:text-emerald-200">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Expiring / Expired Subscriptions Alert Banner */}
        {dashboard && (dashboard.expiringSubscriptions.length > 0 || dashboard.expiredSubscriptions.length > 0) && (
          <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-amber-900/5 to-slate-900/50 p-4 shadow-lg">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="rounded-lg bg-amber-500/20 p-2 text-amber-400">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-amber-200">Subscription Alerts Requiring Attention</h3>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {dashboard.expiringSubscriptions.length} subscription(s) expiring within 7 days, and{' '}
                    {dashboard.expiredSubscriptions.length} expired.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setActiveTab('alerts')}
                className="rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 shadow"
              >
                View & Renew Subscriptions
              </button>
            </div>
          </div>
        )}

        {/* Dashboard KPIs Grid */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-3.5 sm:p-4 shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-medium truncate">Restaurants</span>
              <Store className="h-4 w-4 shrink-0 text-cyan-400" />
            </div>
            <div className="text-xl sm:text-2xl font-bold text-white">{dashboard?.restaurants.total ?? 0}</div>
            <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span>{dashboard?.restaurants.active ?? 0} Active</span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-3.5 sm:p-4 shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-medium truncate">Total Branches</span>
              <Building2 className="h-4 w-4 shrink-0 text-blue-400" />
            </div>
            <div className="text-xl sm:text-2xl font-bold text-white">{dashboard?.branches.total ?? 0}</div>
            <div className="mt-1 text-[11px] text-slate-400">{dashboard?.branches.active ?? 0} operational</div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-3.5 sm:p-4 shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-medium truncate">Platform Users</span>
              <Users className="h-4 w-4 shrink-0 text-indigo-400" />
            </div>
            <div className="text-xl sm:text-2xl font-bold text-white">{dashboard?.users.total ?? 0}</div>
            <div className="mt-1 text-[11px] text-slate-400">Across all restaurants</div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-3.5 sm:p-4 shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-medium truncate">Subscription Rev</span>
              <CreditCard className="h-4 w-4 shrink-0 text-emerald-400" />
            </div>
            <div className="text-xl sm:text-2xl font-bold text-emerald-400 truncate">
              ₹{(dashboard?.subscriptionRevenue ?? 0).toLocaleString('en-IN')}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">SaaS License Revenue</div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-3.5 sm:p-4 shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-medium truncate">Today Orders Rev</span>
              <TrendingUp className="h-4 w-4 shrink-0 text-cyan-400" />
            </div>
            <div className="text-xl sm:text-2xl font-bold text-white truncate">
              ₹{(dashboard?.today.revenue ?? 0).toLocaleString('en-IN')}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">{dashboard?.today.ordersCount ?? 0} paid orders today</div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-3.5 sm:p-4 shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-medium truncate">30-Day Platform Rev</span>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-purple-400" />
            </div>
            <div className="text-xl sm:text-2xl font-bold text-white truncate">
              ₹{(dashboard?.month.revenue ?? 0).toLocaleString('en-IN')}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">{dashboard?.month.ordersCount ?? 0} paid orders</div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-col gap-3 border-b border-slate-800 pb-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              onClick={() => setActiveTab('restaurants')}
              className={`whitespace-nowrap shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === 'restaurants'
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-white'
              }`}
            >
              Restaurants & Tenants
            </button>
            <button
              onClick={() => setActiveTab('plans')}
              className={`whitespace-nowrap shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === 'plans'
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-white'
              }`}
            >
              Subscription Plans
            </button>
            <button
              onClick={() => setActiveTab('alerts')}
              className={`whitespace-nowrap shrink-0 flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === 'alerts'
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-white'
              }`}
            >
              <span>Expiring / Expired</span>
              {dashboard && dashboard.expiringSubscriptions.length > 0 && (
                <span className="rounded-full bg-amber-400 px-1.5 py-0.2 text-[10px] font-bold text-slate-950">
                  {dashboard.expiringSubscriptions.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab('backups')}
              className={`whitespace-nowrap shrink-0 flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === 'backups'
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-white'
              }`}
            >
              <Database className="h-3.5 w-3.5" />
              <span>Backups & Automation</span>
            </button>
            <button
              onClick={() => setActiveTab('integrations')}
              className={`whitespace-nowrap shrink-0 flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === 'integrations'
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-white'
              }`}
            >
              <span>Integrations Health</span>
            </button>
            <button
              onClick={() => setActiveTab('security')}
              className={`whitespace-nowrap shrink-0 flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === 'security'
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-white'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>2FA & Security</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
            <button
              onClick={loadData}
              disabled={loading}
              className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 transition"
              title="Refresh Data"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            {activeTab === 'backups' && (
              <button
                onClick={handleRunBackup}
                disabled={runningBackup}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 shadow-md shadow-emerald-500/20 hover:bg-emerald-400 disabled:opacity-50 transition"
              >
                {runningBackup ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <HardDrive className="h-4 w-4" />}
                {runningBackup ? 'Generating Backup...' : 'Create Backup Now'}
              </button>
            )}
            {activeTab === 'restaurants' && (
              <button
                onClick={() => setCreateRestModal(true)}
                className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 shadow-md shadow-cyan-500/20 hover:bg-cyan-400 transition"
              >
                <Plus className="h-4 w-4" />
                <span>Add Restaurant</span>
              </button>
            )}
            {activeTab === 'plans' && (
              <button
                onClick={() => {
                  setPlanForm({
                    name: '',
                    price: 999,
                    billingCycle: 'MONTHLY',
                    branchLimit: 1,
                    userLimit: 5,
                    features: 'pos, kot, billing, tables',
                    isActive: true,
                  });
                  setPlanModal('NEW');
                }}
                className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 shadow-md shadow-cyan-500/20 hover:bg-cyan-400 transition"
              >
                <Plus className="h-4 w-4" />
                <span>New Plan</span>
              </button>
            )}
          </div>
        </div>

        {/* TAB 1: RESTAURANTS */}
        {activeTab === 'restaurants' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search restaurants, owners, or emails..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full rounded-xl border border-slate-800 bg-[#0e1731] py-2 pl-10 pr-4 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="text-xs text-slate-400 mr-1">Status:</span>
                {(['ALL', 'pending_approval', 'active', 'suspended', 'inactive'] as const).map((st) => (
                  <button
                    key={st}
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize transition ${
                      statusFilter === st
                        ? 'bg-slate-700 text-white'
                        : 'bg-slate-900 text-slate-400 hover:bg-slate-800'
                    }`}
                  >
                    {st === 'pending_approval' ? 'Pending' : st}
                  </button>
                ))}
              </div>
            </div>

            {/* Mobile Card List */}
            <div className="space-y-3 md:hidden">
              {loading && filteredRestaurants.length === 0 ? (
                <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-6 text-center text-xs text-slate-400">
                  Loading platform restaurants...
                </div>
              ) : filteredRestaurants.length === 0 ? (
                <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-6 text-center text-xs text-slate-400">
                  No restaurants match the current filter.
                </div>
              ) : (
                filteredRestaurants.map((r) => {
                  const sub = r.currentSubscription;
                  const isExpired = sub ? new Date(sub.expiresAt) < new Date() : false;
                  return (
                    <div key={r.id} className="rounded-2xl border border-slate-800 bg-[#0e1731] p-4 space-y-3 shadow-lg">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-white truncate">{r.name}</div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {r.owner.name} • {r.owner.email}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                            r.status === 'active'
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : r.status === 'pending_approval'
                                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                          }`}
                        >
                          {r.status === 'pending_approval' ? 'Pending Approval' : r.status}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-800/80 bg-slate-900/50 p-2.5 text-[11px]">
                        <div>
                          <span className="text-slate-400">Branches: </span>
                          <span className="font-semibold text-white">
                            {r.branchCount} / {sub?.plan.branchLimit ?? '∞'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400">Plan: </span>
                          {sub ? (
                            <span className={isExpired ? 'font-semibold text-rose-400' : 'font-semibold text-cyan-300'}>
                              {sub.plan.name}
                            </span>
                          ) : (
                            <span className="text-slate-500">None</span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {r.status === 'pending_approval' && (
                          <button
                            onClick={() => handleActivateRestaurant(r.id, r.name)}
                            className="flex-1 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 transition"
                          >
                            Approve &amp; Activate
                          </button>
                        )}
                        <button
                          onClick={() => handleViewDetails(r.id)}
                          className="rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition"
                        >
                          Details
                        </button>
                        <button
                          onClick={() => {
                            setAssignSubModal(r);
                            setSubForm({
                              planId: r.currentSubscription?.plan.id || plans[0]?.id || '',
                              durationMonths: 1,
                              amount: '',
                              providerRef: 'SUPER_ADMIN_MANUAL',
                              paymentStatus: 'PAID',
                              graceDays: 3,
                            });
                          }}
                          className="rounded-lg bg-cyan-500/10 border border-cyan-500/30 px-3 py-1.5 text-xs font-medium text-cyan-400 hover:bg-cyan-500 hover:text-slate-950 transition"
                        >
                          Plan
                        </button>
                        {r.status !== 'pending_approval' && (
                          <button
                            onClick={() => handleToggleStatus(r.id, r.status)}
                            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                              r.status === 'active'
                                ? 'text-amber-400 bg-amber-500/10'
                                : 'text-emerald-400 bg-emerald-500/10'
                            }`}
                          >
                            {r.status === 'active' ? 'Suspend' : 'Activate'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-hidden rounded-2xl border border-slate-800 bg-[#0e1731] shadow-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="border-b border-slate-800 bg-slate-900/60 text-[11px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Restaurant</th>
                      <th className="px-4 py-3 font-semibold">Owner</th>
                      <th className="px-4 py-3 font-semibold">Branches</th>
                      <th className="px-4 py-3 font-semibold">Plan & Limits</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {filteredRestaurants.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-slate-500">
                          No restaurants found matching your query.
                        </td>
                      </tr>
                    ) : (
                      filteredRestaurants.map((r) => {
                        const sub = r.currentSubscription;
                        const plan = sub?.plan;
                        const isExpired = sub && new Date(sub.expiresAt) < new Date();

                        return (
                          <tr key={r.id} className="hover:bg-slate-800/30 transition-colors">
                            <td className="px-4 py-3.5">
                              <div className="font-semibold text-white">{r.name}</div>
                              <div className="text-[11px] text-slate-400">{r.address || 'No address set'}</div>
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="font-medium text-slate-200">{r.owner.name}</div>
                              <div className="text-[11px] text-slate-400">{r.owner.email}</div>
                            </td>
                            <td className="px-4 py-3.5">
                              <span className="font-semibold text-white">{r.branchCount}</span>
                              <span className="text-slate-400">
                                {' '}
                                / {plan?.branchLimit === -1 ? '∞' : (plan?.branchLimit ?? 1)}
                              </span>
                            </td>
                            <td className="px-4 py-3.5">
                              {sub ? (
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-semibold text-cyan-400">{plan?.name}</span>
                                    {isExpired ? (
                                      <span className="rounded bg-red-500/10 px-1.5 py-0.5 text-[10px] font-bold text-red-400 border border-red-500/20">
                                        EXPIRED
                                      </span>
                                    ) : (
                                      <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400 border border-emerald-500/20">
                                        ACTIVE
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10px] text-slate-400 mt-0.5">
                                    Exp: {new Date(sub.expiresAt).toLocaleDateString()}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-slate-500">No active plan</span>
                              )}
                            </td>
                            <td className="px-4 py-3.5">
                              <span
                                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                  r.status === 'active'
                                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                    : r.status === 'pending_approval'
                                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                      : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                                }`}
                              >
                                {r.status === 'pending_approval' ? 'Pending Approval' : r.status}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                {r.status === 'pending_approval' && (
                                  <button
                                    onClick={() => handleActivateRestaurant(r.id, r.name)}
                                    className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 transition"
                                  >
                                    Approve &amp; Activate
                                  </button>
                                )}
                                <button
                                  onClick={() => handleViewDetails(r.id)}
                                  className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 transition"
                                  title="View Branches & Subscriptions"
                                >
                                  Details
                                </button>
                                <button
                                  onClick={() => {
                                    setAssignSubModal(r);
                                    setSubForm({
                                      planId: r.currentSubscription?.plan.id || plans[0]?.id || '',
                                      durationMonths: 1,
                                      amount: '',
                                      providerRef: 'SUPER_ADMIN_MANUAL',
                                      paymentStatus: 'PAID',
                                      graceDays: 3,
                                    });
                                  }}
                                  className="rounded-lg bg-cyan-500/10 border border-cyan-500/30 px-2.5 py-1 text-[11px] font-medium text-cyan-400 hover:bg-cyan-500 hover:text-slate-950 transition"
                                >
                                  Plan
                                </button>
                                {r.status !== 'pending_approval' && (
                                  <button
                                    onClick={() => handleToggleStatus(r.id, r.status)}
                                    className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                                      r.status === 'active'
                                        ? 'text-amber-400 hover:bg-amber-500/10'
                                        : 'text-emerald-400 hover:bg-emerald-500/10'
                                    }`}
                                  >
                                    {r.status === 'active' ? 'Suspend' : 'Activate'}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: SUBSCRIPTION PLANS */}
        {activeTab === 'plans' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {plans.map((p) => {
                const isUnlimitedBranches = p.branchLimit === -1;
                const isUnlimitedUsers = p.userLimit === -1;

                return (
                  <div
                    key={p.id}
                    className="relative flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#0e1731] p-6 shadow-xl transition-all hover:border-cyan-500/40"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-lg font-bold text-white">{p.name}</span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            p.isActive
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {p.isActive ? 'Active' : 'Archived'}
                        </span>
                      </div>

                      <div className="mt-4 flex items-baseline gap-1">
                        <span className="text-3xl font-extrabold text-white">₹{p.price.toLocaleString('en-IN')}</span>
                        <span className="text-xs text-slate-400">/{p.billingCycle.toLowerCase()}</span>
                      </div>

                      <div className="mt-6 space-y-3 border-t border-slate-800/80 pt-4 text-xs text-slate-300">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Branch Limit:</span>
                          <span className="font-semibold text-white">
                            {isUnlimitedBranches ? 'Unlimited' : `${p.branchLimit} Branch${p.branchLimit > 1 ? 'es' : ''}`}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Staff Limit:</span>
                          <span className="font-semibold text-white">
                            {isUnlimitedUsers ? 'Unlimited' : `${p.userLimit} Users`}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Active Subscribers:</span>
                          <span className="font-bold text-cyan-400">{p.activeSubscribersCount}</span>
                        </div>

                        <div className="pt-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                            Included Features
                          </span>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {Array.isArray(p.features) &&
                              p.features.map((feat, idx) => (
                                <span
                                  key={idx}
                                  className="rounded-md bg-slate-800/80 px-2 py-0.5 text-[10px] text-cyan-300 border border-slate-700/60"
                                >
                                  {feat}
                                </span>
                              ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-6 border-t border-slate-800/80 pt-4">
                      <button
                        onClick={() => {
                          setPlanForm({
                            name: p.name,
                            price: p.price,
                            billingCycle: p.billingCycle as any,
                            branchLimit: p.branchLimit,
                            userLimit: p.userLimit,
                            features: Array.isArray(p.features) ? p.features.join(', ') : '',
                            isActive: p.isActive,
                          });
                          setPlanModal(p);
                        }}
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/60 py-2 text-xs font-semibold text-slate-200 transition hover:bg-cyan-500 hover:text-slate-950 hover:border-cyan-500"
                      >
                        <Edit className="h-3.5 w-3.5" />
                        <span>Edit Plan Parameters</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: EXPIRING & EXPIRED ALERTS */}
        {activeTab === 'alerts' && (
          <div className="space-y-6">
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider text-amber-400">
                Subscriptions Expiring in Next 7 Days ({dashboard?.expiringSubscriptions.length ?? 0})
              </h3>
              <div className="mt-3 overflow-hidden rounded-2xl border border-slate-800 bg-[#0e1731]">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[540px] text-left text-xs text-slate-300">
                  <thead className="border-b border-slate-800 bg-slate-900/60 text-[11px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Restaurant</th>
                      <th className="px-4 py-3">Current Plan</th>
                      <th className="px-4 py-3">Expires At</th>
                      <th className="px-4 py-3">Days Remaining</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {!dashboard || dashboard.expiringSubscriptions.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-500">
                          No subscriptions expiring in the next 7 days.
                        </td>
                      </tr>
                    ) : (
                      dashboard.expiringSubscriptions.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-800/30">
                          <td className="px-4 py-3 font-semibold text-white">{item.restaurantName}</td>
                          <td className="px-4 py-3 text-cyan-400 font-medium">{item.planName}</td>
                          <td className="px-4 py-3">{new Date(item.expiresAt).toLocaleDateString()}</td>
                          <td className="px-4 py-3">
                            <span className="rounded bg-amber-500/20 px-2 py-0.5 text-xs font-bold text-amber-400 border border-amber-500/30">
                              {item.daysRemaining} days left
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              onClick={() => {
                                const r = restaurants.find((x) => x.id === item.restaurantId);
                                if (r) {
                                  setAssignSubModal(r);
                                  setSubForm({
                                    planId: r.currentSubscription?.plan.id || plans[0]?.id || '',
                                    durationMonths: 1,
                                    amount: '',
                                    providerRef: 'RENEWAL_SUPER_ADMIN',
                                    paymentStatus: 'PAID',
                                    graceDays: 3,
                                  });
                                }
                              }}
                              className="rounded-lg bg-cyan-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition"
                            >
                              Renew Plan
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider text-red-400">
                Expired Subscriptions ({dashboard?.expiredSubscriptions.length ?? 0})
              </h3>
              <div className="mt-3 overflow-hidden rounded-2xl border border-slate-800 bg-[#0e1731]">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[540px] text-left text-xs text-slate-300">
                  <thead className="border-b border-slate-800 bg-slate-900/60 text-[11px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Restaurant</th>
                      <th className="px-4 py-3">Plan</th>
                      <th className="px-4 py-3">Expired Date</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {!dashboard || dashboard.expiredSubscriptions.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-500">
                          No expired subscriptions.
                        </td>
                      </tr>
                    ) : (
                      dashboard.expiredSubscriptions.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-800/30">
                          <td className="px-4 py-3 font-semibold text-white">{item.restaurantName}</td>
                          <td className="px-4 py-3 text-slate-300">{item.planName}</td>
                          <td className="px-4 py-3 text-red-400">{new Date(item.expiresAt).toLocaleDateString()}</td>
                          <td className="px-4 py-3">
                            <span className="rounded bg-red-500/20 px-2 py-0.5 text-xs font-bold text-red-400 border border-red-500/30">
                              EXPIRED
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              onClick={() => {
                                const r = restaurants.find((x) => x.id === item.restaurantId);
                                if (r) {
                                  setAssignSubModal(r);
                                  setSubForm({
                                    planId: r.currentSubscription?.plan.id || plans[0]?.id || '',
                                    durationMonths: 1,
                                    amount: '',
                                    providerRef: 'REACTIVATION_SUPER_ADMIN',
                                    paymentStatus: 'PAID',
                                    graceDays: 3,
                                  });
                                }
                              }}
                              className="rounded-lg bg-emerald-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition"
                            >
                              Reactivate Plan
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: AUTOMATED & MANUAL BACKUPS */}
        {activeTab === 'backups' && (
          <div className="space-y-6">
            {/* Automation Summary Banner */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-4">
                <div className="flex items-center justify-between text-slate-400 mb-2">
                  <span className="text-xs font-medium">Recorded Backups</span>
                  <Database className="h-4 w-4 text-emerald-400" />
                </div>
                <div className="text-2xl font-bold text-white">{backups.length}</div>
                <div className="mt-1 text-[11px] text-slate-400">Retained for 14 days</div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-4">
                <div className="flex items-center justify-between text-slate-400 mb-2">
                  <span className="text-xs font-medium">Backup Schedule</span>
                  <Calendar className="h-4 w-4 text-cyan-400" />
                </div>
                <div className="text-lg font-bold text-white">Daily 02:00 AM</div>
                <div className="mt-1 text-[11px] text-slate-400">Automated mysqldump cron</div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-4">
                <div className="flex items-center justify-between text-slate-400 mb-2">
                  <span className="text-xs font-medium">Expiry Scan Schedule</span>
                  <RefreshCw className="h-4 w-4 text-amber-400" />
                </div>
                <div className="text-lg font-bold text-white">Daily 00:00 Midnight</div>
                <div className="mt-1 text-[11px] text-slate-400">30, 7, 1-day reminders + grace</div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-4 flex flex-col justify-between">
                <div className="text-xs font-medium text-slate-400">Manual Job Trigger</div>
                <button
                  type="button"
                  onClick={handleRunExpiryCheck}
                  disabled={runningExpiryCheck}
                  className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-400 hover:bg-amber-500/20 disabled:opacity-50 transition"
                >
                  {runningExpiryCheck ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  {runningExpiryCheck ? 'Scanning...' : 'Run Expiry Scan Now'}
                </button>
              </div>
            </div>

            {/* Backups Table */}
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 mb-3">
                <h3 className="text-sm font-bold uppercase tracking-wider text-slate-300">
                  Database Backups Log ({backups.length})
                </h3>
                <span className="text-xs text-slate-400">Storage directory: <code>backend/backups/</code></span>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0e1731]">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-xs text-slate-300">
                  <thead className="border-b border-slate-800 bg-slate-900/60 text-[11px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Filename</th>
                      <th className="px-4 py-3">File Size</th>
                      <th className="px-4 py-3">Created At</th>
                      <th className="px-4 py-3">Triggered By</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {loadingBackups ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">
                          <LoaderCircle className="mx-auto h-5 w-5 animate-spin text-cyan-400" />
                          <p className="mt-2 text-xs">Loading backup logs...</p>
                        </td>
                      </tr>
                    ) : backups.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">
                          No database backups created yet. Click "Create Backup Now" above to generate your first snapshot.
                        </td>
                      </tr>
                    ) : (
                      backups.map((b) => (
                        <tr key={b.id} className="hover:bg-slate-800/30">
                          <td className="px-4 py-3 font-mono text-[11px] text-cyan-300 flex items-center gap-2">
                            <Database className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            <span className="truncate max-w-xs">{b.filename}</span>
                          </td>
                          <td className="px-4 py-3 font-mono">
                            {(b.fileSizeBytes / 1024).toFixed(1)} KB
                          </td>
                          <td className="px-4 py-3 text-slate-400">
                            {new Date(b.createdAt).toLocaleString()}
                          </td>
                          <td className="px-4 py-3 text-slate-300">
                            {b.triggeredByName}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded px-2 py-0.5 text-xs font-bold ${
                                b.status === 'COMPLETED'
                                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                  : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                              }`}
                            >
                              {b.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {b.fileExists ? (
                              <a
                                href={`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000'}/api/super-admin/backups/${encodeURIComponent(b.filename)}/download`}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 hover:text-white transition"
                                download
                              >
                                <Download className="h-3 w-3 text-cyan-400" /> Download
                              </a>
                            ) : (
                              <span className="text-[10px] text-slate-500 italic">File purged</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4.5: INTEGRATIONS HEALTH MONITOR */}
        {activeTab === 'integrations' && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-4 sm:p-6 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-800">
                <div>
                  <h3 className="text-base font-bold text-white">Integrations Health Monitor</h3>
                  <p className="text-xs text-slate-400">
                    Cross-tenant Zomato &amp; Swiggy connection health, last sync time, and failed webhook/sync counts
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 font-medium text-emerald-300">
                    Healthy: {integrationHealth.filter((b) => b.zomatoStatus === 'Healthy' || b.swiggyStatus === 'Healthy').length}
                  </span>
                  <span className="rounded-full bg-amber-500/15 px-2.5 py-1 font-medium text-amber-300">
                    Attention: {integrationHealth.filter((b) => b.zomatoStatus === 'Attention' || b.swiggyStatus === 'Attention').length}
                  </span>
                </div>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[540px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                      <th className="py-2.5 pr-4 font-semibold">Tenant / Branch</th>
                      <th className="py-2.5 px-4 font-semibold">Zomato</th>
                      <th className="py-2.5 px-4 font-semibold">Swiggy</th>
                      <th className="py-2.5 px-4 font-semibold">Last Sync</th>
                      <th className="py-2.5 pl-4 text-right font-semibold">Failed Count</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {integrationHealth.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400">
                          No branch integration records found.
                        </td>
                      </tr>
                    ) : (
                      integrationHealth.map((row) => {
                        const renderBadge = (status: 'Healthy' | 'Attention' | 'Not Connected') => {
                          if (status === 'Healthy') {
                            return (
                              <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                                Healthy
                              </span>
                            );
                          }
                          if (status === 'Attention') {
                            return (
                              <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                                Attention
                              </span>
                            );
                          }
                          return (
                            <span className="inline-flex items-center rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-400">
                              Not Connected
                            </span>
                          );
                        };

                        return (
                          <tr key={row.branchId} className="hover:bg-slate-900/40">
                            <td className="py-3 pr-4">
                              <div className="font-semibold text-white">{row.restaurantName}</div>
                              <div className="text-[11px] text-slate-400">
                                {row.branchName} ({row.branchCode})
                              </div>
                            </td>
                            <td className="py-3 px-4">{renderBadge(row.zomatoStatus)}</td>
                            <td className="py-3 px-4">{renderBadge(row.swiggyStatus)}</td>
                            <td className="py-3 px-4 text-slate-300">
                              {row.lastSyncedAt ? new Date(row.lastSyncedAt).toLocaleString() : 'Never'}
                            </td>
                            <td className="py-3 pl-4 text-right">
                              <span
                                className={`font-semibold ${
                                  row.failedCount > 0 ? 'text-rose-400' : 'text-slate-400'
                                }`}
                              >
                                {row.failedCount}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: 2FA & SECURITY HARDENING */}
        {activeTab === 'security' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* 2FA Card */}
              <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-6 shadow-sm">
                <div className="flex items-center justify-between pb-4 border-b border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <KeyRound className="h-5 w-5 text-cyan-400" />
                    <div>
                      <h3 className="text-base font-bold text-white">Two-Factor Authentication (TOTP)</h3>
                      <p className="text-xs text-slate-400">Protects Super Admin sign-in using authenticator apps</p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold border ${
                      totpEnabled
                        ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                        : 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                    }`}
                  >
                    {totpEnabled ? '2FA ACTIVE' : '2FA DISABLED'}
                  </span>
                </div>

                <div className="mt-5 space-y-4">
                  {totpEnabled ? (
                    <div>
                      <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 text-xs text-emerald-300">
                        <p className="font-semibold text-emerald-200">2FA Protection is Active</p>
                        <p className="mt-1 text-slate-400">
                          Your account requires a 6-digit TOTP code generated by Google Authenticator, 1Password, or Authy on every sign-in attempt.
                        </p>
                      </div>
                      <div className="mt-4 flex justify-end">
                        <button
                          type="button"
                          onClick={() => setDisableModalOpen(true)}
                          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-bold text-rose-400 hover:bg-rose-500/20 transition"
                        >
                          Disable 2FA
                        </button>
                      </div>
                    </div>
                  ) : totpSetupData ? (
                    <form onSubmit={handleVerifyEnableTotp} className="space-y-4">
                      <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-4 text-xs text-slate-300 space-y-3">
                        <p className="font-semibold text-white">Step 1: Add to Authenticator App</p>
                        <p className="text-slate-400">
                          Open Google Authenticator or Authy, choose <strong>Enter a setup key</strong>, and enter this Secret:
                        </p>
                        <div className="flex items-center gap-2 rounded-lg bg-slate-900 border border-slate-800 p-2.5">
                          <code className="flex-1 font-mono text-sm font-bold text-cyan-300 tracking-wider">
                            {totpSetupData.secret}
                          </code>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(totpSetupData.secret);
                              setCopiedSecret(true);
                              setTimeout(() => setCopiedSecret(false), 2000);
                            }}
                            className="flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:text-white"
                          >
                            {copiedSecret ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                            {copiedSecret ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1">
                          Step 2: Enter 6-digit verification code
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          placeholder="123456"
                          value={totpVerifyCode}
                          onChange={(e) => setTotpVerifyCode(e.target.value.replace(/\D/g, ''))}
                          className="w-full text-center tracking-[0.3em] font-mono text-lg font-bold rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-white focus:border-cyan-500 focus:outline-hidden"
                          required
                        />
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setTotpSetupData(null)}
                          className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={totpVerifyCode.length < 6}
                          className="rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 transition"
                        >
                          Confirm & Enable 2FA
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div>
                      <p className="text-xs text-slate-400">
                        Enhance your Super Admin dashboard security by enabling two-factor authentication. An authenticator app (Google Authenticator, Authy, Microsoft Authenticator) will be required at login.
                      </p>
                      <div className="mt-4">
                        <button
                          type="button"
                          onClick={handleStartTotpSetup}
                          className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 transition"
                        >
                          <KeyRound className="h-4 w-4" />
                          Set Up Two-Factor Authentication
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Security Hardening Architecture Card */}
              <div className="rounded-2xl border border-slate-800 bg-[#0e1731] p-6 shadow-sm">
                <div className="flex items-center gap-2.5 pb-4 border-b border-slate-800">
                  <ShieldCheck className="h-5 w-5 text-emerald-400" />
                  <div>
                    <h3 className="text-base font-bold text-white">Active Platform Security Policies</h3>
                    <p className="text-xs text-slate-400">SRS Section 29 Compliance & Hardening</p>
                  </div>
                </div>

                <div className="mt-5 space-y-3.5 text-xs">
                  <div className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-white">CSRF Origin Check</span>
                      <p className="text-slate-400 text-[11px] mt-0.5">
                        State-changing requests (`POST`, `PUT`, `DELETE`) with cookie credentials verify trusted Origin/Referer headers.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-white">Idle-Session Auto-Logout</span>
                      <p className="text-slate-400 text-[11px] mt-0.5">
                        Client monitors user activity across mouse/touch/keyboard; automatically terminates session after 30 minutes of inactivity.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-white">Brute-Force Rate Limiting</span>
                      <p className="text-slate-400 text-[11px] mt-0.5">
                        Strict windowed limits on `/api/auth/login` (30/15m) and `/signup` (20/hr) prevent credential stuffing.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-white">Encrypted TOTP Secret Storage</span>
                      <p className="text-slate-400 text-[11px] mt-0.5">
                        2FA secrets encrypted at rest via AES-256-GCM using isolated derivation keys.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* MODAL 1: CREATE RESTAURANT */}
      {createRestModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-800 bg-[#0c142b] p-4 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white">Create Restaurant Tenant</h2>
              <button onClick={() => setCreateRestModal(false)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateRestaurant} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300">Restaurant Name</label>
                <input
                  type="text"
                  required
                  value={restForm.name}
                  onChange={(e) => setRestForm({ ...restForm, name: e.target.value })}
                  placeholder="e.g. Royal Spice Bistro"
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#070d1e] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300">Owner Full Name</label>
                  <input
                    type="text"
                    required
                    value={restForm.ownerName}
                    onChange={(e) => setRestForm({ ...restForm, ownerName: e.target.value })}
                    placeholder="e.g. Rahul Sharma"
                    className="mt-1 w-full rounded-lg border border-slate-800 bg-[#070d1e] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Owner Email</label>
                  <input
                    type="email"
                    required
                    value={restForm.ownerEmail}
                    onChange={(e) => setRestForm({ ...restForm, ownerEmail: e.target.value })}
                    placeholder="rahul@example.com"
                    className="mt-1 w-full rounded-lg border border-slate-800 bg-[#070d1e] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300">Owner Password</label>
                  <input
                    type="password"
                    required
                    value={restForm.ownerPassword}
                    onChange={(e) => setRestForm({ ...restForm, ownerPassword: e.target.value })}
                    placeholder="Min 6 characters"
                    className="mt-1 w-full rounded-lg border border-slate-800 bg-[#070d1e] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Phone (Optional)</label>
                  <input
                    type="text"
                    value={restForm.ownerPhone}
                    onChange={(e) => setRestForm({ ...restForm, ownerPhone: e.target.value })}
                    placeholder="+91 9876543210"
                    className="mt-1 w-full rounded-lg border border-slate-800 bg-[#070d1e] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Initial Subscription Plan</label>
                <select
                  value={restForm.planId}
                  onChange={(e) => setRestForm({ ...restForm, planId: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#070d1e] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — ₹{p.price}/{p.billingCycle.toLowerCase()} ({p.branchLimit === -1 ? 'Unlimited' : p.branchLimit} branches)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Address (Optional)</label>
                <textarea
                  rows={2}
                  value={restForm.address}
                  onChange={(e) => setRestForm({ ...restForm, address: e.target.value })}
                  placeholder="Street, City, State"
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#070d1e] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500 resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setCreateRestModal(false)}
                  className="rounded-lg border border-slate-800 px-4 py-2 text-xs text-slate-400 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                >
                  {submitting && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}
                  <span>Create Restaurant</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: ASSIGN / RENEW SUBSCRIPTION */}
      {assignSubModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-800 bg-[#0c142b] p-4 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-bold text-white">Assign / Renew Plan</h2>
                <p className="text-xs text-slate-400">{assignSubModal.name}</p>
              </div>
              <button onClick={() => setAssignSubModal(null)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAssignSubscription} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300">Select Plan</label>
                <select
                  value={subForm.planId}
                  onChange={(e) => setSubForm({ ...subForm, planId: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#070d1e] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — ₹{p.price}/{p.billingCycle.toLowerCase()} ({p.branchLimit === -1 ? 'Unlimited' : p.branchLimit} branches)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300">Duration (Months)</label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    required
                    value={subForm.durationMonths}
                    onChange={(e) => setSubForm({ ...subForm, durationMonths: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-800 bg-[#070d1e] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Grace Period (Days)</label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    required
                    value={subForm.graceDays}
                    onChange={(e) => setSubForm({ ...subForm, graceDays: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-800 bg-[#070d1e] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Custom Amount (₹) [Optional]</label>
                <input
                  type="number"
                  placeholder="Auto-calculated if left blank"
                  value={subForm.amount}
                  onChange={(e) => setSubForm({ ...subForm, amount: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#070d1e] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Payment Reference / Note</label>
                <input
                  type="text"
                  value={subForm.providerRef}
                  onChange={(e) => setSubForm({ ...subForm, providerRef: e.target.value })}
                  placeholder="e.g. UPI / Cheque / Cash transaction reference"
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#070d1e] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setAssignSubModal(null)}
                  className="rounded-lg border border-slate-800 px-4 py-2 text-xs text-slate-400 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                >
                  {submitting && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}
                  <span>Confirm Plan Assignment</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: VIEW RESTAURANT DETAILS */}
      {viewDetailsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-800 bg-[#0c142b] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-lg font-bold text-white">{viewDetailsModal.restaurant.name}</h2>
                <p className="text-xs text-slate-400">
                  Tenant ID: {viewDetailsModal.restaurant.id} • Status: {viewDetailsModal.restaurant.status}
                </p>
              </div>
              <button onClick={() => setViewDetailsModal(null)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-6">
              {/* Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
                  <span className="text-slate-400">Owner Name</span>
                  <div className="font-semibold text-white mt-1">{viewDetailsModal.owner.name}</div>
                  <div className="text-[11px] text-slate-400">{viewDetailsModal.owner.email}</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
                  <span className="text-slate-400">Branches Count</span>
                  <div className="font-semibold text-white mt-1">{viewDetailsModal.branches.length} Branch(es)</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
                  <span className="text-slate-400">Paid Orders</span>
                  <div className="font-semibold text-white mt-1">{viewDetailsModal.orderSummary.totalOrders}</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
                  <span className="text-slate-400">Total Order Revenue</span>
                  <div className="font-semibold text-emerald-400 mt-1">
                    ₹{viewDetailsModal.orderSummary.totalRevenue.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              {/* Branches */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">Branches</h3>
                <div className="space-y-2">
                  {viewDetailsModal.branches.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/30 p-3 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-white">{b.name}</div>
                        <div className="text-[11px] text-slate-400">
                          Code: {b.code} • {b.address || 'No address specified'}
                        </div>
                      </div>
                      <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400 border border-emerald-500/20">
                        {b.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Subscriptions History */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Subscription History
                </h3>
                <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/30 text-xs">
                  <table className="w-full text-left">
                    <thead className="border-b border-slate-800 bg-slate-900/80 text-[10px] uppercase text-slate-400">
                      <tr>
                        <th className="px-3 py-2">Plan</th>
                        <th className="px-3 py-2">Starts</th>
                        <th className="px-3 py-2">Expires</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Payment</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/40">
                      {viewDetailsModal.subscriptions.map((s) => (
                        <tr key={s.id}>
                          <td className="px-3 py-2 font-medium text-white">{s.planName}</td>
                          <td className="px-3 py-2 text-slate-400">{new Date(s.starts_at).toLocaleDateString()}</td>
                          <td className="px-3 py-2 text-slate-400">{new Date(s.expires_at).toLocaleDateString()}</td>
                          <td className="px-3 py-2">
                            <span className="rounded bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-bold text-cyan-400">
                              {s.status}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-300">{s.payment_status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Payment Records */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Subscription Payments
                </h3>
                <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/30 text-xs">
                  <table className="w-full text-left">
                    <thead className="border-b border-slate-800 bg-slate-900/80 text-[10px] uppercase text-slate-400">
                      <tr>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Plan</th>
                        <th className="px-3 py-2">Amount</th>
                        <th className="px-3 py-2">Reference</th>
                        <th className="px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/40">
                      {viewDetailsModal.payments.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-4 text-center text-slate-500">
                            No subscription payments recorded yet.
                          </td>
                        </tr>
                      ) : (
                        viewDetailsModal.payments.map((p) => (
                          <tr key={p.id}>
                            <td className="px-3 py-2 text-slate-400">{new Date(p.paid_at).toLocaleDateString()}</td>
                            <td className="px-3 py-2 font-medium text-white">{p.planName}</td>
                            <td className="px-3 py-2 font-semibold text-emerald-400">
                              ₹{Number(p.amount).toLocaleString('en-IN')}
                            </td>
                            <td className="px-3 py-2 text-slate-400">{p.provider_ref || 'N/A'}</td>
                            <td className="px-3 py-2">
                              <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400">
                                {p.status}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: CREATE / EDIT PLAN */}
      {planModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-800 bg-[#0c142b] p-4 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white">
                {planModal === 'NEW' ? 'Create Subscription Plan' : `Edit Plan: ${planForm.name}`}
              </h2>
              <button onClick={() => setPlanModal(null)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSavePlan} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300">Plan Name</label>
                <input
                  type="text"
                  required
                  value={planForm.name}
                  onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                  placeholder="e.g. Starter, Premium, Enterprise"
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#070d1e] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300">Price (₹)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={planForm.price}
                    onChange={(e) => setPlanForm({ ...planForm, price: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-800 bg-[#070d1e] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">Billing Cycle</label>
                  <select
                    value={planForm.billingCycle}
                    onChange={(e) => setPlanForm({ ...planForm, billingCycle: e.target.value as any })}
                    className="mt-1 w-full rounded-lg border border-slate-800 bg-[#070d1e] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  >
                    <option value="MONTHLY">Monthly</option>
                    <option value="YEARLY">Yearly</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300">
                    Branch Limit <span className="text-slate-500">(-1 for ∞)</span>
                  </label>
                  <input
                    type="number"
                    min={-1}
                    required
                    value={planForm.branchLimit}
                    onChange={(e) => setPlanForm({ ...planForm, branchLimit: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-800 bg-[#070d1e] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">
                    Staff Limit <span className="text-slate-500">(-1 for ∞)</span>
                  </label>
                  <input
                    type="number"
                    min={-1}
                    required
                    value={planForm.userLimit}
                    onChange={(e) => setPlanForm({ ...planForm, userLimit: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-800 bg-[#070d1e] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Features (Comma separated)</label>
                <input
                  type="text"
                  value={planForm.features}
                  onChange={(e) => setPlanForm({ ...planForm, features: e.target.value })}
                  placeholder="pos, kot, billing, tables, crm, reservations"
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#070d1e] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="isActiveCheck"
                  checked={planForm.isActive}
                  onChange={(e) => setPlanForm({ ...planForm, isActive: e.target.checked })}
                  className="rounded border-slate-700 bg-[#070d1e] text-cyan-500 focus:ring-0"
                />
                <label htmlFor="isActiveCheck" className="text-xs text-slate-300 cursor-pointer">
                  Plan is Active and available for subscription
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setPlanModal(null)}
                  className="rounded-lg border border-slate-800 px-4 py-2 text-xs text-slate-400 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                >
                  {submitting && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}
                  <span>Save Plan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 5: DISABLE 2FA */}
      {disableModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-800 bg-[#0c142b] p-4 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-400" />
                Disable Two-Factor Authentication
              </h2>
              <button onClick={() => setDisableModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleDisableTotp} className="mt-4 space-y-4">
              <p className="text-xs text-slate-300">
                To confirm disabling two-factor authentication, enter your Super Admin password or a current 6-digit TOTP code:
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Password or Current 6-digit Code
                </label>
                <input
                  type="password"
                  required
                  value={disablePasswordOrCode}
                  onChange={(e) => setDisablePasswordOrCode(e.target.value)}
                  placeholder="Enter password or TOTP code"
                  className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs text-white focus:border-rose-500 focus:outline-hidden"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setDisableModalOpen(false)}
                  className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-500 transition"
                >
                  Confirm & Disable 2FA
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

