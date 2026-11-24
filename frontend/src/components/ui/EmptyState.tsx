import React from 'react';
import { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick?: () => void;
    href?: string;
  };
  className?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#EEE8DF] bg-white/60 px-6 py-12 text-center backdrop-blur-xs ${className}`}
    >
      {Icon && (
        <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-[#FAF7F2] text-[#C26D3A] border border-[#EEE8DF] shadow-xs">
          <Icon size={22} />
        </div>
      )}
      <h3 className="text-sm font-bold text-[#1F1A17]">{title}</h3>
      {description && (
        <p className="mt-1 max-w-sm text-xs font-normal text-[#78716C] leading-relaxed">
          {description}
        </p>
      )}
      {action && (
        <div className="mt-5">
          {action.href ? (
            <a
              href={action.href}
              className="inline-flex items-center justify-center rounded-xl bg-[#C26D3A] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#A45527] transition-colors"
            >
              {action.label}
            </a>
          ) : (
            <button
              onClick={action.onClick}
              className="inline-flex items-center justify-center rounded-xl bg-[#C26D3A] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#A45527] transition-colors"
            >
              {action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

