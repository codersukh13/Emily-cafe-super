'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Coffee, Eye, EyeOff, KeyRound, LoaderCircle, MailCheck, RotateCw, ShieldAlert } from 'lucide-react';
import { useAuth, type User } from '../../src/auth/AuthContext';
import { getErrorMessage } from '../../src/api/client';

export default function LoginPage() {
  const { login, verify2fa, verifyOtp, resendOtp } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  // 2FA & Email OTP state
  const [step, setStep] = useState<'credentials' | 'totp' | 'otp'>('credentials');
  const [tempToken, setTempToken] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [pendingUser, setPendingUser] = useState<User | null>(null);

  const [otpToken, setOtpToken] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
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

  async function onSubmitCredentials(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await login(email, password);
      if ('require2fa' in res && res.require2fa) {
        setTempToken(res.tempToken);
        setPendingUser(res.user);
        setStep('totp');
      } else if ('otpRequired' in res && res.otpRequired) {
        setOtpToken(res.otpToken);
        setMaskedEmail(res.maskedEmail);
        setOtpSecondsLeft(res.expiresInSeconds);
        setResendCooldown(30);
        setOtpCode('');
        setStep('otp');
      } else if ('user' in res) {
        router.push(res.user.landingPath || (res.user.role === 'SUPER_ADMIN' ? '/super-admin' : '/dashboard'));
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function onSubmitTotp(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await verify2fa(tempToken, totpCode);
      if ('otpRequired' in res && res.otpRequired) {
        setOtpToken(res.otpToken);
        setMaskedEmail(res.maskedEmail);
        setOtpSecondsLeft(res.expiresInSeconds);
        setResendCooldown(30);
        setOtpCode('');
        setStep('otp');
      } else if ('user' in res) {
        router.push(res.user.landingPath || (res.user.role === 'SUPER_ADMIN' ? '/super-admin' : '/dashboard'));
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function onSubmitOtp(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const loggedUser = await verifyOtp(otpToken, otpCode);
      router.push(loggedUser.landingPath || (loggedUser.role === 'SUPER_ADMIN' ? '/super-admin' : '/dashboard'));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function onResendOtp() {
    if (resendCooldown > 0 || busy) return;
    setError('');
    setNotice('');
    setBusy(true);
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
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF7F2] p-4 text-[#1F1A17]">
      <div className="w-full max-w-[440px] rounded-3xl border border-[#E7E2DA] bg-white p-8 shadow-xl sm:p-10">
        {/* Cafe Logo Branding */}
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-[#C26D3A] text-white shadow-md">
            <Coffee size={22} />
          </div>
          <div>
            <h2 className="text-xl font-extrabold tracking-tight text-[#1F1A17]">Emily Cafe</h2>
            <p className="text-[11px] font-semibold tracking-wider uppercase text-[#C26D3A]">Restaurant POS & ERP</p>
          </div>
        </div>

        {step === 'credentials' ? (
          <>
            <div className="mt-8">
              <h1 className="text-2xl font-bold tracking-tight text-[#1F1A17]">Welcome back</h1>
              <p className="mt-1 text-xs text-[#78716C]">
                Sign in with your cafe email to access your branch POS & dashboard.
              </p>
            </div>

            {error && (
              <div role="alert" className="mt-5 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50/90 p-3.5 text-xs text-rose-800">
                <ShieldAlert size={16} className="shrink-0 text-rose-600 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={onSubmitCredentials} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#1F1A17]">Email Address</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="manager@emilycafe.com"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-medium text-[#1F1A17] outline-none transition placeholder:text-[#A8A29E] focus:border-[#C26D3A] focus:bg-white"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F1A17]">Password</label>
                <div className="relative mt-1.5">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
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

              <button
                type="submit"
                disabled={busy}
                className="mt-2 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#C26D3A] px-4 py-3 text-xs font-bold text-white shadow-md transition hover:bg-[#b05f2f] disabled:cursor-not-allowed disabled:opacity-50 active:scale-98"
              >
                {busy ? (
                  <>
                    <LoaderCircle size={16} className="animate-spin" /> Signing in...
                  </>
                ) : (
                  'Sign In'
                )}
              </button>
            </form>
          </>
        ) : step === 'totp' ? (
          <>
            <div className="mt-8">
              <div className="inline-flex size-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600 mb-3 border border-amber-200">
                <KeyRound size={20} />
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-[#1F1A17]">Two-Factor Verification</h1>
              <p className="mt-1 text-xs text-[#78716C]">
                Enter the 6-digit security code generated by your Google Authenticator or mobile app for <strong>{pendingUser?.email || email}</strong>.
              </p>
            </div>

            {error && (
              <div role="alert" className="mt-5 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50/90 p-3.5 text-xs text-rose-800">
                <ShieldAlert size={16} className="shrink-0 text-rose-600 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={onSubmitTotp} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#1F1A17]">6-Digit Security Code</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  autoFocus
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="123456"
                  className="mt-1.5 min-h-[48px] w-full text-center tracking-[0.4em] font-mono text-xl font-bold rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2 text-[#1F1A17] outline-none transition placeholder:tracking-normal placeholder:font-sans placeholder:text-sm placeholder:text-[#A8A29E] focus:border-[#C26D3A] focus:bg-white"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={busy || totpCode.length < 6}
                className="mt-2 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#C26D3A] px-4 py-3 text-xs font-bold text-white shadow-md transition hover:bg-[#b05f2f] disabled:cursor-not-allowed disabled:opacity-50 active:scale-98"
              >
                {busy ? (
                  <>
                    <LoaderCircle size={16} className="animate-spin" /> Verifying...
                  </>
                ) : (
                  'Verify & Continue'
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setStep('credentials');
                  setTotpCode('');
                  setError('');
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-[#78716C] hover:text-[#1F1A17] pt-2"
              >
                <ArrowLeft size={14} /> Back to email sign in
              </button>
            </form>
          </>
        ) : (
          <>
            <div className="mt-8">
              <div className="inline-flex size-10 items-center justify-center rounded-xl bg-[#C26D3A]/10 text-[#C26D3A] mb-3 border border-[#C26D3A]/20">
                <MailCheck size={20} />
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-[#1F1A17]">Email OTP Verification</h1>
              <p className="mt-1 text-xs text-[#78716C]">
                We sent a 6-digit verification code to <strong>{maskedEmail || email}</strong>.
              </p>
            </div>

            {error && (
              <div role="alert" className="mt-5 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50/90 p-3.5 text-xs text-rose-800">
                <ShieldAlert size={16} className="shrink-0 text-rose-600 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                {notice}
              </div>
            )}

            <form onSubmit={onSubmitOtp} className="mt-6 space-y-4">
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
                disabled={busy || otpCode.length < 6}
                className="mt-2 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#C26D3A] px-4 py-3 text-xs font-bold text-white shadow-md transition hover:bg-[#b05f2f] disabled:cursor-not-allowed disabled:opacity-50 active:scale-98"
              >
                {busy ? (
                  <>
                    <LoaderCircle size={16} className="animate-spin" /> Verifying...
                  </>
                ) : (
                  'Verify & Continue'
                )}
              </button>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setStep('credentials');
                    setOtpCode('');
                    setError('');
                    setNotice('');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#78716C] hover:text-[#1F1A17]"
                >
                  <ArrowLeft size={14} /> Back to sign in
                </button>
                <button
                  type="button"
                  disabled={resendCooldown > 0 || busy}
                  onClick={onResendOtp}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C26D3A] hover:underline disabled:opacity-50 disabled:no-underline"
                >
                  <RotateCw size={13} />
                  {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend OTP'}
                </button>
              </div>
            </form>
          </>
        )}

        <div className="mt-8 flex items-center justify-between border-t border-[#F2EDE4] pt-4 text-xs font-medium">
          <Link href="/register-restaurant" className="text-[#C26D3A] hover:underline">
            Register new cafe
          </Link>
          <Link href="/super-admin" className="text-[#78716C] hover:text-[#1F1A17]">
            Super Admin Portal →
          </Link>
        </div>
      </div>
    </div>
  );
}
