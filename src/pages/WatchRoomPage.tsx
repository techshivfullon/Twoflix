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
  CheckCheck,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  HardDrive,
  Info,
  Link2,
  Loader2,
  Mic,
  PanelRightClose,
  PanelRightOpen,
  PhoneIncoming,
  Play,
  Radio,
  RefreshCw,
  Send,
  Trash2,
  Video,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useRoomGuard } from '../contexts/RoomGuardContext';
import { supabase } from '../lib/supabase';
import {
  fetchRoomByCode,
  fetchRoomMessages,
  formatRoomCode,
  getInviteUrl,
  markRoomMessagesSeen,
  normalizeRoomCode,
  sendRoomMessage,
  updateRoomPlayback,
  updateRoomVideo,
  uploadVoiceNote,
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
import {
  DirectVideoPlayer,
  type DirectVideoPlayerHandle,
} from '../components/DirectVideoPlayer';
import { AudioMessagePlayer } from '../components/AudioMessagePlayer';
import { VideoCallOverlay } from '../components/VideoCallOverlay';
import { useWebRTCCall } from '../hooks/useWebRTCCall';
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

const MAX_VOICE_SECONDS = 60;

interface RecordedAudioClip {
  blob: Blob;
  mimeType: string;
  extension: string;
  durationSec: number;
}

function getSupportedAudioFormat(): { mimeType: string; extension: string } {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: 'audio/webm', extension: 'webm' };
  }
  const candidates: Array<{ mimeType: string; extension: string }> = [
    { mimeType: 'audio/webm;codecs=opus', extension: 'webm' },
    { mimeType: 'audio/webm', extension: 'webm' },
    { mimeType: 'audio/ogg;codecs=opus', extension: 'ogg' },
    { mimeType: 'audio/mp4', extension: 'mp4' },
  ];
  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported?.(candidate.mimeType)) {
      return candidate;
    }
  }
  return { mimeType: '', extension: 'webm' };
}

