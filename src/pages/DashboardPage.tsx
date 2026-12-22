import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus,
  Link2,
  Play,
  Heart,
  Trash2,
  Copy,
  RefreshCw,
  Video,
  HardDrive,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWatchlist } from '../contexts/WatchlistContext';
import { useToast } from '../contexts/ToastContext';
import { deleteRoom, fetchMyRooms, formatRoomCode, getInviteUrl } from '../lib/rooms';
import { detectVideoType } from '../lib/video';
import { MOVIES } from '../data/movies';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { StatusBanner } from '../components/SupabaseNotice';
import type { Movie, WatchRoomRecord } from '../types';

interface DashboardPageProps {
  onCreateRoom: (movie?: Movie | null) => void;
  onJoinRoom: () => void;
}

export function DashboardPage({ onCreateRoom, onJoinRoom }: DashboardPageProps) {
  const { user, profile } = useAuth();
  const { watchlistIds, toggleWatchlist } = useWatchlist();
  const { showToast } = useToast();

  const [rooms, setRooms] = useState<WatchRoomRecord[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [roomsError, setRoomsError] = useState('');

  const loadRooms = useCallback(async () => {
    if (!user) return;
    setLoadingRooms(true);
    setRoomsError('');
    const { rooms: data, error } = await fetchMyRooms(user.id);
    if (error) {
      setRoomsError(error);
    } else {
      setRooms(data);
    }
    setLoadingRooms(false);
  }, [user]);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  const savedMovies = MOVIES.filter((movie) => watchlistIds.includes(movie.id));
  const displayName =
    profile?.username || user?.email?.split('@')[0] || 'Viewer';

  const handleCopyInvite = async (code: string) => {
    const url = getInviteUrl(code);
    try {
      await navigator.clipboard.writeText(url);
      showToast({
        variant: 'success',
        title: `Invite link copied`,
        message: `Share ${formatRoomCode(code)} with your partner.`,
      });
    } catch {
      showToast({ variant: 'info', title: `Room code: ${code}` });
    }
  };

  const handleDeleteRoom = async (room: WatchRoomRecord) => {
    const { error } = await deleteRoom(room.id);
    if (error) {
      showToast({ variant: 'error', title: 'Could not delete room', message: error });
      return;
    }
    setRooms((prev) => prev.filter((item) => item.id !== room.id));
    showToast({ variant: 'info', title: `Room ${room.code} deleted` });
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-10 sm:py-14 space-y-12">
      {/* Compact Greeting */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-5 pb-6 border-b border-white/8">
        <div className="space-y-1.5">
          <Badge tone="live" pulse>
            Dashboard
          </Badge>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#fdf6f8]">
            Hey, <span className="text-pink-300 italic">{displayName}</span>
          </h1>
          <p className="text-sm text-[#b4a3c2]">
            Launch a room, share the code, or revisit your saved watchlist.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Button
            icon={<Plus className="h-4 w-4" />}
            onClick={() => onCreateRoom(null)}
          >
            Create Room
          </Button>
          <Button
            variant="secondary"
            icon={<Link2 className="h-4 w-4" />}
            onClick={onJoinRoom}
          >
            Join with Code
          </Button>
        </div>
      </section>

      {/* Hosted Rooms (Supabase) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-3xl font-semibold text-white">
            Your Private Rooms
          </h2>
          <Button
            variant="ghost"
            size="sm"
            loading={loadingRooms}
            icon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={loadRooms}
          >
            Refresh
          </Button>
        </div>

        {roomsError && <StatusBanner tone="error" message={roomsError} />}

        {loadingRooms ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-36 rounded-2xl surface-card animate-pulse opacity-60"
              />
            ))}
          </div>
        ) : rooms.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {rooms.map((room) => (
              <div
                key={room.id}
                className="surface-card surface-card-hover rounded-2xl p-5 flex flex-col gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-display text-2xl font-semibold text-white truncate">
                      {room.title}
                    </h3>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#b4a3c2]">
                      {(() => {
                        if (!room.video_url) {
                          return (
                            <>
                              <Video className="h-3 w-3 text-pink-300" />
                              No video selected yet
                            </>
                          );
                        }
                        const kind = detectVideoType(room.video_url);
                        if (kind === 'gdrive') {
                          return (
                            <>
                              <HardDrive className="h-3 w-3 text-amber-300" />
                              Google Drive
                            </>
                          );
                        }
                        if (kind === 'hls') {
                          return (
                            <>
                              <Video className="h-3 w-3 text-emerald-300" />
                              HLS Stream (.m3u8)
                            </>
                          );
                        }
                        if (kind === 'direct') {
                          return (
                            <>
                              <Video className="h-3 w-3 text-emerald-300" />
                              Direct Video
                            </>
                          );
                        }
                        if (kind === 'iframe') {
                          return (
                            <>
                              <Link2 className="h-3 w-3 text-amber-300" />
                              Embedded Link
                            </>
                          );
                        }
                        return (
                          <>
                            <Video className="h-3 w-3 text-pink-300" />
                            YouTube
                          </>
                        );
                      })()}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg border border-pink-300/25 bg-pink-500/10 px-2.5 py-1 font-mono text-xs font-semibold text-pink-200">
                    {room.code}
                  </span>
                </div>

                <div className="mt-auto flex items-center gap-2 pt-2 border-t border-white/6">
                  <Link to={`/room/${room.code}`} className="flex-1">
                    <Button
                      size="sm"
                      fullWidth
                      icon={<Play className="h-3.5 w-3.5 fill-current" />}
                    >
                      Open Room
                    </Button>
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleCopyInvite(room.code)}
                    title="Copy invite link"
                    aria-label={`Copy invite link for room ${room.code}`}
                    className="flex h-8.5 w-8.5 items-center justify-center rounded-xl border border-white/10 text-[#cbbcd6] hover:border-pink-300/40 hover:text-pink-200 cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteRoom(room)}
                    title="Delete room"
                    aria-label={`Delete room ${room.code}`}
                    className="flex h-8.5 w-8.5 items-center justify-center rounded-xl border border-white/10 text-[#a594b4] hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          !roomsError && (
            <div className="surface-glass rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm text-[#cbbcd6]">
                No rooms created yet. Start one and paste a YouTube or Google Drive link.
              </p>
              <Button size="sm" onClick={() => onCreateRoom(null)}>
                Create Your First Room
              </Button>
            </div>
          )
        )}
      </section>

      {/* Watchlist */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-3xl font-semibold text-white inline-flex items-center gap-2">
            <Heart className="h-5.5 w-5.5 fill-pink-400 text-pink-400" />
            Saved Watchlist
          </h2>
          <Link to="/#discover" className="text-xs font-medium text-pink-200 hover:text-white">
            Browse more →
          </Link>
        </div>

        {savedMovies.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {savedMovies.map((movie) => (
              <div
                key={movie.id}
                className="group relative overflow-hidden rounded-2xl surface-card"
              >
                <div className="relative aspect-[16/9] overflow-hidden">
                  <img
                    src={movie.imageUrl}
                    alt={movie.title}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#120b18] via-[#120b18]/25 to-transparent" />
                  <button
                    type="button"
                    onClick={() => toggleWatchlist(movie.id)}
                    aria-label={`Remove ${movie.title}`}
                    className="absolute top-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-pink-500/85 text-white cursor-pointer"
                  >
                    <Heart className="h-3.5 w-3.5 fill-current" />
                  </button>
                  <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
                    <span className="font-display text-xl font-semibold text-white">
                      {movie.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => onCreateRoom(movie)}
                      className="rounded-full glow-rose-btn px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                    >
                      Host
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="surface-glass rounded-2xl p-8 text-center">
            <p className="text-sm text-[#b4a3c2]">
              Save films from the Home page to keep them here.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
