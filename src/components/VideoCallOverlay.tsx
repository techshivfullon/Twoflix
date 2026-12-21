import { useEffect, useRef, useState } from 'react';
import {
  GripHorizontal,
  Heart,
  Mic,
  MicOff,
  PhoneOff,
  Video,
  VideoOff,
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
  error: string | null;
  onToggleMic: () => void;
  onToggleCamera: () => void;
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
  error,
  onToggleMic,
  onToggleCamera,
  onEndCall,
  onJoinCall,
  onDismissError,
}: VideoCallOverlayProps) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);

  // Draggable offset state (starts cleanly docked bottom-left)
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const dragStateRef = useRef<{
    dragging: boolean;
    offsetX: number;
    offsetY: number;
  }>({ dragging: false, offsetX: 0, offsetY: 0 });
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, status]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream, status]);

  // Reset position when call fully ends
  useEffect(() => {
    if (status === 'idle' && !error) {
      setPosition(null);
    }
  }, [status, error]);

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
      <div className="fixed bottom-4 left-4 z-50 w-[min(320px,calc(100vw-2rem))] surface-glass rounded-2xl border border-rose-400/35 p-3.5 shadow-[0_20px_50px_-15px_rgba(0,0,0,0.85)] animate-fade-up">
        <div className="flex items-start gap-2.5 text-xs text-rose-100">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-300 mt-0.5" />
          <p className="flex-1 leading-relaxed">{error}</p>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Dismiss error"
            className="p-0.5 text-rose-200/75 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  if (status === 'idle') return null;

  const stylePos = position
    ? { left: `${position.x}px`, top: `${position.y}px` }
    : undefined;

  const statusLabel =
    status === 'connected'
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
      className={`fixed z-50 w-[min(300px,calc(100vw-1.5rem))] sm:w-[320px] rounded-2xl overflow-hidden surface-glass border border-pink-300/25 shadow-[0_24px_60px_-16px_rgba(0,0,0,0.9),0_0_32px_-14px_rgba(244,114,182,0.4)] animate-fade-up ${
        position ? '' : 'bottom-4 left-3 sm:left-5'
      }`}
    >
      {/* Draggable Header */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="flex items-center justify-between gap-2 px-3 py-2 bg-[#140c1d]/95 border-b border-white/8 cursor-grab active:cursor-grabbing select-none touch-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal className="h-3.5 w-3.5 text-[#8f7da0] shrink-0" />
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              status === 'connected'
                ? 'bg-emerald-400'
                : status === 'incoming'
                ? 'bg-pink-400 animate-ping'
                : 'bg-amber-300 animate-pulse'
            }`}
          />
          <span className="text-[11px] font-medium text-[#f5eaf8] truncate">
            {statusLabel}
          </span>
        </div>
        <button
          type="button"
          onClick={onEndCall}
          onPointerDown={(e) => e.stopPropagation()}
          aria-label="Close video call"
          className="p-1 rounded-md text-[#9e8bac] hover:text-rose-200 hover:bg-rose-500/15 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Video Stage: Remote + Self PiP */}
      <div className="relative aspect-[16/10] w-full bg-[#09050e] overflow-hidden">
        {/* Partner Video */}
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className={`h-full w-full object-cover ${
            remoteStream && status === 'connected' ? 'block' : 'hidden'
          }`}
        />

        {(!remoteStream || status !== 'connected') && (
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
            {status === 'incoming' && (
              <button
                type="button"
                onClick={onJoinCall}
                className="mt-1 rounded-full glow-rose-btn px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                Join Call
              </button>
            )}
          </div>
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
        </div>
      )}

      {/* Clean Icon Controls */}
      {status !== 'incoming' && (
        <div className="flex items-center justify-center gap-3 px-3 py-2.5 bg-[#120a1a]/95 border-t border-white/8">
          <button
            type="button"
            onClick={onToggleMic}
            title={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
            aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
            className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors cursor-pointer ${
              micEnabled
                ? 'bg-white/8 border-white/15 text-white hover:border-pink-300/45'
                : 'bg-rose-500/25 border-rose-400/50 text-rose-200'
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
                ? 'bg-white/8 border-white/15 text-white hover:border-pink-300/45'
                : 'bg-rose-500/25 border-rose-400/50 text-rose-200'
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
            className="flex h-9 w-12 items-center justify-center rounded-full bg-rose-600 hover:bg-rose-500 text-white shadow-[0_6px_18px_-4px_rgba(225,29,72,0.75)] transition-colors cursor-pointer"
          >
            <PhoneOff className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
