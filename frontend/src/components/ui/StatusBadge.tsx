import React from 'react';

export type StatusVariant =
  | 'available'
  | 'occupied'
  | 'reserved'
  | 'cleaning'
  | 'out_of_service'
  | 'paid'
  | 'unpaid'
  | 'partial'
  | 'refunded'
  | 'pending'
  | 'preparing'
  | 'ready'
  | 'completed'
  | 'cancelled'
  | 'connected'
  | 'disconnected'
  | 'active'
  | 'inactive';

interface StatusBadgeProps {
  status: string;
  variant?: StatusVariant;
  size?: 'sm' | 'md';
  pulse?: boolean;
  className?: string;
}

const statusConfig: Record<string, { label: string; tone: string; dotTone?: string }> = {
  // Table statuses
  available: { label: 'Available', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200/70', dotTone: 'bg-emerald-500' },
  occupied: { label: 'Occupied', tone: 'bg-rose-50 text-rose-800 border-rose-200/70', dotTone: 'bg-rose-500' },
  reserved: { label: 'Reserved', tone: 'bg-amber-50 text-amber-800 border-amber-200/70', dotTone: 'bg-amber-500' },
  cleaning: { label: 'Cleaning', tone: 'bg-sky-50 text-sky-800 border-sky-200/70', dotTone: 'bg-sky-500' },
  out_of_service: { label: 'Out of Order', tone: 'bg-stone-100 text-stone-700 border-stone-200', dotTone: 'bg-stone-400' },

  // Order & payment statuses
  paid: { label: 'Paid', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200/70', dotTone: 'bg-emerald-500' },
  unpaid: { label: 'Unpaid', tone: 'bg-amber-50 text-amber-800 border-amber-200/70', dotTone: 'bg-amber-500' },
  partial: { label: 'Partial', tone: 'bg-blue-50 text-blue-800 border-blue-200/70', dotTone: 'bg-blue-500' },
  refunded: { label: 'Refunded', tone: 'bg-rose-50 text-rose-800 border-rose-200/70', dotTone: 'bg-rose-500' },

  // KOT & order prep statuses
  new: { label: 'New', tone: 'bg-blue-50 text-blue-800 border-blue-200/70', dotTone: 'bg-blue-500' },
  accepted: { label: 'Accepted', tone: 'bg-indigo-50 text-indigo-800 border-indigo-200/70', dotTone: 'bg-indigo-500' },
  preparing: { label: 'Preparing', tone: 'bg-amber-50 text-amber-800 border-amber-200/70', dotTone: 'bg-amber-500' },
  ready: { label: 'Ready for Service', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200/70', dotTone: 'bg-emerald-500' },
  completed: { label: 'Completed', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200/70', dotTone: 'bg-emerald-500' },
  cancelled: { label: 'Cancelled', tone: 'bg-rose-50 text-rose-700 border-rose-200', dotTone: 'bg-rose-400' },

  // Platform & general
  connected: { label: 'Connected', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200/70', dotTone: 'bg-emerald-500' },
  disconnected: { label: 'Disconnected', tone: 'bg-stone-100 text-stone-700 border-stone-200', dotTone: 'bg-stone-400' },
  active: { label: 'Active', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200/70', dotTone: 'bg-emerald-500' },
  inactive: { label: 'Inactive', tone: 'bg-stone-100 text-stone-700 border-stone-200', dotTone: 'bg-stone-400' },
};

export function StatusBadge({
  status,
  variant,
  size = 'md',
  pulse = false,
  className = '',
}: StatusBadgeProps) {
  const key = (variant || status || '').toLowerCase().replace(/[\s-]/g, '_');
  const conf = statusConfig[key] || {
    label: status.replace(/_/g, ' '),
    tone: 'bg-stone-100 text-stone-800 border-stone-200',
    dotTone: 'bg-stone-500',
  };

  const isSmall = size === 'sm';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold tracking-tight ${
        isSmall ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'
      } ${conf.tone} ${className}`}
    >
      {conf.dotTone && (
        <span
          className={`size-1.5 rounded-full shrink-0 ${conf.dotTone} ${
            pulse ? 'animate-pulse' : ''
          }`}
        />
      )}
      <span className="capitalize">{conf.label}</span>
    </span>
  );
}

