import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

const WATCHLIST_STORAGE_KEY = 'twoflix_watchlist_v1';

interface WatchlistContextValue {
  watchlistIds: string[];
  isSaved: (movieId: string) => boolean;
  toggleWatchlist: (movieId: string) => boolean;
  clearWatchlist: () => void;
}

const WatchlistContext = createContext<WatchlistContextValue | undefined>(undefined);

function readInitialWatchlist(): string[] {
  try {
    const raw = localStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (!raw) return ['midnight-in-seoul', 'paper-lanterns'];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function WatchlistProvider({ children }: { children: ReactNode }) {
  const [watchlistIds, setWatchlistIds] = useState<string[]>(readInitialWatchlist);

  useEffect(() => {
    try {
      localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(watchlistIds));
    } catch {
      // Ignore quota errors
    }
  }, [watchlistIds]);

  const isSaved = useCallback(
    (movieId: string) => watchlistIds.includes(movieId),
    [watchlistIds]
  );

  const toggleWatchlist = useCallback((movieId: string) => {
    let added = false;
    setWatchlistIds((prev) => {
      if (prev.includes(movieId)) {
        added = false;
        return prev.filter((id) => id !== movieId);
      }
      added = true;
      return [movieId, ...prev];
    });
    return added;
  }, []);

  const clearWatchlist = useCallback(() => {
    setWatchlistIds([]);
  }, []);

  const value = useMemo(
    () => ({ watchlistIds, isSaved, toggleWatchlist, clearWatchlist }),
    [watchlistIds, isSaved, toggleWatchlist, clearWatchlist]
  );

  return (
    <WatchlistContext.Provider value={value}>{children}</WatchlistContext.Provider>
  );
}

export function useWatchlist(): WatchlistContextValue {
  const ctx = useContext(WatchlistContext);
  if (!ctx) {
    throw new Error('useWatchlist must be used within a WatchlistProvider');
  }
  return ctx;
}
