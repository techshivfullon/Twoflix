import { useEffect, useRef, useState } from 'react';
import {
  GripHorizontal,
  Heart,
  Mic,
  MicOff,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
  Volume2,
  X,
  AlertCircle,
} from 'lucide-react';
import type { CallStatus } from '../hooks/useWebRTCCall';

interface VideoCallOverlayProps {
  status: CallStatus;
  partnerName: string;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  micEnabled: boolean;
  cameraEnabled: boolean;
  iceStateLabel: string;
  hasTurn: boolean;
  error: string | null;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onRetryConnection: () => void;
  onEndCall: () => void;
  onJoinCall: () => void;
  onDismissError: () => void;
}

export function VideoCallOverlay({
  status,
  partnerName,
  localStream,
  remoteStream,
  micEnabled,
  cameraEnabled,
  iceStateLabel,
  hasTurn,
  error,
  onToggleMic,
  onToggleCamera,
  onRetryConnection,
  onEndCall,
  onJoinCall,
  onDismissError,
}: VideoCallOverlayProps) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);

  const [audioBlocked, setAudioBlocked] = useState(false);
  const [hasVideoFrame, setHasVideoFrame] = useState(false);
  const [stalled, setStalled] = useState(false);

  // Draggable offset state (starts cleanly docked bottom-left)
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const dragStateRef = useRef<{
    dragging: boolean;
    offsetX: number;
    offsetY: number;
  }>({ dragging: false, offsetX: 0, offsetY: 0 });
  const cardRef = useRef<HTMLDivElement | null>(null);

  // Attach and explicitly play local preview
  useEffect(() => {
    const el = localVideoRef.current;
    if (!el) return;
    if (el.srcObject !== localStream) {
      el.srcObject = localStream;
    }
    if (localStream) {
      el.play().catch(() => {
        // Ignore harmless autoplay warning on muted preview
      });
    }
  }, [localStream, status, cameraEnabled]);

  // Attach and explicitly play remote stream (falling back to muted play so video ALWAYS appears)
  useEffect(() => {
    const el = remoteVideoRef.current;
    if (!el) return;

    if (!remoteStream) {
      el.srcObject = null;
      setHasVideoFrame(false);
      setAudioBlocked(false);
      return;
    }

    if (el.srcObject !== remoteStream) {
      el.srcObject = remoteStream;
    }

    const attemptPlay = async () => {
      try {
        el.muted = false;
        await el.play();
        setAudioBlocked(false);
      } catch {
        // Browser blocked unmuted autoplay — start muted so partner video still shows immediately
        try {
          el.muted = true;
          await el.play();
          setAudioBlocked(true);
        } catch {
          // Will retry on next user interaction / loadeddata
        }
      }
    };

    attemptPlay();
  }, [remoteStream, status]);

  // Show Retry button cleanly if connecting drags on > 8 seconds
  useEffect(() => {
    if (status === 'connecting') {
      setStalled(false);
      const timer = window.setTimeout(() => setStalled(true), 8000);
      return () => window.clearTimeout(timer);
    }
    setStalled(false);
  }, [status]);

  // Reset position when call fully ends
  useEffect(() => {
    if (status === 'idle' && !error) {
      setPosition(null);
      setAudioBlocked(false);
      setHasVideoFrame(false);
    }
  }, [status, error]);

  const handleEnableSound = async () => {
    const el = remoteVideoRef.current;
    if (!el) return;
    try {
      el.muted = false;
      await el.play();
      setAudioBlocked(false);
    } catch {
      // ignore
    }
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const card = cardRef.current;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    dragStateRef.current = {
      dragging: true,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.dragging || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const maxX = Math.max(8, window.innerWidth - rect.width - 8);
    const maxY = Math.max(8, window.innerHeight - rect.height - 8);
    const nextX = Math.min(maxX, Math.max(8, event.clientX - dragStateRef.current.offsetX));
    const nextY = Math.min(maxY, Math.max(8, event.clientY - dragStateRef.current.offsetY));
    setPosition({ x: nextX, y: nextY });
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    dragStateRef.current.dragging = false;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  };

  // Show lightweight error toast card if idle with a media permission error
  if (status === 'idle' && error) {
    return (
      <div className="fixed top-[132px] left-4 z-50 w-[min(320px,calc(100vw-2rem))] rounded-2xl bg-[#111118]/92 backdrop-blur-xl border border-rose-400/30 p-3.5 shadow-[0_24px_50px_-15px_rgba(0,0,0,0.85)] animate-fade-up">
        <div className="flex items-start gap-2.5 text-xs text-rose-100">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-300 mt-0.5" />
          <p className="flex-1 leading-relaxed">{error}</p>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Dismiss error"
            className="p-0.5 text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  if (status === 'idle') return null;

  const remoteHasVideoTrack = Boolean(
    remoteStream && remoteStream.getVideoTracks().some((t) => t.readyState === 'live')
  );
  const showRemoteVideo = Boolean(
    remoteStream && (remoteHasVideoTrack || hasVideoFrame || status === 'connected')
  );

  const stylePos = position
    ? { left: `${position.x}px`, top: `${position.y}px` }
    : undefined;

  const statusLabel =
    showRemoteVideo && status === 'connected'
      ? partnerName
      : status === 'incoming'
      ? `${partnerName} is calling…`
      : status === 'calling'
      ? 'Waiting for partner…'
      : 'Connecting…';

  return (
    <div
      ref={cardRef}
      style={stylePos}
      className={`fixed z-50 w-[min(288px,calc(100vw-1.5rem))] sm:w-[308px] rounded-2xl overflow-hidden bg-[#111118]/92 backdrop-blur-xl border border-white/[0.08] shadow-[0_24px_60px_-16px_rgba(0,0,0,0.92)] animate-fade-up ${
        position ? '' : 'top-[132px] left-3 sm:left-5'
      }`}
    >
      {/* Draggable Header */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="flex items-center justify-between gap-2 px-3 py-2 bg-white/[0.03] border-b border-white/[0.07] cursor-grab active:cursor-grabbing select-none touch-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              status === 'connected'
                ? 'bg-emerald-400'
                : status === 'incoming'
                ? 'bg-pink-400 animate-ping'
                : 'bg-amber-300 animate-pulse'
            }`}
          />
          <span className="text-[11px] font-medium text-zinc-100 truncate">
            {statusLabel}
          </span>
        </div>
        <button
          type="button"
          onClick={onEndCall}
          onPointerDown={(e) => e.stopPropagation()}
          aria-label="Close video call"
          className="p-1 rounded-md text-zinc-400 hover:text-rose-200 hover:bg-rose-500/15 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Video Stage: Remote + Self PiP */}
      <div className="relative aspect-[16/10] w-full bg-[#09090d] overflow-hidden">
        {/* Partner Video — always mounted so srcObject & autoplay attach cleanly */}
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          onLoadedData={() => setHasVideoFrame(true)}
          onPlaying={() => setHasVideoFrame(true)}
          className={`h-full w-full object-cover transition-opacity duration-300 ${
            showRemoteVideo ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        />

        {!showRemoteVideo && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center bg-gradient-to-br from-[#1f122b] via-[#130b1a] to-[#0a060e]">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-pink-500/15 border border-pink-300/30 text-pink-300">
              <Heart
                className={`h-5 w-5 fill-current ${
                  status === 'incoming' || status === 'calling' ? 'animate-pulse' : ''
                }`}
              />
            </div>
            <p className="text-xs font-medium text-[#efe4f5]">
              {status === 'incoming'
                ? `${partnerName} invited you to a video call`
                : status === 'calling'
                ? 'Waiting for partner to join…'
                : 'Establishing encrypted connection…'}
            </p>
            {status === 'connecting' && (
              <p className="text-[10px] font-mono text-[#a996b8]">
                ICE: {iceStateLabel} · {hasTurn ? 'STUN + TURN' : 'STUN only'}
              </p>
            )}
            {status === 'incoming' && (
              <button
                type="button"
                onClick={onJoinCall}
                className="mt-1 rounded-full glow-rose-btn px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                Join Call
              </button>
            )}
            {stalled && status === 'connecting' && (
              <button
                type="button"
                onClick={onRetryConnection}
                className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-pink-300/35 bg-pink-500/15 hover:bg-pink-500/25 px-3 py-1 text-[11px] font-medium text-pink-100 cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                Retry Connection
              </button>
            )}
          </div>
        )}

        {/* Tap to enable sound if browser paused unmuted autoplay */}
        {showRemoteVideo && audioBlocked && (
          <button
            type="button"
            onClick={handleEnableSound}
            className="absolute top-2 left-2 inline-flex items-center gap-1.5 rounded-full bg-[#09060b]/85 border border-pink-300/40 px-2.5 py-1 text-[10px] font-medium text-pink-100 backdrop-blur-md cursor-pointer"
          >
            <Volume2 className="h-3 w-3 text-pink-300" />
            Tap for sound
          </button>
        )}

        {/* Small Self-Preview PiP */}
        {status !== 'incoming' && (
          <div className="absolute bottom-2 right-2 w-[82px] aspect-[4/3] rounded-xl overflow-hidden border border-pink-200/30 bg-[#120b18] shadow-lg">
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full object-cover scale-x-[-1] ${
                localStream && cameraEnabled ? 'block' : 'hidden'
              }`}
            />
            {(!localStream || !cameraEnabled) && (
              <div className="flex h-full w-full items-center justify-center bg-[#180f22] text-[#a594b4]">
                <VideoOff className="h-3.5 w-3.5" />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Inline media / connection error */}
      {error && (
        <div className="px-3 py-2 bg-rose-950/50 border-t border-rose-400/25 flex items-start gap-2 text-[11px] text-rose-100">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-300 mt-0.5" />
          <span className="flex-1 leading-snug">{error}</span>
          {(iceStateLabel === 'failed' || status === 'connecting') && (
            <button
              type="button"
              onClick={onRetryConnection}
              className="shrink-0 underline text-pink-200 hover:text-white cursor-pointer"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Clean Circular Icon Controls */}
      {status !== 'incoming' && (
        <div className="flex items-center justify-center gap-3 px-3 py-2.5 bg-[#09090d]/85 border-t border-white/[0.07]">
          <button
            type="button"
            onClick={onToggleMic}
            title={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
            aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
            className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors cursor-pointer ${
              micEnabled
                ? 'bg-white/[0.06] border-white/[0.1] text-zinc-100 hover:bg-white/[0.12]'
                : 'bg-rose-500/20 border-rose-400/40 text-rose-200'
            }`}
          >
            {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleCamera}
            title={cameraEnabled ? 'Turn camera off' : 'Turn camera on'}
            aria-label={cameraEnabled ? 'Turn camera off' : 'Turn camera on'}
            className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors cursor-pointer ${
              cameraEnabled
                ? 'bg-white/[0.06] border-white/[0.1] text-zinc-100 hover:bg-white/[0.12]'
                : 'bg-rose-500/20 border-rose-400/40 text-rose-200'
            }`}
          >
            {cameraEnabled ? (
              <Video className="h-4 w-4" />
            ) : (
              <VideoOff className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={onEndCall}
            title="End call"
            aria-label="End call"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-rose-600 hover:bg-rose-500 text-white shadow-[0_6px_18px_-4px_rgba(225,29,72,0.75)] transition-colors cursor-pointer"
          >
            <PhoneOff className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