export function WatchRoomPage() {
  const { id } = useParams<{ id: string }>();
  const roomCode = normalizeRoomCode(id ?? '');
  const { user, profile } = useAuth();
  const { showToast } = useToast();
  const { registerRoomGuard } = useRoomGuard();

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

  // Typing indicator state
  const [typingPartner, setTypingPartner] = useState<string | null>(null);
  const typingStopTimerRef = useRef<number | null>(null);
  const lastTypingEmitRef = useRef<number>(0);
  const partnerTypingTimeoutRef = useRef<number | null>(null);

  // Read-receipt tracking
  const [isTabVisible, setIsTabVisible] = useState<boolean>(
    typeof document === 'undefined' ? true : document.visibilityState === 'visible'
  );
  const markingSeenIdsRef = useRef<Set<string>>(new Set());

  // Voice note recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [recordedClip, setRecordedClip] = useState<RecordedAudioClip | null>(null);
  const [uploadingVoice, setUploadingVoice] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordingSecRef = useRef<number>(0);
  const pendingVoiceActionRef = useRef<'discard' | 'send' | 'keep'>('keep');
  const activeAudioFormatRef = useRef<{ mimeType: string; extension: string }>({
    mimeType: 'audio/webm',
    extension: 'webm',
  });

  // Realtime Presence
  const [onlineMembers, setOnlineMembers] = useState<RoomPresenceUser[]>([]);
  const [realtimeReady, setRealtimeReady] = useState(false);

  // Floating reactions
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);

  // Player & anti-echo refs
  const ytPlayerRef = useRef<YouTubePlayerHandle | null>(null);
  const directPlayerRef = useRef<DirectVideoPlayerHandle | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const suppressBroadcastUntilRef = useRef<number>(0);
  const lastPlaybackPersistRef = useRef<number>(0);

  // Native WebRTC 1-on-1 video call signaling over the room channel
  const handleCallNotify = useCallback(
    (msg: string) => {
      showToast({ variant: 'info', title: 'Video Call', message: msg });
    },
    [showToast]
  );

  const rtcCall = useWebRTCCall({
    channelRef,
    userId: user?.id,
    username: myUsername,
    onNotify: handleCallNotify,
  });

  // Ref keeps Realtime subscriptions stable when call state changes
  const rtcHandlersRef = useRef(rtcCall);
  rtcHandlersRef.current = rtcCall;

  // Guard in-app navigation and browser refresh/close while inside an active room
  useEffect(() => {
    if (!room) return;

    return registerRoomGuard(async () => {
      // Stop WebRTC call tracks & peer connection cleanly
      rtcHandlersRef.current.endCall();

      // Untrack presence and disconnect Supabase room channel
      const channel = channelRef.current;
      if (channel && supabase) {
        try {
          await channel.untrack();
        } catch {
          // ignore untrack errors
        }
        try {
          await supabase.removeChannel(channel);
        } catch {
          // ignore removeChannel errors
        }
        channelRef.current = null;
      }
    });
  }, [room?.id, registerRoomGuard]);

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

  // Auto-scroll chat when new messages arrive or partner starts typing
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, typingPartner]);

  // Track browser tab visibility for accurate Seen receipts
  useEffect(() => {
    const handleVisibility = () => {
      setIsTabVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // Mark incoming partner messages as seen when user is actively viewing the room
  useEffect(() => {
    if (!room || !user || !panelOpen || !isTabVisible) return;

    const unreadIds = messages
      .filter(
        (m) =>
          m.sender_id !== user.id &&
          !m.seen_at &&
          !markingSeenIdsRef.current.has(m.id)
      )
      .map((m) => m.id);

    if (unreadIds.length === 0) return;

    unreadIds.forEach((msgId) => markingSeenIdsRef.current.add(msgId));

    markRoomMessagesSeen({
      roomId: room.id,
      currentUserId: user.id,
      messageIds: unreadIds,
    }).then(({ seenAt, error }) => {
      if (error || !seenAt) {
        unreadIds.forEach((msgId) => markingSeenIdsRef.current.delete(msgId));
        return;
      }

      setMessages((prev) =>
        prev.map((m) =>
          unreadIds.includes(m.id) ? { ...m, seen_at: seenAt } : m
        )
      );

      channelRef.current?.send({
        type: 'broadcast',
        event: 'messages_seen',
        payload: {
          messageIds: unreadIds,
          seenAt,
          readerId: user.id,
        },
      });
    });
  }, [messages, room, user, panelOpen, isTabVisible]);

  // Clean up typing & voice recording resources on unmount
  useEffect(() => {
    return () => {
      if (typingStopTimerRef.current) window.clearTimeout(typingStopTimerRef.current);
      if (partnerTypingTimeoutRef.current) window.clearTimeout(partnerTypingTimeoutRef.current);
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      pendingVoiceActionRef.current = 'discard';
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    };
  }, []);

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

      const ytPlayer = ytPlayerRef.current;
      if (ytPlayer) {
        const localTime = ytPlayer.getCurrentTime();
        if (Math.abs(localTime - payload.timeSec) > 1.5 || payload.action === 'seek') {
          ytPlayer.seekTo(payload.timeSec, true);
        }

        if (payload.action === 'play' || payload.isPlaying) {
          ytPlayer.play();
        } else {
          ytPlayer.pause();
        }
      }

      const directPlayer = directPlayerRef.current;
      if (directPlayer) {
        const localTime = directPlayer.getCurrentTime();
        if (Math.abs(localTime - payload.timeSec) > 1.2 || payload.action === 'seek') {
          directPlayer.seekTo(payload.timeSec);
        }

        if (payload.action === 'play' || payload.isPlaying) {
          directPlayer.play();
        } else {
          directPlayer.pause();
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
          video_type: WatchRoomRecord['video_type'];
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
        const labelMap: Record<string, string> = {
          youtube: 'YouTube video loaded and ready to sync.',
          gdrive: 'Google Drive video loaded.',
          drive: 'Google Drive video loaded.',
          direct: 'Direct video loaded and ready to sync.',
          hls: 'HLS stream (.m3u8) loaded and ready to sync.',
          iframe: 'Embedded webpage video loaded.',
        };
        const detected = parseVideoUrl(updated.video_url).video?.type ?? updated.video_type;
        showToast({
          variant: 'info',
          title: 'Host changed the video',
          message: labelMap[detected] ?? 'New video loaded.',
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
        const incoming = payload as RoomChatMessage;
        appendUniqueMessage(incoming);
        if (incoming.sender_id !== user.id) {
          setTypingPartner(null);
          if (partnerTypingTimeoutRef.current) {
            window.clearTimeout(partnerTypingTimeoutRef.current);
          }
        }
      })
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        const data = payload as {
          userId: string;
          username: string;
          isTyping: boolean;
        };
        if (!data || data.userId === user.id) return;

        if (partnerTypingTimeoutRef.current) {
          window.clearTimeout(partnerTypingTimeoutRef.current);
          partnerTypingTimeoutRef.current = null;
        }

        if (data.isTyping) {
          setTypingPartner(data.username || 'Partner');
          partnerTypingTimeoutRef.current = window.setTimeout(() => {
            setTypingPartner(null);
          }, 3200);
        } else {
          setTypingPartner(null);
        }
      })
      .on('broadcast', { event: 'messages_seen' }, ({ payload }) => {
        const data = payload as {
          messageIds: string[];
          seenAt: string;
          readerId: string;
        };
        if (!data || data.readerId === user.id || !Array.isArray(data.messageIds)) {
          return;
        }
        setMessages((prev) =>
          prev.map((m) =>
            data.messageIds.includes(m.id) ? { ...m, seen_at: data.seenAt } : m
          )
        );
      })
      .on('broadcast', { event: 'reaction' }, ({ payload }) => {
        const data = payload as { emoji: string };
        if (data?.emoji) triggerLocalReaction(data.emoji);
      })
      .on('broadcast', { event: 'rtc-call-start' }, ({ payload }) => {
        rtcHandlersRef.current.handleCallStartSignal(
          payload as { senderId: string; senderName?: string }
        );
      })
      .on('broadcast', { event: 'rtc-ready' }, ({ payload }) => {
        rtcHandlersRef.current.handleReadySignal(
          payload as { senderId: string; senderName?: string }
        );
      })
      .on('broadcast', { event: 'rtc-offer' }, ({ payload }) => {
        rtcHandlersRef.current.handleOfferSignal(
          payload as {
            senderId: string;
            senderName?: string;
            sdp: RTCSessionDescriptionInit;
          }
        );
      })
      .on('broadcast', { event: 'rtc-answer' }, ({ payload }) => {
        rtcHandlersRef.current.handleAnswerSignal(
          payload as { senderId: string; sdp: RTCSessionDescriptionInit }
        );
      })
      .on('broadcast', { event: 'rtc-ice-candidate' }, ({ payload }) => {
        rtcHandlersRef.current.handleIceCandidateSignal(
          payload as { senderId: string; candidate: RTCIceCandidateInit }
        );
      })
      .on('broadcast', { event: 'rtc-call-end' }, ({ payload }) => {
        rtcHandlersRef.current.handleCallEndSignal(
          payload as { senderId: string }
        );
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
          const inserted = payload.new as RoomChatMessage;
          appendUniqueMessage(inserted);
          if (inserted.sender_id !== user.id) {
            setTypingPartner(null);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'room_messages',
          filter: `room_id=eq.${room.id}`,
        },
        (payload) => {
          const updated = payload.new as RoomChatMessage;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === updated.id ? { ...m, seen_at: updated.seen_at } : m
            )
          );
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

  // Direct / HLS HTML5 player sync handler -> Broadcast + persist to Supabase
  const handleDirectSyncEvent = useCallback(
    (action: 'play' | 'pause' | 'seek', currentTime: number) => {
      if (!room || !user) return;
      if (Date.now() < suppressBroadcastUntilRef.current) return;

      const isPlaying =
        action === 'play'
          ? true
          : action === 'pause'
          ? false
          : !(directPlayerRef.current?.isPaused() ?? true);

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

      if (room.host_id === user.id) {
        const now = Date.now();
        if (now - lastPlaybackPersistRef.current > 700 || action === 'seek') {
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

  // Manual "Sync Now" button for YouTube, Direct, and HLS players
  const handleManualSync = () => {
    if (!room || !user || !parsedVideo) return;

    if (parsedVideo.type === 'youtube' && ytPlayerRef.current) {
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
      return;
    }

    if (
      (parsedVideo.type === 'direct' || parsedVideo.type === 'hls') &&
      directPlayerRef.current
    ) {
      if (isHost) {
        const currentTime = directPlayerRef.current.getCurrentTime();
        const isPlaying = !directPlayerRef.current.isPaused();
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
        directPlayerRef.current.seekTo(room.current_time_sec);
        if (room.is_playing) directPlayerRef.current.play();
        else directPlayerRef.current.pause();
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
      setVideoError(
        error ??
          'Please paste a valid YouTube, Google Drive, .mp4, .m3u8, or HTTPS video link.'
      );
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
        video_type: video.type,
      },
    });
    const titleMap: Record<typeof video.type, string> = {
      youtube: 'YouTube video loaded',
      gdrive: 'Google Drive video loaded',
      direct: 'Direct video loaded',
      hls: 'HLS stream (.m3u8) loaded',
      iframe: 'Embedded video link loaded',
    };
    showToast({
      variant: 'success',
      title: titleMap[video.type],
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

  // Emit throttled typing events with a 2.5s inactivity stop timer
  const emitTyping = useCallback(
    (isTyping: boolean) => {
      if (!user || !channelRef.current) return;
      channelRef.current.send({
        type: 'broadcast',
        event: 'typing',
        payload: {
          userId: user.id,
          username: myUsername,
          isTyping,
        },
      });
    },
    [user, myUsername]
  );

  const handleChatInputChange = (value: string) => {
    setChatInput(value);

    if (typingStopTimerRef.current) {
      window.clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }

    if (!value.trim()) {
      emitTyping(false);
      lastTypingEmitRef.current = 0;
      return;
    }

    const now = Date.now();
    if (now - lastTypingEmitRef.current > 1200) {
      emitTyping(true);
      lastTypingEmitRef.current = now;
    }

    typingStopTimerRef.current = window.setTimeout(() => {
      emitTyping(false);
      lastTypingEmitRef.current = 0;
    }, 2500);
  };

  // Chat submit
  const handleSendChat = async (event: FormEvent) => {
    event.preventDefault();
    if (!room || !user) return;
    const text = chatInput.trim();
    if (!text) return;

    if (typingStopTimerRef.current) {
      window.clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }
    emitTyping(false);
    lastTypingEmitRef.current = 0;

    setChatInput('');
    setChatError('');
    setSendingChat(true);

    const { message, error } = await sendRoomMessage({
      roomId: room.id,
      senderId: user.id,
      senderName: myUsername,
      body: text,
      messageType: 'text',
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

  // Upload and insert a voice note clip
  const sendAudioClip = useCallback(
    async (clip: RecordedAudioClip) => {
      if (!room || !user) return;
      setChatError('');
      setUploadingVoice(true);

      const { url, error: uploadError } = await uploadVoiceNote({
        roomCode: room.code,
        userId: user.id,
        blob: clip.blob,
        mimeType: clip.mimeType,
        extension: clip.extension,
      });

      if (uploadError || !url) {
        setUploadingVoice(false);
        setChatError(uploadError ?? 'Failed to upload voice note.');
        showToast({
          variant: 'error',
          title: 'Voice note upload failed',
          message: uploadError,
        });
        return;
      }

      const { message, error: msgError } = await sendRoomMessage({
        roomId: room.id,
        senderId: user.id,
        senderName: myUsername,
        body: 'Voice note',
        messageType: 'audio',
        audioUrl: url,
        audioDurationSec: Math.max(1, clip.durationSec),
      });

      setUploadingVoice(false);
      setRecordedClip(null);
      setRecordingSec(0);
      recordingSecRef.current = 0;

      if (msgError || !message) {
        setChatError(msgError ?? 'Failed to send voice note.');
        return;
      }

      appendUniqueMessage(message);
      channelRef.current?.send({
        type: 'broadcast',
        event: 'chat_message',
        payload: message,
      });
    },
    [room, user, myUsername, appendUniqueMessage, showToast]
  );

  const stopStreamTracks = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
  };

  const handleStartRecording = async () => {
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast({
        variant: 'warning',
        title: 'Voice notes unsupported',
        message: 'Your browser does not support audio recording via MediaRecorder.',
      });
      return;
    }

    setChatError('');
    setRecordedClip(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const format = getSupportedAudioFormat();
      activeAudioFormatRef.current = format;
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      recordingSecRef.current = 0;
      pendingVoiceActionRef.current = 'keep';
      setRecordingSec(0);

      const recorder = format.mimeType
        ? new MediaRecorder(stream, { mimeType: format.mimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        stopStreamTracks();
        setIsRecording(false);
        const action = pendingVoiceActionRef.current;
        pendingVoiceActionRef.current = 'keep';

        if (action === 'discard') {
          audioChunksRef.current = [];
          setRecordedClip(null);
          setRecordingSec(0);
          recordingSecRef.current = 0;
          return;
        }

        const resolvedMime =
          activeAudioFormatRef.current.mimeType ||
          recorder.mimeType ||
          'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: resolvedMime });
        audioChunksRef.current = [];

        if (blob.size < 200) {
          showToast({
            variant: 'warning',
            title: 'Recording too short',
            message: 'Hold a little longer before sending your voice note.',
          });
          setRecordingSec(0);
          recordingSecRef.current = 0;
          return;
        }

        const clip: RecordedAudioClip = {
          blob,
          mimeType: resolvedMime,
          extension: activeAudioFormatRef.current.extension,
          durationSec: Math.min(MAX_VOICE_SECONDS, Math.max(1, recordingSecRef.current)),
        };

        if (action === 'send') {
          sendAudioClip(clip);
        } else {
          setRecordedClip(clip);
        }
      };

      recorder.start(250);
      setIsRecording(true);

      recordTimerRef.current = window.setInterval(() => {
        recordingSecRef.current += 1;
        setRecordingSec(recordingSecRef.current);
        if (recordingSecRef.current >= MAX_VOICE_SECONDS) {
          // Auto-stop at 60s and let user review/send
          if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
            pendingVoiceActionRef.current = 'keep';
            mediaRecorderRef.current.stop();
          }
        }
      }, 1000);
    } catch {
      stopStreamTracks();
      showToast({
        variant: 'error',
        title: 'Microphone access denied',
        message: 'Allow microphone permissions in your browser to record a voice note.',
      });
    }
  };

  const handleCancelVoice = () => {
    if (isRecording && mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      pendingVoiceActionRef.current = 'discard';
      mediaRecorderRef.current.stop();
    } else {
      stopStreamTracks();
      setIsRecording(false);
      setRecordedClip(null);
      setRecordingSec(0);
      recordingSecRef.current = 0;
    }
  };

  const handleSendVoice = () => {
    if (recordedClip) {
      sendAudioClip(recordedClip);
      return;
    }
    if (isRecording && mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      pendingVoiceActionRef.current = 'send';
      mediaRecorderRef.current.stop();
    }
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
    <div className="flex flex-col w-full max-w-full min-h-[calc(100vh-4rem)] lg:h-[calc(100vh-4rem)] bg-[#09090d] text-zinc-100 overflow-x-hidden lg:overflow-hidden">
      {/* Slim Single-Row Header (h-14, px-4) */}
      <header className="shrink-0 h-14 px-3 sm:px-4 w-full flex items-center justify-between gap-2 sm:gap-3 border-b border-white/[0.08] bg-[#111118]/80 backdrop-blur-md">
        {/* Left: Back + Room Title + Copyable Invite Code */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <Link
            to="/dashboard"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:text-white hover:bg-white/[0.07] transition-colors"
            aria-label="Back to dashboard"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>

          <h1 className="font-display text-lg sm:text-xl font-semibold text-white truncate leading-none">
            {room.title}
          </h1>

          <button
            type="button"
            onClick={() => handleCopy(room.code, 'code')}
            title="Copy room code"
            className="hidden sm:inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] px-2.5 py-1 font-mono text-[11px] font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedCode ? (
              <Check className="h-3 w-3 text-emerald-400 shrink-0" />
            ) : (
              <Copy className="h-3 w-3 text-zinc-400 shrink-0" />
            )}
            {formatRoomCode(room.code)}
          </button>

          <button
            type="button"
            onClick={() => handleCopy(inviteUrl, 'link')}
            title="Copy invite link"
            aria-label="Copy invite link"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] px-2 py-1 text-[11px] font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedLink ? (
              <Check className="h-3 w-3 text-emerald-400 shrink-0" />
            ) : (
              <Link2 className="h-3 w-3 text-zinc-400 shrink-0" />
            )}
            <span className="hidden md:inline">{copiedLink ? 'Copied' : 'Invite'}</span>
          </button>
        </div>

        {/* Right: Partner Presence + Video Call + Hide/Show Chat */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Live Partner Presence Dot */}
          <div
            title={
              partnerCount > 0
                ? `${onlineMembers.length} watching live`
                : realtimeReady
                ? 'Waiting for partner'
                : 'Connecting…'
            }
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] text-zinc-300 whitespace-nowrap"
          >
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${
                partnerCount > 0
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]'
                  : realtimeReady
                  ? 'bg-zinc-500'
                  : 'bg-amber-400 animate-pulse'
              }`}
            />
            <span className="hidden xl:inline">
              {partnerCount > 0
                ? `${onlineMembers.length} online`
                : realtimeReady
                ? 'Waiting'
                : 'Connecting'}
            </span>
          </div>

          {/* Video Call Button */}
          {rtcCall.status === 'incoming' ? (
            <button
              type="button"
              onClick={rtcCall.joinCall}
              className="inline-flex h-8.5 items-center gap-1.5 rounded-xl bg-pink-500 hover:bg-pink-400 px-3 text-xs font-semibold text-white shadow-[0_0_20px_-4px_rgba(236,72,153,0.75)] transition-colors cursor-pointer whitespace-nowrap animate-pulse"
            >
              <PhoneIncoming className="h-3.5 w-3.5 shrink-0" />
              <span>Join Call</span>
            </button>
          ) : rtcCall.status === 'idle' ? (
            <button
              type="button"
              onClick={rtcCall.startCall}
              title="Start 1-on-1 video call"
              aria-label="Start Video Call"
              className="inline-flex h-8.5 items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] hover:bg-pink-500/15 hover:border-pink-500/40 px-2.5 sm:px-3 text-xs font-medium text-zinc-200 hover:text-pink-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Video className="h-3.5 w-3.5 shrink-0 text-pink-400" />
              <span className="hidden sm:inline">Video Call</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={rtcCall.endCall}
              title="End video call"
              aria-label="End video call"
              className="inline-flex h-8.5 items-center gap-1.5 rounded-xl bg-pink-500/20 border border-pink-400/45 hover:bg-pink-500/30 px-2.5 sm:px-3 text-xs font-medium text-pink-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="h-2 w-2 rounded-full bg-pink-400 animate-pulse shrink-0" />
              <span className="hidden sm:inline">
                {rtcCall.status === 'connected' ? 'In Call' : 'Calling…'}
              </span>
            </button>
          )}

          {/* Hide / Show Chat Toggle */}
          <button
            type="button"
            onClick={() => setPanelOpen((prev) => !prev)}
            title={panelOpen ? 'Hide Chat' : 'Show Chat'}
            aria-label={panelOpen ? 'Hide Chat' : 'Show Chat'}
            className="inline-flex h-8.5 items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] px-2.5 text-xs font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            {panelOpen ? (
              <>
                <PanelRightClose className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden md:inline">Hide Chat</span>
              </>
            ) : (
              <>
                <PanelRightOpen className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden md:inline">Show Chat</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Theater Split (Desktop: gap-3 p-3; Mobile: sticky aspect-video top) */}
      <div className="flex-1 flex flex-col lg:flex-row gap-3 lg:p-3 min-w-0 min-h-0 lg:overflow-hidden">
        {/* Video Column */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 gap-2.5">
          {/* Video Stage — Sticky aspect-video on mobile */}
          <div className="sticky top-0 z-20 lg:static relative lg:flex-1 aspect-video lg:aspect-auto w-full lg:min-h-0 flex items-center justify-center overflow-hidden bg-black lg:rounded-2xl border-b lg:border border-white/[0.08] shadow-[0_20px_50px_-24px_rgba(0,0,0,0.95)]">
            {parsedVideo ? (
              parsedVideo.type === 'youtube' ? (
                <YouTubeSyncPlayer
                  ref={ytPlayerRef}
                  videoId={parsedVideo.id}
                  initialTimeSec={room.current_time_sec}
                  initialPlaying={room.is_playing}
                  onStateEvent={handleYouTubeStateEvent}
                />
              ) : parsedVideo.type === 'direct' || parsedVideo.type === 'hls' ? (
                <DirectVideoPlayer
                  ref={directPlayerRef}
                  src={parsedVideo.embedUrl}
                  isHls={parsedVideo.type === 'hls'}
                  initialTimeSec={room.current_time_sec}
                  initialPlaying={room.is_playing}
                  onSyncEvent={handleDirectSyncEvent}
                />
              ) : parsedVideo.type === 'gdrive' ? (
                <iframe
                  src={parsedVideo.embedUrl}
                  title={room.title}
                  className="w-full h-full border-0 bg-black"
                  allow="autoplay; fullscreen; encrypted-media"
                  allowFullScreen
                />
              ) : (
                <iframe
                  src={parsedVideo.embedUrl}
                  title={room.title}
                  className="w-full h-full border-0 bg-black"
                  allow="autoplay; fullscreen; encrypted-media"
                  sandbox="allow-scripts allow-same-origin allow-forms allow-presentation allow-popups"
                  referrerPolicy="no-referrer-when-downgrade"
                  allowFullScreen
                />
              )
            ) : (
              <div className="text-center px-6 py-10 max-w-md space-y-3">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-pink-500/12 border border-pink-400/25 text-pink-400">
                  <Play className="h-5 w-5 fill-current ml-0.5" />
                </div>
                <h2 className="font-display text-2xl sm:text-3xl text-white">
                  {isHost ? 'Drop in a video to begin' : 'Waiting for host to pick a video'}
                </h2>
                <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                  {isHost
                    ? 'Paste a YouTube, Google Drive, .mp4, .m3u8, or HTTPS video link below.'
                    : 'As soon as your partner loads a video, it will appear right here.'}
                </p>
              </div>
            )}

            {/* Live Floating Reactions */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {reactions.map((item) => (
                <span
                  key={item.id}
                  className="animate-heart-float absolute bottom-10 text-3xl drop-shadow-[0_4px_12px_rgba(244,114,182,0.75)]"
                  style={{ left: `${item.leftPercent}%` }}
                >
                  {item.emoji}
                </span>
              ))}
            </div>
          </div>

          {/* Sleek Control Dock beneath Player */}
          <div className="shrink-0 w-full min-w-0 mx-auto px-3 lg:px-4 py-2.5 lg:rounded-2xl border-y lg:border border-white/[0.08] bg-[#111118]/80 backdrop-blur-md space-y-2.5">
            {/* Status, Sync & Reactions row */}
            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                {(parsedVideo?.type === 'youtube' ||
                  parsedVideo?.type === 'direct' ||
                  parsedVideo?.type === 'hls') && (
                  <>
                    <Badge tone="live" pulse className="shrink-0">
                      <Radio className="h-3 w-3 shrink-0" />
                      {parsedVideo.type === 'hls'
                        ? 'HLS Live Sync'
                        : parsedVideo.type === 'direct'
                        ? 'Direct Live Sync'
                        : 'Live Sync'}
                    </Badge>
                    <button
                      type="button"
                      onClick={handleManualSync}
                      className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] px-2.5 text-[11px] font-medium text-zinc-200 transition-colors cursor-pointer shrink-0"
                    >
                      <RefreshCw className="h-3 w-3 shrink-0 text-pink-400" />
                      {isHost ? 'Push Sync' : 'Sync with Host'}
                    </button>
                  </>
                )}

                {parsedVideo?.type === 'gdrive' && (
                  <>
                    <Badge tone="preview" className="shrink-0">
                      <HardDrive className="h-3 w-3 shrink-0" />
                      Google Drive
                    </Badge>
                    {sharedTimestamp && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-pink-400/25 bg-pink-500/10 px-2.5 py-0.5 text-[11px] text-pink-100 max-w-full truncate">
                        <Clock className="h-3 w-3 shrink-0 text-pink-300" />
                        <span className="truncate">
                          Jump to <strong>{sharedTimestamp.label}</strong> ({sharedTimestamp.by})
                        </span>
                      </span>
                    )}
                  </>
                )}

                {parsedVideo?.type === 'iframe' && (
                  <>
                    <Badge tone="preview" className="shrink-0">
                      <Globe className="h-3 w-3 shrink-0" />
                      Embedded Link
                    </Badge>
                    <a
                      href={parsedVideo.embedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] px-2.5 text-[11px] font-medium text-zinc-300 hover:text-white transition-colors shrink-0"
                    >
                      <ExternalLink className="h-3 w-3 shrink-0" />
                      Open
                    </a>
                    {sharedTimestamp && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-pink-400/25 bg-pink-500/10 px-2.5 py-0.5 text-[11px] text-pink-100 max-w-full truncate">
                        <Clock className="h-3 w-3 shrink-0 text-pink-300" />
                        <span className="truncate">
                          Jump to <strong>{sharedTimestamp.label}</strong> ({sharedTimestamp.by})
                        </span>
                      </span>
                    )}
                  </>
                )}
              </div>

              {/* Quick Floating Reactions */}
              <div className="flex items-center gap-1 shrink-0">
                {['❤️', '✨', '🥹', '🍿', '🌙'].map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handleSendReaction(emoji)}
                    aria-label={`Send ${emoji}`}
                    className="flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-full bg-white/[0.04] hover:bg-pink-500/20 border border-white/[0.06] text-sm transition-transform hover:scale-110 cursor-pointer"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>

            {/* Google Drive / Iframe notice + manual timestamp broadcaster */}
            {(parsedVideo?.type === 'gdrive' || parsedVideo?.type === 'iframe') && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-amber-300/15 bg-amber-500/[0.06] px-3 py-2 text-[11px] text-amber-100/85 min-w-0">
                <p className="flex items-start gap-2 leading-relaxed min-w-0">
                  <Info className="h-3.5 w-3.5 shrink-0 text-amber-300 mt-0.5" />
                  <span className="min-w-0">
                    {parsedVideo.type === 'gdrive' ? (
                      <>
                        Drive embeds can’t auto-sync across browsers. Set sharing to{' '}
                        <strong>“Anyone with the link can view”</strong> and share timestamps below.
                      </>
                    ) : (
                      <>
                        Some sites block embedding (<code>X-Frame-Options</code> / CSP) and cannot auto-sync play/pause across domains. Use <strong>Open</strong> if blank, or share manual timestamps below.
                      </>
                    )}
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
                    className="w-18 min-w-0 rounded-lg bg-[#09090d] px-2.5 py-1 text-[11px] text-white border border-white/[0.1] focus:border-pink-400/60 focus:outline-none font-mono"
                  />
                  <button
                    type="submit"
                    className="h-7 rounded-lg border border-white/[0.08] bg-white/[0.06] hover:bg-white/[0.12] px-2.5 text-[11px] font-medium text-zinc-100 transition-colors cursor-pointer shrink-0"
                  >
                    Send
                  </button>
                </form>
              </div>
            )}

            {/* Host-only "Change Video" compact bar */}
            {isHost && (
              <form
                onSubmit={handleChangeVideo}
                className="space-y-1 w-full min-w-0"
                noValidate
              >
                <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#09090d]/85 p-1 pl-3 focus-within:border-pink-500/45 transition-colors">
                  <Video className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                  <input
                    type="url"
                    value={videoInput}
                    onChange={(event) => {
                      setVideoInput(event.target.value);
                      if (videoError) setVideoError('');
                    }}
                    placeholder="Paste YouTube, Google Drive, .mp4, .m3u8, or video link..."
                    aria-label="YouTube or Google Drive video URL"
                    className="flex-1 min-w-0 bg-transparent py-1.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingVideo}
                    className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-pink-500 hover:bg-pink-400 px-3 text-xs font-semibold text-white disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {savingVideo && <Loader2 className="h-3 w-3 animate-spin" />}
                    Load
                  </button>
                </div>
                {videoError && (
                  <p className="text-[11px] text-rose-300 px-1 break-words">{videoError}</p>
                )}
              </form>
            )}
          </div>
        </div>

        {/* Collapsible Right Chat Sidebar */}
        {panelOpen && (
          <aside className="w-full lg:w-[340px] xl:w-[360px] shrink-0 flex flex-col lg:rounded-2xl border-t lg:border border-white/[0.08] bg-[#111118]/80 backdrop-blur-md min-h-[380px] flex-1 lg:flex-none lg:h-full overflow-hidden">
            {/* Compact Sidebar Header: Mobile Code + Online Pills */}
            <div className="shrink-0 px-3.5 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-semibold text-zinc-100">Chat</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.04] border border-white/[0.06] px-2 py-0.5 text-[10px] text-zinc-400">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      partnerCount > 0 ? 'bg-pink-400' : 'bg-zinc-500'
                    }`}
                  />
                  {onlineMembers.length || 1} online
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {onlineMembers.length > 0 ? (
                  <span className="text-[11px] text-zinc-400 truncate max-w-[140px]">
                    {onlineMembers.map((m) => m.username).join(', ')}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleCopy(room.code, 'code')}
                    className="sm:hidden inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-zinc-300 cursor-pointer"
                  >
                    <Copy className="h-2.5 w-2.5" />
                    {room.code}
                  </button>
                )}
              </div>
            </div>

            {/* Live Chat Stream */}
            <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3 min-h-0">
              {chatError && (
                <p className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-400/25 rounded-xl p-2.5">
                  {chatError}
                </p>
              )}

              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-4 py-10 space-y-1.5">
                  <p className="text-xs font-medium text-zinc-400">
                    Quiet room for now.
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Send a message or record a voice note to start talking.
                  </p>
                </div>
              ) : (
                (() => {
                  const latestMyMessageId = [...messages]
                    .reverse()
                    .find((m) => m.sender_id === user?.id)?.id;

                  return messages.map((msg) => {
                    const isMe = msg.sender_id === user?.id;
                    const isAudio =
                      msg.message_type === 'audio' && Boolean(msg.audio_url);
                    const isLatestMine = isMe && msg.id === latestMyMessageId;

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col gap-1 ${
                          isMe ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 px-1 text-[10px] text-zinc-500">
                          {!isMe && (
                            <span className="font-medium text-zinc-400">
                              {msg.sender_name}
                            </span>
                          )}
                          <span>
                            {new Date(msg.created_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed break-words ${
                            isMe
                              ? 'bg-pink-500/90 text-white rounded-br-md shadow-[0_6px_20px_-8px_rgba(236,72,153,0.55)]'
                              : 'bg-white/[0.06] text-zinc-100 border border-white/[0.07] rounded-bl-md'
                          }`}
                        >
                          {isAudio && msg.audio_url ? (
                            <AudioMessagePlayer
                              src={msg.audio_url}
                              durationSec={msg.audio_duration_sec}
                              isMe={isMe}
                            />
                          ) : (
                            msg.body
                          )}
                        </div>

                        {isLatestMine && (
                          <span className="inline-flex items-center gap-1 px-1 text-[10px] text-zinc-500">
                            {msg.seen_at ? (
                              <>
                                <CheckCheck className="h-3 w-3 text-pink-400" />
                                <span className="text-pink-300/90">Seen</span>
                              </>
                            ) : (
                              <>
                                <Check className="h-3 w-3 text-zinc-500" />
                                <span>Sent</span>
                              </>
                            )}
                          </span>
                        )}
                      </div>
                    );
                  });
                })()
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Bottom Dock: Fixed-height Typing Slot (zero layout jump) + Unified Pill Bar */}
            <div className="shrink-0 px-3 pt-1 pb-3 border-t border-white/[0.06] bg-[#0e0e14]/60">
              {/* Fixed-height typing indicator row prevents message list jump */}
              <div className="h-6 flex items-center px-1">
                {typingPartner && (
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] border border-white/[0.06] px-2.5 py-0.5 text-[10px] text-zinc-300 animate-fade-up">
                    <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                      <span className="h-1 w-1 rounded-full bg-pink-400 animate-bounce [animation-delay:0ms]" />
                      <span className="h-1 w-1 rounded-full bg-pink-400 animate-bounce [animation-delay:150ms]" />
                      <span className="h-1 w-1 rounded-full bg-pink-400 animate-bounce [animation-delay:300ms]" />
                    </span>
                    <span>{typingPartner} is typing…</span>
                  </div>
                )}
              </div>

              {/* Unified Rounded Pill Bar (Voice Recorder OR Input + Mic + Send) */}
              {isRecording || recordedClip || uploadingVoice ? (
                <div className="flex items-center gap-1.5 rounded-2xl border border-pink-400/35 bg-[#09090d]/90 p-1.5">
                  <button
                    type="button"
                    onClick={handleCancelVoice}
                    disabled={uploadingVoice}
                    aria-label="Cancel voice note"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:text-rose-300 hover:bg-rose-500/15 disabled:opacity-45 transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>

                  <div className="flex-1 min-w-0 flex items-center justify-between gap-2 px-1.5 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          uploadingVoice
                            ? 'bg-amber-300 animate-pulse'
                            : isRecording
                            ? 'bg-pink-500 animate-pulse'
                            : 'bg-pink-400'
                        }`}
                      />
                      <span className="truncate text-zinc-200 font-medium">
                        {uploadingVoice
                          ? 'Sending…'
                          : isRecording
                          ? 'Recording'
                          : 'Voice note ready'}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-pink-300 shrink-0">
                      {formatDurationFromSeconds(recordedClip?.durationSec ?? recordingSec)} / 01:00
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleSendVoice}
                    disabled={uploadingVoice}
                    aria-label="Send voice note"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pink-500 hover:bg-pink-400 text-white disabled:opacity-45 transition-colors cursor-pointer"
                  >
                    {uploadingVoice ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleSendChat}
                  className="flex items-center gap-1.5 rounded-2xl border border-white/[0.08] bg-[#09090d]/90 p-1.5 focus-within:border-pink-500/45 transition-colors"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(event) => handleChatInputChange(event.target.value)}
                    placeholder="Message your partner…"
                    aria-label="Send chat message"
                    maxLength={500}
                    className="flex-1 min-w-0 bg-transparent pl-2.5 pr-1 py-1.5 text-[13px] text-white placeholder:text-zinc-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleStartRecording}
                    title="Record voice note (max 60s)"
                    aria-label="Record voice note"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:text-pink-300 hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    <Mic className="h-4 w-4" />
                  </button>
                  <button
                    type="submit"
                    disabled={sendingChat || !chatInput.trim()}
                    aria-label="Send message"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pink-500 hover:bg-pink-400 text-white disabled:bg-white/[0.06] disabled:text-zinc-500 transition-colors cursor-pointer"
                  >
                    {sendingChat ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                  </button>
                </form>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Draggable / Corner-Docked Native WebRTC 1-on-1 Video Call Overlay */}
      <VideoCallOverlay
        status={rtcCall.status}
        partnerName={
          rtcCall.callerName ||
          onlineMembers.find((m) => m.userId !== user?.id)?.username ||
          'Partner'
        }
        localStream={rtcCall.localStream}
        remoteStream={rtcCall.remoteStream}
        micEnabled={rtcCall.micEnabled}
        cameraEnabled={rtcCall.cameraEnabled}
        iceStateLabel={rtcCall.iceStateLabel}
        hasTurn={rtcCall.hasTurn}
        error={rtcCall.error}
        onToggleMic={rtcCall.toggleMic}
        onToggleCamera={rtcCall.toggleCamera}
        onRetryConnection={rtcCall.retryConnection}
        onEndCall={rtcCall.endCall}
        onJoinCall={rtcCall.joinCall}
        onDismissError={rtcCall.dismissError}
      />
    </div>
  );
}
