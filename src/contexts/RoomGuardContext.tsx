import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LogOut, X } from 'lucide-react';

type CleanupFn = () => void | Promise<void>;
type PendingAction =
  | { type: 'navigate'; to: string }
  | { type: 'callback'; run: () => void | Promise<void> };

interface RoomGuardContextValue {
  isRoomActive: boolean;
  registerRoomGuard: (cleanup: CleanupFn) => () => void;
  requestLeaveAction: (action: () => void | Promise<void>) => void;
}

const RoomGuardContext = createContext<RoomGuardContextValue | undefined>(undefined);

export function RoomGuardProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();

  const [isRoomActive, setIsRoomActive] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [leaving, setLeaving] = useState(false);

  const isActiveRef = useRef(false);
  const cleanupRef = useRef<CleanupFn | null>(null);
  const locationRef = useRef(location);
  locationRef.current = location;

  const registerRoomGuard = useCallback((cleanup: CleanupFn) => {
    cleanupRef.current = cleanup;
    isActiveRef.current = true;
    setIsRoomActive(true);

    return () => {
      if (cleanupRef.current === cleanup) {
        cleanupRef.current = null;
        isActiveRef.current = false;
        setIsRoomActive(false);
        setPendingAction(null);
      }
    };
  }, []);

  const requestLeaveAction = useCallback((run: () => void | Promise<void>) => {
    if (!isActiveRef.current) {
      void run();
      return;
    }
    setPendingAction({ type: 'callback', run });
  }, []);

  // Intercept any in-app anchor navigation (Home, Dashboard, Profile, Logo, Back)
  useEffect(() => {
    const handleDocumentClick = (event: MouseEvent) => {
      if (!isActiveRef.current) return;
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target === '_blank' || anchor.hasAttribute('download')) return;

      const rawHref = anchor.getAttribute('href');
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:')) {
        return;
      }

      let resolved: URL;
      try {
        resolved = new URL(anchor.href, window.location.origin);
      } catch {
        return;
      }

      // Only guard same-origin in-app navigations
      if (resolved.origin !== window.location.origin) return;

      const nextPath = `${resolved.pathname}${resolved.search}${resolved.hash}`;
      const currentPath = `${locationRef.current.pathname}${locationRef.current.search}${locationRef.current.hash}`;
      if (nextPath === currentPath) return;

      event.preventDefault();
      event.stopPropagation();
      setPendingAction({ type: 'navigate', to: nextPath });
    };

    document.addEventListener('click', handleDocumentClick, true);
    return () => document.removeEventListener('click', handleDocumentClick, true);
  }, []);

  // Native browser refresh / tab close warning while inside an active room
  useEffect(() => {
    if (!isRoomActive) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isRoomActive]);

  // Close modal on Escape key -> Stay in Room
  useEffect(() => {
    if (!pendingAction) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !leaving) {
        setPendingAction(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingAction, leaving]);

  const handleStay = useCallback(() => {
    if (leaving) return;
    setPendingAction(null);
  }, [leaving]);

  const handleConfirmLeave = useCallback(async () => {
    if (!pendingAction || leaving) return;
    setLeaving(true);

    const actionToRun = pendingAction;
    const cleanup = cleanupRef.current;

    // Disarm guard & beforeunload before running cleanup + navigation
    cleanupRef.current = null;
    isActiveRef.current = false;
    setIsRoomActive(false);

    try {
      if (cleanup) {
        await cleanup();
      }
    } catch {
      // Never block user from leaving if cleanup fails
    }

    setPendingAction(null);
    setLeaving(false);

    if (actionToRun.type === 'navigate') {
      navigate(actionToRun.to);
    } else {
      await actionToRun.run();
    }
  }, [leaving, navigate, pendingAction]);

  const value = useMemo<RoomGuardContextValue>(
    () => ({ isRoomActive, registerRoomGuard, requestLeaveAction }),
    [isRoomActive, registerRoomGuard, requestLeaveAction]
  );

  return (
    <RoomGuardContext.Provider value={value}>
      {children}

      {pendingAction && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-room-modal-title"
        >
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/75 backdrop-blur-md transition-opacity"
            onClick={handleStay}
            aria-hidden="true"
          />

          {/* Centered Dark + Pink Confirmation Modal */}
          <div className="relative z-10 w-full max-w-sm rounded-2xl bg-[#111118]/95 backdrop-blur-xl border border-white/[0.1] shadow-[0_32px_80px_-20px_rgba(0,0,0,0.92),0_0_40px_-16px_rgba(236,72,153,0.3)] p-6 space-y-5 animate-fade-up">
            <button
              type="button"
              onClick={handleStay}
              disabled={leaving}
              aria-label="Stay in room"
              className="absolute top-4 right-4 p-1.5 rounded-lg text-zinc-500 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer disabled:opacity-40"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="space-y-2.5 pr-6">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-500/15 border border-rose-400/25 text-rose-300">
                <LogOut className="h-5 w-5" />
              </div>
              <h2
                id="leave-room-modal-title"
                className="font-display text-2xl font-semibold text-white leading-tight"
              >
                Leave watch room?
              </h2>
              <p className="text-sm text-zinc-400 leading-relaxed">
                You are currently in a watch room. Leaving will disconnect you from the movie sync and any active video call.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleStay}
                disabled={leaving}
                className="flex-1 rounded-xl border border-white/[0.1] bg-white/[0.05] hover:bg-white/[0.1] px-4 py-2.5 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors cursor-pointer disabled:opacity-50"
              >
                Stay in Room
              </button>
              <button
                type="button"
                onClick={handleConfirmLeave}
                disabled={leaving}
                className="flex-1 rounded-xl bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-500 hover:to-rose-500 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-[0_8px_24px_-6px_rgba(225,29,72,0.65)] transition-all cursor-pointer disabled:opacity-60"
              >
                {leaving ? 'Leaving…' : 'Leave Room'}
              </button>
            </div>
          </div>
        </div>
      )}
    </RoomGuardContext.Provider>
  );
}

export function useRoomGuard(): RoomGuardContextValue {
  const ctx = useContext(RoomGuardContext);
  if (!ctx) {
    throw new Error('useRoomGuard must be used within a RoomGuardProvider');
  }
  return ctx;
}
