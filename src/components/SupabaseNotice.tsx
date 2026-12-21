import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

export function SupabaseNotice({ compact = false }: { compact?: boolean }) {
  const { isConfigured, configReason } = useAuth();

  if (isConfigured) return null;

  return (
    <div
      className={`rounded-2xl border border-amber-300/30 bg-amber-950/30 text-amber-100 backdrop-blur-md ${
        compact ? 'p-3.5 text-xs' : 'p-4 text-sm'
      }`}
      role="status"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="h-4.5 w-4.5 shrink-0 text-amber-300 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-amber-200">
            Supabase Auth Not Connected Yet
          </p>
          <p className="text-amber-100/85 leading-relaxed">
            {configReason}{' '}
            <Link
              to="/how-it-works#auth-setup"
              className="underline decoration-amber-300/50 underline-offset-2 hover:text-white"
            >
              View setup guide
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export function StatusBanner({
  tone,
  title,
  message,
}: {
  tone: 'error' | 'success' | 'info';
  title?: string;
  message: string;
}) {
  const config =
    tone === 'success'
      ? {
          wrap: 'border-emerald-400/35 bg-emerald-950/35 text-emerald-100',
          icon: <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-emerald-300 mt-0.5" />,
        }
      : tone === 'error'
      ? {
          wrap: 'border-rose-400/40 bg-rose-950/40 text-rose-100',
          icon: <AlertCircle className="h-4.5 w-4.5 shrink-0 text-rose-300 mt-0.5" />,
        }
      : {
          wrap: 'border-pink-300/35 bg-pink-950/35 text-pink-100',
          icon: <Info className="h-4.5 w-4.5 shrink-0 text-pink-300 mt-0.5" />,
        };

  return (
    <div className={`rounded-2xl border p-3.5 text-sm backdrop-blur-md ${config.wrap}`} role="alert">
      <div className="flex items-start gap-2.5">
        {config.icon}
        <div className="space-y-0.5 leading-relaxed">
          {title && <p className="font-semibold text-white">{title}</p>}
          <p className="text-xs sm:text-sm opacity-95">{message}</p>
        </div>
      </div>
    </div>
  );
}
