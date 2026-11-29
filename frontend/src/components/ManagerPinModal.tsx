'use client';

import { useState, type FormEvent } from 'react';
import { Delete, KeyRound, LoaderCircle, ShieldCheck, X } from 'lucide-react';

interface ManagerPinModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  requireReason?: boolean;
  defaultReason?: string;
  busy?: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: (payload: { pin: string; reason: string }) => Promise<void> | void;
}

export function ManagerPinModal({
  open,
  title,
  subtitle,
  requireReason = true,
  defaultReason = '',
  busy = false,
  error = '',
  onClose,
  onConfirm,
}: ManagerPinModalProps) {
  const [pin, setPin] = useState('');
  const [reason, setReason] = useState(defaultReason);
  const [localError, setLocalError] = useState('');

  if (!open) return null;

  const appendDigit = (digit: string) => {
    setLocalError('');
    setPin((prev) => (prev.length < 4 ? prev + digit : prev));
  };

  const backspace = () => {
    setLocalError('');
    setPin((prev) => prev.slice(0, -1));
  };

  const clearPin = () => {
    setLocalError('');
    setPin('');
  };

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (requireReason && reason.trim().length < 2) {
      setLocalError('Please enter a valid reason.');
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setLocalError('Enter the 4-digit Manager PIN.');
      return;
    }
    await onConfirm({ pin, reason: reason.trim() });
  }

  const displayError = error || localError;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-sm rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between border-b border-[#F2EDE4] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700 border border-amber-200">
              <KeyRound size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#1F1A17]">{title}</h2>
              {subtitle && <p className="text-[11px] text-[#78716C]">{subtitle}</p>}
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-[#78716C] hover:bg-[#FAF7F2]">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {displayError && (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
              {displayError}
            </p>
          )}

          {requireReason && (
            <div>
              <label className="block text-xs font-bold text-[#1F1A17] mb-1">Reason *</label>
              <input
                type="text"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g., Customer changed mind, overcharged..."
                className="min-h-[42px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3 text-xs outline-none focus:border-[#C26D3A]"
              />
            </div>
          )}

          {/* Masked 4-Digit PIN Dots */}
          <div>
            <label className="block text-xs font-bold text-[#1F1A17] mb-2 text-center">
              Manager 4-Digit Approval PIN
            </label>
            <div className="flex justify-center gap-3 mb-3">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className={`flex size-11 items-center justify-center rounded-xl border-2 text-lg font-black transition ${
                    pin.length > idx
                      ? 'border-[#C26D3A] bg-[#C26D3A]/10 text-[#C26D3A]'
                      : 'border-[#E7E2DA] bg-[#FAF7F2] text-stone-300'
                  }`}
                >
                  {pin.length > idx ? '•' : ''}
                </div>
              ))}
            </div>

            {/* Numeric Keypad */}
            <div className="grid grid-cols-3 gap-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => appendDigit(digit)}
                  className="min-h-[46px] rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] font-mono text-base font-bold text-[#1F1A17] hover:bg-stone-100 active:scale-95"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                onClick={clearPin}
                className="min-h-[46px] rounded-xl border border-[#E7E2DA] bg-white text-xs font-bold text-[#78716C] hover:bg-[#FAF7F2] active:scale-95"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => appendDigit('0')}
                className="min-h-[46px] rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] font-mono text-base font-bold text-[#1F1A17] hover:bg-stone-100 active:scale-95"
              >
                0
              </button>
              <button
                type="button"
                onClick={backspace}
                className="flex min-h-[46px] items-center justify-center rounded-xl border border-[#E7E2DA] bg-white text-[#78716C] hover:bg-[#FAF7F2] active:scale-95"
                aria-label="Backspace"
              >
                <Delete size={18} />
              </button>
            </div>
          </div>

          <div className="flex gap-2 pt-2 border-t border-[#F2EDE4]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] flex-1 rounded-xl border border-[#E7E2DA] text-xs font-bold text-[#78716C] hover:bg-[#FAF7F2]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || pin.length < 4}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#C26D3A] px-4 text-xs font-bold text-white shadow-sm hover:bg-[#b05f2f] disabled:opacity-50"
            >
              {busy ? <LoaderCircle size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
              <span>{busy ? 'Verifying…' : 'Approve'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

