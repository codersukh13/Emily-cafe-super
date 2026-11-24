'use client';

import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'primary';
  loading?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  loading = false,
}: ConfirmDialogProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-md rounded-3xl border border-[#EEE8DF] bg-white shadow-2xl p-6 text-[#1F1A17] space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 border border-rose-100">
            <AlertTriangle size={20} />
          </div>
          <button
            onClick={onClose}
            disabled={loading}
            className="text-[#A8A29E] hover:text-[#1F1A17] p-1 rounded-lg transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <div>
          <h3 className="text-base font-bold text-[#1F1A17]">{title}</h3>
          {description && (
            <p className="mt-1 text-xs text-[#78716C] leading-relaxed">
              {description}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#F5F0E8]">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="rounded-xl border border-[#EEE8DF] px-4 py-2 text-xs font-semibold text-[#78716C] hover:bg-[#FAF7F2] transition-colors"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors ${
              tone === 'danger'
                ? 'bg-[#F43F5E] hover:bg-[#E11D48]'
                : tone === 'warning'
                ? 'bg-[#F59E0B] hover:bg-[#D97706]'
                : 'bg-[#C26D3A] hover:bg-[#A45527]'
            } disabled:opacity-50`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

