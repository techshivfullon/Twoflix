import type { ReactNode } from 'react';

export type BadgeTone = 'rose' | 'plum' | 'preview' | 'live' | 'warning' | 'champagne';

interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
  pulse?: boolean;
}

const toneClasses: Record<BadgeTone, string> = {
  rose: 'bg-pink-500/15 text-pink-200 border-pink-400/30',
  plum: 'bg-[#2a1d38]/80 text-[#dfd4ea] border-white/12',
  preview: 'bg-amber-500/15 text-amber-200 border-amber-300/35',
  live: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/30',
  warning: 'bg-rose-500/18 text-rose-200 border-rose-400/35',
  champagne: 'bg-[#f5d0c5]/14 text-[#f8dfd7] border-[#f5d0c5]/28',
};

const dotClasses: Record<BadgeTone, string> = {
  rose: 'bg-pink-400',
  plum: 'bg-purple-300',
  preview: 'bg-amber-300',
  live: 'bg-emerald-400',
  warning: 'bg-rose-400',
  champagne: 'bg-[#f5d0c5]',
};

export function Badge({
  tone = 'plum',
  children,
  className = '',
  pulse = false,
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium tracking-wide border backdrop-blur-sm ${toneClasses[tone]} ${className}`}
    >
      {pulse && (
        <span
          className={`h-1.5 w-1.5 rounded-full animate-pulse-soft ${dotClasses[tone]}`}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}
