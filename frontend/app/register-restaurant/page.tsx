'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle2, Coffee, Eye, EyeOff, LoaderCircle, MailCheck, RotateCw, ShieldAlert, Sparkles } from 'lucide-react';
import { useAuth } from '../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../src/api/client';

export default function RegisterRestaurantPage() {
  const router = useRouter();
  const { verifyOtp, resendOtp } = useAuth();
  const [restaurantName, setRestaurantName] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Email OTP state
  const [step, setStep] = useState<'form' | 'otp'>('form');
  const [otpToken, setOtpToken] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [pendingRestaurantId, setPendingRestaurantId] = useState('');
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(0);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (step !== 'otp') return;
    const timer = setInterval(() => {
      setOtpSecondsLeft((s) => (s > 0 ? s - 1 : 0));
      setResendCooldown((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [step]);

  async function handleNext(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);

    try {
      const fullPhone = phone ? `${countryCode}${phone}` : undefined;
      const { data } = await api.post('/org/onboard', {
        restaurantName,
        fullName,
        email,
        phone: fullPhone,
        password,
      });

      if (typeof window !== 'undefined' && data.restaurant?.id) {
        localStorage.setItem('active_restaurant_id', data.restaurant.id);
      }
      setPendingRestaurantId(data.restaurant?.id || '');
      setOtpToken(data.otpToken);
      setMaskedEmail(data.maskedEmail || email);
      setOtpSecondsLeft(data.expiresInSeconds ?? 600);
      setResendCooldown(30);
      setOtpCode('');
      setStep('otp');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await verifyOtp(otpToken, otpCode);
      if (pendingRestaurantId) {
        router.push(`/branch-details?restaurantId=${encodeURIComponent(pendingRestaurantId)}`);
      } else {
        router.push('/dashboard');
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleResendOtp() {
    if (resendCooldown > 0 || loading) return;
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const res = await resendOtp(otpToken);
      setOtpToken(res.otpToken);
      setMaskedEmail(res.maskedEmail);
      setOtpSecondsLeft(res.expiresInSeconds);
      setResendCooldown(30);
      setNotice('A fresh 6-digit verification code has been sent to your email.');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF7F2] text-[#1F1A17]">
      {/* Top Header */}
      <header className="flex h-16 items-center justify-between border-b border-[#E7E2DA] bg-white px-6 sm:px-10">
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-xl bg-[#C26D3A] text-white shadow-xs">
            <Coffee size={18} />
          </div>
          <span className="text-base font-extrabold tracking-tight text-[#1F1A17]">Emily Cafe</span>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/login"
            className="rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-4 py-2 text-xs font-semibold text-[#1F1A17] transition hover:bg-[#E7E2DA]"
          >
            Sign In
          </Link>
        </div>
      </header>

      {/* 2-Column Split Onboarding */}
      <main className="mx-auto grid max-w-[1200px] flex-1 grid-cols-1 items-center gap-10 px-6 py-12 lg:grid-cols-2">
        {/* Left Pitch Column */}
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#C26D3A]/10 px-3 py-1 text-xs font-semibold text-[#C26D3A]">
            <Sparkles size={14} /> Modern Cafe Operating System
          </div>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-[#1F1A17] sm:text-4xl">
            Run your cafe operations with confidence and speed
          </h1>
          <p className="mt-3 text-sm text-[#78716C]">
            Everything you need from high-speed POS orders to kitchen KDS, stock deduction, and multi-branch control.
          </p>

          <ul className="mt-8 space-y-4 text-sm font-medium text-[#1F1A17]">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex size-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 size={14} />
              </span>
              <span>High-speed touch POS with Dine-in, Takeaway & Delivery counters</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex size-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 size={14} />
              </span>
              <span>Real-time Kitchen Display System (KDS) with live elapsed alerts</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex size-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 size={14} />
              </span>
              <span>Multi-branch tenant isolation, staff roles & granular permissions</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex size-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 size={14} />
              </span>
              <span>Recipe-based automatic stock ledger deductions & GST billing</span>
            </li>
          </ul>
        </div>

        {/* Right Card Column */}
        <div className="mx-auto w-full max-w-[460px] rounded-3xl border border-[#E7E2DA] bg-white p-8 shadow-xl sm:p-9">
          {step === 'otp' ? (
            <>
              <div className="inline-flex size-10 items-center justify-center rounded-xl bg-[#C26D3A]/10 text-[#C26D3A] mb-3 border border-[#C26D3A]/20">
                <MailCheck size={20} />
              </div>
              <h2 className="text-xl font-bold tracking-tight text-[#1F1A17]">Verify your email</h2>
              <p className="mt-1 text-xs text-[#78716C]">
                Enter the 6-digit verification code sent to <strong>{maskedEmail || email}</strong>.
              </p>

              {error && (
                <div role="alert" className="mt-4 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50/90 p-3.5 text-xs text-rose-800">
                  <ShieldAlert size={16} className="shrink-0 text-rose-600 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {notice && (
                <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                  {notice}
                </div>
              )}

              <form onSubmit={handleVerifyOtp} className="mt-6 space-y-4">
                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-[#1F1A17]">6-Digit Email OTP</label>
                    <span className="text-[11px] font-medium text-[#78716C] tabular-nums">
                      Expires in {Math.floor(otpSecondsLeft / 60)}:{String(otpSecondsLeft % 60).padStart(2, '0')}
                    </span>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    autoFocus
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="mt-1.5 min-h-[48px] w-full text-center tracking-[0.4em] font-mono text-xl font-bold rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2 text-[#1F1A17] outline-none transition placeholder:tracking-normal placeholder:font-sans placeholder:text-sm placeholder:text-[#A8A29E] focus:border-[#C26D3A] focus:bg-white"
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading || otpCode.length < 6}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#C26D3A] px-4 py-3 text-xs font-bold text-white shadow-md transition hover:bg-[#b05f2f] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <LoaderCircle size={16} className="animate-spin" /> Verifying...
                    </>
                  ) : (
                    'Verify & Continue →'
                  )}
                </button>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setStep('form');
                      setOtpCode('');
                      setError('');
                      setNotice('');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#78716C] hover:text-[#1F1A17]"
                  >
                    <ArrowLeft size={14} /> Edit details
                  </button>
                  <button
                    type="button"
                    disabled={resendCooldown > 0 || loading}
                    onClick={handleResendOtp}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C26D3A] hover:underline disabled:opacity-50 disabled:no-underline"
                  >
                    <RotateCw size={13} />
                    {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend OTP'}
                  </button>
                </div>
              </form>
            </>
          ) : (
            <>
              <h2 className="text-xl font-bold tracking-tight text-[#1F1A17]">Create your cafe account</h2>
              <p className="mt-1 text-xs text-[#78716C]">
                Step 1 of 2: Restaurant owner details
              </p>

              {error && (
                <div role="alert" className="mt-4 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50/90 p-3.5 text-xs text-rose-800">
                  <ShieldAlert size={16} className="shrink-0 text-rose-600 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleNext} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#1F1A17]">Restaurant / Cafe Name</label>
              <input
                type="text"
                placeholder="e.g. Emily Cafe Downtown"
                value={restaurantName}
                onChange={(e) => setRestaurantName(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-medium text-[#1F1A17] outline-none transition placeholder:text-[#A8A29E] focus:border-[#C26D3A] focus:bg-white"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1F1A17]">Your Full Name</label>
              <input
                type="text"
                placeholder="e.g. Alex Morgan"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-medium text-[#1F1A17] outline-none transition placeholder:text-[#A8A29E] focus:border-[#C26D3A] focus:bg-white"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1F1A17]">Email Address</label>
              <input
                type="email"
                placeholder="alex@emilycafe.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-medium text-[#1F1A17] outline-none transition placeholder:text-[#A8A29E] focus:border-[#C26D3A] focus:bg-white"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1F1A17]">Phone Number</label>
              <div className="mt-1.5 grid grid-cols-[85px_1fr] gap-2">
                <select
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-2.5 py-2 text-xs font-semibold text-[#1F1A17] outline-none focus:border-[#C26D3A] focus:bg-white"
                >
                  <option value="+91">+91 (IN)</option>
                  <option value="+1">+1 (US)</option>
                  <option value="+44">+44 (UK)</option>
                </select>
                <input
                  type="tel"
                  placeholder="9876543210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-medium text-[#1F1A17] outline-none transition placeholder:text-[#A8A29E] focus:border-[#C26D3A] focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1F1A17]">Password</label>
              <div className="relative mt-1.5">
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] pl-3.5 pr-11 py-2.5 text-xs font-medium text-[#1F1A17] outline-none transition placeholder:text-[#A8A29E] focus:border-[#C26D3A] focus:bg-white"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#78716C] hover:text-[#1F1A17]"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#C26D3A] px-4 py-3 text-xs font-bold text-white shadow-md transition hover:bg-[#b05f2f] disabled:cursor-not-allowed disabled:opacity-50 active:scale-98"
              >
                {loading ? (
                  <>
                    <LoaderCircle size={16} className="animate-spin" /> Creating account...
                  </>
                ) : (
                  'Next: Set Up First Branch →'
                )}
              </button>
            </div>

              <p className="text-center text-xs text-[#78716C]">
                Already registered?{' '}
                <Link href="/login" className="font-semibold text-[#C26D3A] hover:underline">
                  Sign in here
                </Link>
              </p>
            </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
