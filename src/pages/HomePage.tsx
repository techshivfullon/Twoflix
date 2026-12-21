import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Play, Link2, Heart, Search, X } from 'lucide-react';
import { HERO_IMAGE_URL, MOVIES } from '../data/movies';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { useWatchlist } from '../contexts/WatchlistContext';
import { useToast } from '../contexts/ToastContext';
import type { Movie } from '../types';

interface HomePageProps {
  onCreateRoom: (movie?: Movie | null) => void;
  onJoinRoom: () => void;
}

export function HomePage({ onCreateRoom, onJoinRoom }: HomePageProps) {
  const { watchlistIds, isSaved, toggleWatchlist } = useWatchlist();
  const { showToast } = useToast();
  const [query, setQuery] = useState('');

  const filteredMovies = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return MOVIES;
    return MOVIES.filter(
      (movie) =>
        movie.title.toLowerCase().includes(q) ||
        movie.genre.toLowerCase().includes(q) ||
        movie.mood.toLowerCase().includes(q) ||
        movie.moodTags.some((t) => t.toLowerCase().includes(q))
    );
  }, [query]);

  const handleToggleSave = (movie: Movie) => {
    const added = toggleWatchlist(movie.id);
    showToast({
      variant: added ? 'success' : 'info',
      title: added ? 'Saved to watchlist' : 'Removed from watchlist',
      message: movie.title,
    });
  };

  return (
    <div className="space-y-20 pb-10">
      {/* Minimal, Intimate Hero */}
      <section className="relative -mt-16 min-h-[82vh] flex items-center justify-center overflow-hidden">
        <div className="absolute inset-0">
          <img
            src={HERO_IMAGE_URL}
            alt="Cozy late-night living room illuminated by soft projector light"
            className="h-full w-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#09060b]/70 via-[#0d0713]/72 to-[#09060b]" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#09060b]/65 via-transparent to-[#09060b]/65" />
        </div>

        <div className="relative z-10 mx-auto max-w-3xl px-4 sm:px-6 pt-20 pb-12 text-center space-y-7 animate-fade-up">
          <div className="flex justify-center">
            <Badge tone="rose" pulse>
              Private Watch Rooms for Two
            </Badge>
          </div>

          <h1 className="font-display text-5xl sm:text-6xl lg:text-[74px] font-semibold leading-[0.98] tracking-tight text-[#fdf6f8]">
            Movie night,{' '}
            <span className="text-gradient-rose italic font-medium">
              just the two of you.
            </span>
          </h1>

          <p className="mx-auto max-w-lg text-base sm:text-lg text-[#d6c8e0] leading-relaxed">
            Paste a YouTube or Google Drive link, share a 6-character code, and watch side by side with live chat.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 pt-2">
            <Button
              size="lg"
              icon={<Play className="h-4.5 w-4.5 fill-current" />}
              onClick={() => onCreateRoom(null)}
              className="w-full sm:w-auto min-w-[200px]"
            >
              Create Room
            </Button>
            <Button
              size="lg"
              variant="secondary"
              icon={<Link2 className="h-4.5 w-4.5" />}
              onClick={onJoinRoom}
              className="w-full sm:w-auto min-w-[220px]"
            >
              Join Room with Code
            </Button>
          </div>

          <p className="text-xs text-[#b8a9c4] pt-1">
            Real-time YouTube sync · Google Drive preview · Live room chat ·{' '}
            <Link
              to="/how-it-works"
              className="text-pink-200 underline decoration-pink-300/35 underline-offset-4 hover:text-white"
            >
              How it works
            </Link>
          </p>
        </div>
      </section>

      {/* Clean Watchlist / Mood Inspiration Shelf */}
      <section id="discover" className="mx-auto max-w-6xl px-4 sm:px-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-white">
              Date-night watchlist ideas
            </h2>
            <p className="text-xs sm:text-sm text-[#b4a3c2]">
              Save favorites ({watchlistIds.length}) or start a room and drop in any YouTube or Drive link.
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-pink-300/75" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter mood or title…"
              aria-label="Filter mood or title"
              className="w-full rounded-xl bg-[#160f1e]/90 pl-10 pr-8 py-2.5 text-xs sm:text-sm text-[#fdf6f8] placeholder:text-[#867594] border border-pink-300/15 focus:border-pink-400/55 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear filter"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9e8bac] hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredMovies.map((movie) => {
            const saved = isSaved(movie.id);
            return (
              <article
                key={movie.id}
                className="group relative overflow-hidden rounded-2xl surface-card surface-card-hover"
              >
                <div className="relative aspect-[16/10] overflow-hidden">
                  <img
                    src={movie.imageUrl}
                    alt={movie.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#120b18] via-[#120b18]/25 to-transparent" />
                  <button
                    type="button"
                    onClick={() => handleToggleSave(movie)}
                    aria-label={saved ? `Remove ${movie.title} from watchlist` : `Save ${movie.title}`}
                    className={`absolute top-3 right-3 flex h-8.5 w-8.5 items-center justify-center rounded-full backdrop-blur-md border transition-colors cursor-pointer ${
                      saved
                        ? 'bg-pink-500/90 border-pink-200/60 text-white'
                        : 'bg-[#09060b]/70 border-white/15 text-[#efe5f4] hover:border-pink-300/50 hover:text-pink-200'
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} />
                  </button>
                  <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between gap-2">
                    <div>
                      <h3 className="font-display text-2xl font-semibold text-white leading-tight">
                        {movie.title}
                      </h3>
                      <p className="text-[11px] text-pink-200/85">
                        {movie.genre} · {movie.runtimeLabel}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onCreateRoom(movie)}
                      className="rounded-full glow-rose-btn px-3 py-1 text-[11px] font-semibold text-white shrink-0 cursor-pointer"
                    >
                      Host
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
