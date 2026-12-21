import { Heart, Bookmark, Play, Clock, Sparkles } from 'lucide-react';
import type { Movie } from '../types';
import { useWatchlist } from '../contexts/WatchlistContext';
import { useToast } from '../contexts/ToastContext';

interface MovieCardProps {
  movie: Movie;
  onStartRoom: (movie: Movie) => void;
  compact?: boolean;
}

export function MovieCard({ movie, onStartRoom, compact = false }: MovieCardProps) {
  const { isSaved, toggleWatchlist } = useWatchlist();
  const { showToast } = useToast();
  const saved = isSaved(movie.id);

  const handleToggleSave = (event: React.MouseEvent) => {
    event.stopPropagation();
    const added = toggleWatchlist(movie.id);
    showToast({
      variant: added ? 'success' : 'info',
      title: added ? 'Saved to Watchlist' : 'Removed from Watchlist',
      message: added
        ? `"${movie.title}" is saved on this device for your next movie night.`
        : `"${movie.title}" was removed from your watchlist.`,
    });
  };

  return (
    <article className="group relative flex flex-col rounded-2xl overflow-hidden surface-card surface-card-hover">
      {/* Poster / Still */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#130b1a]">
        <img
          src={movie.imageUrl}
          alt={movie.title}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#120b18] via-[#120b18]/28 to-transparent"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-gradient-to-t from-[#120b18]/90 via-pink-950/20 to-transparent"
          aria-hidden="true"
        />

        {/* Top badges */}
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-[#0e0814]/75 backdrop-blur-md px-2.5 py-1 text-[11px] font-medium text-pink-100 border border-pink-300/20">
            <Sparkles className="h-3 w-3 text-pink-300" />
            {movie.genre}
          </span>

          <button
            type="button"
            onClick={handleToggleSave}
            aria-label={saved ? `Remove ${movie.title} from watchlist` : `Save ${movie.title} to watchlist`}
            className={`flex h-9 w-9 items-center justify-center rounded-full backdrop-blur-md border transition-all duration-200 cursor-pointer ${
              saved
                ? 'bg-pink-500/85 border-pink-200/60 text-white shadow-[0_0_20px_rgba(244,114,182,0.55)]'
                : 'bg-[#0e0814]/72 border-white/15 text-[#efe5f4] hover:border-pink-300/50 hover:text-pink-200 hover:bg-[#1e1226]/85'
            }`}
          >
            {saved ? (
              <Heart className="h-4 w-4 fill-current" />
            ) : (
              <Bookmark className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Bottom runtime + hover watch trigger */}
        <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
          <div className="flex items-center gap-2 text-[11px] text-[#e5d9ec]">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#0e0814]/70 backdrop-blur-sm px-2 py-0.5 border border-white/10">
              <Clock className="h-3 w-3 text-pink-300" />
              {movie.runtimeLabel}
            </span>
            <span className="rounded-full bg-[#0e0814]/70 backdrop-blur-sm px-2 py-0.5 border border-white/10">
              {movie.year}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onStartRoom(movie)}
            aria-label={`Watch ${movie.title} together`}
            className="inline-flex items-center gap-1.5 rounded-full glow-rose-btn px-3 py-1.5 text-xs font-semibold text-white opacity-95 group-hover:opacity-100 transition-all cursor-pointer"
          >
            <Play className="h-3 w-3 fill-current" />
            Watch
          </button>
        </div>
      </div>

      {/* Metadata */}
      <div className={`flex flex-1 flex-col ${compact ? 'p-4' : 'p-5'}`}>
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-display text-2xl font-semibold text-[#fdf6f8] leading-snug group-hover:text-pink-100 transition-colors">
            {movie.title}
          </h3>
          <span className="text-[11px] font-medium text-[#b39ec4] shrink-0">{movie.rating}</span>
        </div>

        <p className="mt-1 text-xs font-medium text-pink-300/90 tracking-wide">
          {movie.mood}
        </p>

        {!compact && (
          <p className="mt-2.5 text-xs sm:text-sm text-[#c4b4cf] leading-relaxed line-clamp-2">
            {movie.synopsis}
          </p>
        )}

        <div className="mt-auto pt-4 flex items-center justify-between gap-2 border-t border-white/6">
          <span className="text-[11px] text-[#9b87aa] truncate">Dir. {movie.director}</span>
          <button
            type="button"
            onClick={() => onStartRoom(movie)}
            className="text-xs font-semibold text-pink-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            Create Room →
          </button>
        </div>
      </div>
    </article>
  );
}
