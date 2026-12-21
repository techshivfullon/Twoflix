import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Link, useParams } from 'react-router-dom';
import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  HardDrive,
  Info,
  Link2,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Radio,
  RefreshCw,
  Send,
  Users,
  Video,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { supabase } from '../lib/supabase';
import {
  fetchRoomByCode,
  fetchRoomMessages,
  formatRoomCode,
  getInviteUrl,
  normalizeRoomCode,
  sendRoomMessage,
  updateRoomPlayback,
  updateRoomVideo,
} from '../lib/rooms';
import {
  formatDurationFromSeconds,
  parseTimestampInput,
  parseVideoUrl,
} from '../lib/video';
import {
  YouTubeSyncPlayer,
  type YouTubePlayerHandle,
} from '../components/YouTubeSyncPlayer';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { StatusBanner } from '../components/SupabaseNotice';
import type {
  RoomChatMessage,
  RoomPresenceUser,
  WatchRoomRecord,
} from '../types';

interface FloatingReaction {
  id: string;
  emoji: string;
  leftPercent: number;
}

interface PlaybackBroadcastPayload {
  action: 'play' | 'pause' | 'seek' | 'sync_state';
  timeSec: number;
  isPlaying: boolean;
  senderId: string;
}

export function WatchRoomPage() {
  const { id } = useParams<{ id: string }>();
  const roomCode = normalizeRoomCode(id ?? '');
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const myUsername =
    profile?.username || user?.email?.split('@')[0] || 'Viewer';

  // Room loading
  const [room, setRoom] = useState<WatchRoomRecord | null>(null);
  const [loadingRoom, setLoadingRoom] = useState(true);
  const [roomError, setRoomError] = useState('');

  // Side panel toggle for max player screen space
  const [panelOpen, setPanelOpen] = useState(true);

  // Copy states
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Host "Change Video" bar
  const [videoInput, setVideoInput] = useState('');
  const [videoError, setVideoError] = useState('');
  const [savingVideo, setSavingVideo] = useState(false);

  // Manual timestamp broadcast for Google Drive
  const [timestampInput, setTimestampInput] = useState('');
  const [sharedTimestamp, setSharedTimestamp] = useState<{
    label: string;
    by: string;
  } | null>(null);

  // Chat state
  const [messages, setMessages] = useState<RoomChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [chatError, setChatError] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Realtime Presence
  const [onlineMembers, setOnlineMembers] = useState<RoomPresenceUser[]>([]);
  const [realtimeReady, setRealtimeReady] = useState(false);

  // Floating reactions
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);

  // Player & anti-echo refs
  const ytPlayerRef = useRef<YouTubePlayerHandle | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const suppressBroadcastUntilRef = useRef<number>(0);
  const lastPlaybackPersistRef = useRef<number>(0);

  const isHost = Boolean(room && user && room.host_id === user.id);

  // Parse active video
  const parsedVideo = useMemo(() => {
    if (!room?.video_url) return null;
    return parseVideoUrl(room.video_url).video;
  }, [room?.video_url]);

  const triggerLocalReaction = useCallback((emoji: string) => {
    const item: FloatingReaction = {
      id: `${Date.now()}-${Math.random()}`,
      emoji,
      leftPercent: 18 + Math.random() * 64,
    };
    setReactions((prev) => [...prev.slice(-10), item]);
    window.setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== item.id));
    }, 2200);
  }, []);

  const appendUniqueMessage = useCallback((nextMsg: RoomChatMessage) => {
    setMessages((prev) => {
      if (prev.some((m) => m.id === nextMsg.id)) return prev;
      return [...prev, nextMsg];
    });
  }, []);

  // Load room & messages
  const loadRoomData = useCallback(async () => {
    if (!roomCode) {
      setRoomError('Invalid room code.');
      setLoadingRoom(false);
      return;
    }

    setLoadingRoom(true);
    setRoomError('');

    const { room: loadedRoom, error } = await fetchRoomByCode(roomCode);
    if (error || !loadedRoom) {
      setRoomError(error ?? `Room ${roomCode} not found.`);
      setRoom(null);
      setLoadingRoom(false);
      return;
    }

    setRoom(loadedRoom);
    setVideoInput(loadedRoom.video_url ?? '');

    const { messages: loadedMessages, error: msgError } = await fetchRoomMessages(
      loadedRoom.id
    );
    if (msgError) {
      setChatError(msgError);
    } else {
      setMessages(loadedMessages);
    }

    setLoadingRoom(false);
  }, [roomCode]);

  useEffect(() => {
    loadRoomData();
  }, [loadRoomData]);

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  // Supabase Realtime channel (Presence + Broadcast + Postgres Changes)
  useEffect(() => {
    if (!supabase || !room || !user) return;

    const channelName = `twoflix-room-${room.code}`;
    const channel = supabase.channel(channelName, {
      config: {
        broadcast: { self: false },
        presence: { key: user.id },
      },
    });

    channelRef.current = channel;

    const applyRemotePlayback = (payload: PlaybackBroadcastPayload) => {
      if (payload.senderId === user.id) return;

      suppressBroadcastUntilRef.current = Date.now() + 900;

      const player = ytPlayerRef.current;
      if (player) {
        const localTime = player.getCurrentTime();
        if (Math.abs(localTime - payload.timeSec) > 1.5 || payload.action === 'seek') {
          player.seekTo(payload.timeSec, true);
        }

        if (payload.action === 'play' || payload.isPlaying) {
          player.play();
        } else {
          player.pause();
        }
      }

      setRoom((prev) =>
        prev
          ? {
              ...prev,
              is_playing: payload.isPlaying,
              current_time_sec: payload.timeSec,
            }
          : prev
      );
    };

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<RoomPresenceUser>();
        const members: RoomPresenceUser[] = [];
        Object.values(state).forEach((entries) => {
          const latest = entries[0];
          if (latest) members.push(latest);
        });
        setOnlineMembers(members);
      })
      .on('broadcast', { event: 'playback' }, ({ payload }) => {
        applyRemotePlayback(payload as PlaybackBroadcastPayload);
      })
      .on('broadcast', { event: 'video_change' }, ({ payload }) => {
        const updated = payload as {
          video_url: string;
          video_type: 'youtube' | 'drive';
        };
        setRoom((prev) =>
          prev
            ? {
                ...prev,
                video_url: updated.video_url,
                video_type: updated.video_type,
                is_playing: false,
                current_time_sec: 0,
              }
            : prev
        );
        setSharedTimestamp(null);
        setVideoInput(updated.video_url);
        showToast({
          variant: 'info',
          title: 'Host changed the video',
          message:
            updated.video_type === 'drive'
              ? 'Google Drive video loaded.'
              : 'YouTube video loaded and ready to sync.',
        });
      })
      .on('broadcast', { event: 'drive_timestamp' }, ({ payload }) => {
        const data = payload as { seconds: number; by: string };
        const label = formatDurationFromSeconds(data.seconds);
        setSharedTimestamp({ label, by: data.by });
        showToast({
          variant: 'info',
          title: `Timestamp hint from ${data.by}`,
          message: `Jump your Google Drive player to ${label}.`,
        });
      })
      .on('broadcast', { event: 'chat_message' }, ({ payload }) => {
        appendUniqueMessage(payload as RoomChatMessage);
      })
      .on('broadcast', { event: 'reaction' }, ({ payload }) => {
        const data = payload as { emoji: string };
        if (data?.emoji) triggerLocalReaction(data.emoji);
      })
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'room_messages',
          filter: `room_id=eq.${room.id}`,
        },
        (payload) => {
          appendUniqueMessage(payload.new as RoomChatMessage);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'rooms',
          filter: `id=eq.${room.id}`,
        },
        (payload) => {
          const next = payload.new as WatchRoomRecord;
          setRoom((prev) => {
            if (!prev) return next;
            if (prev.video_url !== next.video_url) {
              setVideoInput(next.video_url);
              setSharedTimestamp(null);
            }
            return { ...prev, ...next };
          });
        }
      )
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeReady(true);
          await channel.track({
            userId: user.id,
            username: myUsername,
            isHost: room.host_id === user.id,
            onlineAt: new Date().toISOString(),
          });
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRealtimeReady(false);
        }
      });

    return () => {
      setRealtimeReady(false);
      channelRef.current = null;
      supabase?.removeChannel(channel);
    };
  }, [room?.id, room?.code, room?.host_id, user?.id, myUsername, appendUniqueMessage, showToast, triggerLocalReaction]);

  // Host YouTube state handler -> Broadcast + persist to Supabase
  const handleYouTubeStateEvent = useCallback(
    (state: 'playing' | 'paused' | 'ended', currentTime: number) => {
      if (!room || !user) return;
      if (Date.now() < suppressBroadcastUntilRef.current) return;

      const isPlaying = state === 'playing';
      const action = state === 'playing' ? 'play' : 'pause';

      // Broadcast immediately to partner
      channelRef.current?.send({
        type: 'broadcast',
        event: 'playback',
        payload: {
          action,
          timeSec: currentTime,
          isPlaying,
          senderId: user.id,
        } satisfies PlaybackBroadcastPayload,
      });

      // Only host persists authoritative room state (RLS enforced)
      if (room.host_id === user.id) {
        const now = Date.now();
        if (now - lastPlaybackPersistRef.current > 700) {
          lastPlaybackPersistRef.current = now;
          updateRoomPlayback({
            roomId: room.id,
            isPlaying,
            currentTimeSec: currentTime,
          });
        }
      }

      setRoom((prev) =>
        prev ? { ...prev, is_playing: isPlaying, current_time_sec: currentTime } : prev
      );
    },
    [room, user]
  );

  // Manual "Sync Now" button for both YouTube & host re-sync
  const handleManualSync = () => {
    if (!room || !user) return;

    if (room.video_type === 'youtube' && ytPlayerRef.current) {
      if (isHost) {
        const currentTime = ytPlayerRef.current.getCurrentTime();
        const isPlaying = ytPlayerRef.current.getPlayerState() === 1;
        channelRef.current?.send({
          type: 'broadcast',
          event: 'playback',
          payload: {
            action: 'seek',
            timeSec: currentTime,
            isPlaying,
            senderId: user.id,
          } satisfies PlaybackBroadcastPayload,
        });
        updateRoomPlayback({
          roomId: room.id,
          isPlaying,
          currentTimeSec: currentTime,
        });
        showToast({
          variant: 'success',
          title: `Synced partner to ${formatDurationFromSeconds(currentTime)}`,
        });
      } else {
        suppressBroadcastUntilRef.current = Date.now() + 900;
        ytPlayerRef.current.seekTo(room.current_time_sec, true);
        if (room.is_playing) ytPlayerRef.current.play();
        else ytPlayerRef.current.pause();
        showToast({
          variant: 'info',
          title: `Jumped to ${formatDurationFromSeconds(room.current_time_sec)}`,
        });
      }
    }
  };

  // Host "Change Video" submission
  const handleChangeVideo = async (event: FormEvent) => {
    event.preventDefault();
    if (!room || !isHost) return;
    setVideoError('');

    const { video, error } = parseVideoUrl(videoInput);
    if (!video) {
      setVideoError(error ?? 'Please paste a valid YouTube or Google Drive link.');
      return;
    }

    setSavingVideo(true);
    const { room: updated, error: dbError } = await updateRoomVideo({
      roomId: room.id,
      videoUrl: video.normalizedUrl,
      videoType: video.type,
    });
    setSavingVideo(false);

    if (dbError || !updated) {
      setVideoError(dbError ?? 'Could not update video.');
      return;
    }

    setRoom(updated);
    setSharedTimestamp(null);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'video_change',
      payload: {
        video_url: updated.video_url,
        video_type: updated.video_type,
      },
    });
    showToast({
      variant: 'success',
      title: video.type === 'drive' ? 'Google Drive video loaded' : 'YouTube video loaded',
      message: 'Your partner’s screen will update automatically.',
    });
  };

  // Google Drive manual timestamp broadcast
  const handleShareDriveTimestamp = (event: FormEvent) => {
    event.preventDefault();
    const seconds = parseTimestampInput(timestampInput);
    if (seconds === null) {
      showToast({
        variant: 'warning',
        title: 'Enter a valid timestamp',
        message: 'Use MM:SS (e.g. 14:30) or HH:MM:SS.',
      });
      return;
    }

    const label = formatDurationFromSeconds(seconds);
    setSharedTimestamp({ label, by: myUsername });
    channelRef.current?.send({
      type: 'broadcast',
      event: 'drive_timestamp',
      payload: { seconds, by: myUsername },
    });
    setTimestampInput('');
    showToast({
      variant: 'success',
      title: `Sent timestamp ${label}`,
      message: 'Your partner sees a prompt to jump to this moment.',
    });
  };

  // Chat submit
  const handleSendChat = async (event: FormEvent) => {
    event.preventDefault();
    if (!room || !user) return;
    const text = chatInput.trim();
    if (!text) return;

    setChatInput('');
    setChatError('');
    setSendingChat(true);

    const { message, error } = await sendRoomMessage({
      roomId: room.id,
      senderId: user.id,
      senderName: myUsername,
      body: text,
    });
    setSendingChat(false);

    if (error || !message) {
      setChatError(error ?? 'Failed to send message.');
      setChatInput(text);
      return;
    }

    appendUniqueMessage(message);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'chat_message',
      payload: message,
    });
  };

  const handleSendReaction = (emoji: string) => {
    triggerLocalReaction(emoji);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'reaction',
      payload: { emoji },
    });
  };

  const handleCopy = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const temp = document.createElement('textarea');
      temp.value = text;
      document.body.appendChild(temp);
      temp.select();
      document.execCommand('copy');
      document.body.removeChild(temp);
    }

    if (type === 'code') {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
      showToast({ variant: 'success', title: `Copied code ${roomCode}` });
    } else {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
      showToast({ variant: 'success', title: 'Invite link copied' });
    }
  };

  // Loading & Error Views
  if (loadingRoom) {
    return (
      <div className="min-h-[72vh] flex flex-col items-center justify-center gap-3 px-4">
        <Loader2 className="h-7 w-7 animate-spin text-pink-300" />
        <p className="font-display text-2xl text-white">Opening screening room…</p>
      </div>
    );
  }

  if (roomError || !room) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center space-y-5">
        <StatusBanner
          tone="error"
          title="Room unavailable"
          message={roomError || `No room found for code ${roomCode}.`}
        />
        <div className="flex justify-center gap-3">
          <Link to="/dashboard">
            <Button icon={<ArrowLeft className="h-4 w-4" />}>Back to Dashboard</Button>
          </Link>
        </div>
      </div>
    );
  }

  const inviteUrl = getInviteUrl(room.code);
  const partnerCount = onlineMembers.filter((m) => m.userId !== user?.id).length;

  return (
    <div className="flex flex-col w-full max-w-full min-h-[calc(100vh-4rem)] lg:h-[calc(100vh-4rem)] overflow-x-hidden lg:overflow-hidden">
      {/* Slim Room Header */}
      <div className="shrink-0 w-full flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 px-3 sm:px-5 py-2.5 border-b border-pink-300/12 bg-[#0d0812]/92 backdrop-blur-md">
        <div className="flex items-center gap-2.5 sm:gap-3 flex-1 min-w-[180px]">
          <Link
            to="/dashboard"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 text-[#cbbcd6] hover:text-white hover:border-pink-300/35 transition-colors"
            aria-label="Back to dashboard"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-lg sm:text-2xl font-semibold text-white truncate leading-tight">
              {room.title}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[11px] text-[#b4a3c2]">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span
                  className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                    realtimeReady ? 'bg-emerald-400' : 'bg-amber-300 animate-pulse'
                  }`}
                />
                {realtimeReady ? 'Live' : 'Connecting…'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <Users className="h-3 w-3 text-pink-300 shrink-0" />
                {partnerCount > 0 ? `${onlineMembers.length} watching` : 'Waiting for partner'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleCopy(room.code, 'code')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-pink-300/25 bg-pink-500/10 px-2.5 py-1.5 font-mono text-[11px] sm:text-xs font-semibold text-pink-200 hover:border-pink-300/50 transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-300 shrink-0" /> : <Copy className="h-3.5 w-3.5 shrink-0" />}
            {formatRoomCode(room.code)}
          </button>

          <button
            type="button"
            onClick={() => handleCopy(inviteUrl, 'link')}
            aria-label="Copy invite link"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-[#e5d9ec] hover:border-pink-300/40 transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-300 shrink-0" /> : <Link2 className="h-3.5 w-3.5 shrink-0" />}
            <span className="hidden sm:inline">{copiedLink ? 'Copied' : 'Invite'}</span>
          </button>

          <button
            type="button"
            onClick={() => setPanelOpen((prev) => !prev)}
            title={panelOpen ? 'Hide side panel' : 'Show chat & room panel'}
            aria-label={panelOpen ? 'Hide side panel' : 'Show chat & room panel'}
            className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-lg border border-white/12 bg-white/5 text-[#e5d9ec] hover:border-pink-300/40 hover:text-pink-100 transition-colors cursor-pointer"
          >
            {panelOpen ? (
              <PanelRightClose className="h-4 w-4" />
            ) : (
              <PanelRightOpen className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Main Split: Max-Space Video + Collapsible Side Panel */}
      <div className="flex-1 flex flex-col lg:flex-row min-w-0 min-h-0 lg:overflow-hidden">
        {/* Video Column */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#050307]">
          {/* Video Stage */}
          <div className="relative flex-1 min-h-[220px] sm:min-h-[300px] lg:min-h-0 aspect-video lg:aspect-auto w-full flex items-center justify-center overflow-hidden">
            {parsedVideo ? (
              parsedVideo.type === 'youtube' ? (
                <YouTubeSyncPlayer
                  ref={ytPlayerRef}
                  videoId={parsedVideo.id}
                  initialTimeSec={room.current_time_sec}
                  initialPlaying={room.is_playing}
                  onStateEvent={handleYouTubeStateEvent}
                />
              ) : (
                <iframe
                  src={parsedVideo.embedUrl}
                  title={room.title}
                  className="w-full h-full border-0 bg-black"
                  allow="autoplay; fullscreen"
                  allowFullScreen
                />
              )
            ) : (
              <div className="text-center px-6 py-12 max-w-md space-y-3">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-pink-500/12 border border-pink-300/25 text-pink-300">
                  <Play className="h-6 w-6 fill-current ml-0.5" />
                </div>
                <h2 className="font-display text-3xl text-white">
                  {isHost ? 'Drop in a video to begin' : 'Waiting for host to pick a video'}
                </h2>
                <p className="text-xs sm:text-sm text-[#b4a3c2] leading-relaxed">
                  {isHost
                    ? 'Paste a YouTube link (live play/pause/seek sync) or a Google Drive video link in the bar below.'
                    : 'As soon as your partner pastes a YouTube or Google Drive link, it will appear right here.'}
                </p>
              </div>
            )}

            {/* Live Floating Reactions */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {reactions.map((item) => (
                <span
                  key={item.id}
                  className="animate-heart-float absolute bottom-12 text-3xl drop-shadow-[0_4px_12px_rgba(244,114,182,0.8)]"
                  style={{ left: `${item.leftPercent}%` }}
                >
                  {item.emoji}
                </span>
              ))}
            </div>
          </div>

          {/* Slim Bottom Control / Host Change-Video Bar */}
          <div className="shrink-0 w-full min-w-0 border-t border-pink-300/12 bg-[#0e0914]/95 px-3 sm:px-5 py-3 space-y-2.5">
            {/* Quick controls row */}
            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                {parsedVideo?.type === 'youtube' && (
                  <>
                    <Badge tone="live" pulse className="shrink-0">
                      <Radio className="h-3 w-3 shrink-0" />
                      YouTube Live Sync
                    </Badge>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<RefreshCw className="h-3.5 w-3.5" />}
                      onClick={handleManualSync}
                      className="shrink-0"
                    >
                      {isHost ? 'Push Sync' : 'Sync with Host'}
                    </Button>
                  </>
                )}

                {parsedVideo?.type === 'drive' && (
                  <>
                    <Badge tone="preview" className="shrink-0">
                      <HardDrive className="h-3 w-3 shrink-0" />
                      Google Drive
                    </Badge>
                    {sharedTimestamp && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-pink-300/30 bg-pink-500/15 px-2.5 py-1 text-[11px] text-pink-100 max-w-full truncate">
                        <Clock className="h-3 w-3 shrink-0" />
                        <span className="truncate">
                          Jump to <strong>{sharedTimestamp.label}</strong> ({sharedTimestamp.by})
                        </span>
                      </span>
                    )}
                  </>
                )}
              </div>

              {/* Reactions */}
              <div className="flex items-center gap-1 shrink-0">
                {['❤️', '✨', '🥹', '🍿', '🌙'].map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handleSendReaction(emoji)}
                    aria-label={`Send ${emoji}`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/6 hover:bg-pink-500/25 border border-white/10 text-sm transition-transform hover:scale-110 cursor-pointer"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>

            {/* Google Drive honesty note + manual timestamp hint */}
            {parsedVideo?.type === 'drive' && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-amber-300/22 bg-amber-950/25 px-3 py-2 text-[11px] text-amber-100/90 min-w-0">
                <p className="flex items-start gap-2 leading-relaxed min-w-0">
                  <Info className="h-3.5 w-3.5 shrink-0 text-amber-300 mt-0.5" />
                  <span className="min-w-0">
                    Google Drive embeds cannot auto-sync play/pause across browsers due to cross-origin restrictions. Set file sharing to <strong>“Anyone with the link can view”</strong>, then use manual timestamps to stay in sync.
                  </span>
                </p>
                <form
                  onSubmit={handleShareDriveTimestamp}
                  className="flex items-center gap-1.5 shrink-0"
                >
                  <input
                    type="text"
                    value={timestampInput}
                    onChange={(event) => setTimestampInput(event.target.value)}
                    placeholder="12:30"
                    aria-label="Manual timestamp to share"
                    className="w-20 min-w-0 rounded-lg bg-[#120b18] px-2.5 py-1.5 text-[11px] text-white border border-amber-300/25 focus:border-pink-400 focus:outline-none font-mono"
                  />
                  <Button type="submit" size="sm" variant="secondary">
                    Send Time
                  </Button>
                </form>
              </div>
            )}

            {/* Host-only "Change Video" bar */}
            {isHost && (
              <form
                onSubmit={handleChangeVideo}
                className="space-y-1.5 w-full min-w-0"
                noValidate
              >
                <div className="flex flex-col sm:flex-row gap-2 w-full min-w-0">
                  <div className="relative flex-1 min-w-0">
                    <Video className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-pink-300/80" />
                    <input
                      type="url"
                      value={videoInput}
                      onChange={(event) => {
                        setVideoInput(event.target.value);
                        if (videoError) setVideoError('');
                      }}
                      placeholder="Paste YouTube or Google Drive link…"
                      aria-label="YouTube or Google Drive video URL"
                      className={`w-full min-w-0 rounded-xl bg-[#140d1c] pl-9 pr-3 py-2 text-xs sm:text-sm text-white placeholder:text-[#847292] border focus:outline-none transition-colors ${
                        videoError
                          ? 'border-rose-400/70'
                          : 'border-white/12 focus:border-pink-400/60'
                      }`}
                    />
                  </div>
                  <Button
                    type="submit"
                    size="sm"
                    loading={savingVideo}
                    className="shrink-0 w-full sm:w-auto"
                  >
                    Load Video
                  </Button>
                </div>
                {videoError ? (
                  <p className="text-[11px] text-rose-300 leading-relaxed break-words">
                    {videoError}
                  </p>
                ) : (
                  <p className="text-[11px] text-[#8f7da0] leading-relaxed break-words">
                    Supports YouTube (<code className="text-pink-200/85">watch?v=</code>,{' '}
                    <code className="text-pink-200/85">youtu.be</code>,{' '}
                    <code className="text-pink-200/85">/embed/</code>) and Google Drive (
                    <code className="text-pink-200/85">/file/d/FILE_ID/view</code> — set sharing to “Anyone with the link can view”).
                  </p>
                )}
              </form>
            )}
          </div>
        </div>

        {/* Collapsible Side Panel (Room Info + Partner Status + Live Chat) */}
        {panelOpen && (
          <aside className="w-full lg:w-[320px] xl:w-[360px] shrink-0 flex flex-col border-t lg:border-t-0 lg:border-l border-pink-300/12 bg-[#0e0914] h-[340px] lg:h-auto min-h-0">
            {/* Compact Partner & Room Card */}
            <div className="shrink-0 p-3.5 border-b border-white/8 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white">In this room</span>
                <span className="text-[11px] text-pink-200 font-mono">
                  {onlineMembers.length || 1} online
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {onlineMembers.length > 0 ? (
                  onlineMembers.map((member) => (
                    <span
                      key={member.userId}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white/6 border border-white/10 px-2.5 py-1 text-[11px] text-[#e5d9ec]"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      {member.username}
                      {member.isHost && (
                        <span className="text-[10px] text-pink-300">(Host)</span>
                      )}
                    </span>
                  ))
                ) : (
                  <span className="text-[11px] text-[#9b87aa]">
                    Share code <strong className="text-pink-200">{room.code}</strong> to invite your partner.
                  </span>
                )}
              </div>
            </div>

            {/* Live Chat Stream */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 min-h-0">
              {chatError && (
                <p className="text-[11px] text-rose-300 bg-rose-950/40 border border-rose-400/30 rounded-xl p-2.5">
                  {chatError}
                </p>
              )}

              {messages.length === 0 ? (
                <p className="text-xs text-center text-[#9b87aa] py-8">
                  No messages yet. Say hello to your partner.
                </p>
              ) : (
                messages.map((msg) => {
                  const isMe = msg.sender_id === user?.id;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col gap-0.5 ${
                        isMe ? 'items-end' : 'items-start'
                      }`}
                    >
                      <span className="text-[10px] text-[#9482a3] px-1">
                        {isMe ? 'You' : msg.sender_name} ·{' '}
                        {new Date(msg.created_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed break-words ${
                          isMe
                            ? 'bg-gradient-to-br from-pink-500/85 to-rose-700/85 text-white rounded-br-sm'
                            : 'bg-[#1f152b] text-[#efe4f5] border border-white/8 rounded-bl-sm'
                        }`}
                      >
                        {msg.body}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Chat Composer */}
            <form
              onSubmit={handleSendChat}
              className="shrink-0 p-3 border-t border-white/8 flex items-center gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(event) => setChatInput(event.target.value)}
                placeholder="Write a message…"
                aria-label="Send chat message"
                maxLength={500}
                className="flex-1 min-w-0 rounded-xl bg-[#140d1c] px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder:text-[#7f6d8f] border border-white/12 focus:border-pink-400/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={sendingChat || !chatInput.trim()}
                aria-label="Send message"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl glow-rose-btn text-white disabled:opacity-45 cursor-pointer"
              >
                {sendingChat ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </button>
            </form>
          </aside>
        )}
      </div>
    </div>
  );
}
