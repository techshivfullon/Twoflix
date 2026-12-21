import { CheckCircle2, AlertTriangle, Info, XCircle, X } from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import type { ToastVariant } from '../types';

const variantStyles: Record<
  ToastVariant,
  { border: string; iconColor: string; Icon: typeof Info }
> = {
  success: {
    border: 'border-emerald-400/35 bg-[#121c18]/95',
    iconColor: 'text-emerald-300',
    Icon: CheckCircle2,
  },
  error: {
    border: 'border-rose-400/40 bg-[#1f1017]/95',
    iconColor: 'text-rose-300',
    Icon: XCircle,
  },
  warning: {
    border: 'border-amber-400/40 bg-[#1e1710]/95',
    iconColor: 'text-amber-300',
    Icon: AlertTriangle,
  },
  info: {
    border: 'border-pink-400/35 bg-[#1c1324]/95',
    iconColor: 'text-pink-300',
    Icon: Info,
  },
};

export function ToastContainer() {
  const { toasts, dismissToast } = useToast();

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-5 right-5 z-[60] flex flex-col gap-2.5 w-[calc(100vw-2.5rem)] max-w-sm pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const style = variantStyles[toast.variant];
        const Icon = style.Icon;
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-3 rounded-2xl border px-4 py-3.5 shadow-[0_18px_40px_-10px_rgba(0,0,0,0.75)] backdrop-blur-xl animate-fade-up ${style.border}`}
          >
            <Icon className={`h-5 w-5 shrink-0 mt-0.5 ${style.iconColor}`} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#fdf6f8] leading-snug">
                {toast.title}
              </p>
              {toast.message && (
                <p className="mt-0.5 text-xs text-[#cbbcd6] leading-relaxed">
                  {toast.message}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="p-1 -mr-1 -mt-0.5 rounded-lg text-[#a491b4] hover:text-white transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
