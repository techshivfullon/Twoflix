import { Navigate, useLocation } from 'react-router-dom';
import { Loader2, Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { useAuth } from '../contexts/AuthContext';

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-4 px-4">
        <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl surface-glass">
          <Loader2 className="h-6 w-6 animate-spin text-pink-300" />
        </div>
        <div className="text-center">
          <p className="font-display text-2xl text-[#fdf6f8]">Checking your session…</p>
          <p className="mt-1 text-xs text-[#b8a9c4]">
            Verifying your credentials with Supabase Auth.
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    const nextPath = `${location.pathname}${location.search}`;
    return (
      <Navigate
        to={`/login?next=${encodeURIComponent(nextPath)}&reason=auth-required`}
        replace
        state={{ from: nextPath, icon: Lock.displayName }}
      />
    );
  }

  return <>{children}</>;
}
