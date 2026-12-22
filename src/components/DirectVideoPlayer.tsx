import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import Hls from 'hls.js';
import { AlertCircle, ExternalLink, RotateCcw } from 'lucide-react';

export interface DirectVideoPlayerHandle {
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
  getCurrentTime: () => number;
  isPaused: () => boolean;
}

interface DirectVideoPlayerProps {
  src: string;
  isHls: boolean;
  initialTimeSec?: number;
  initialPlaying?: boolean;
  onSyncEvent?: (action: 'play' | 'pause' | 'seek', currentTime: number) => void;
}

export const DirectVideoPlayer = forwardRef<
  DirectVideoPlayerHandle,
  DirectVideoPlayerProps
>(({ src, isHls, initialTimeSec = 0, initialPlaying = false, onSyncEvent }, ref) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const isSyncingRef = useRef<boolean>(false);
  const syncTimerRef = useRef<number | null>(null);
  const onSyncEventRef = useRef(onSyncEvent);
  const initialRef = useRef({ initialTimeSec, initialPlaying });

  onSyncEventRef.current = onSyncEvent;

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const beginProgrammaticSync = () => {
    isSyncingRef.current = true;
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
      isSyncingRef.current = false;
      syncTimerRef.current = null;
    }, 650);
  };

  useImperativeHandle(ref, () => ({
    play: () => {
      const video = videoRef.current;
      if (!video) return;
      beginProgrammaticSync();
      video.play().catch(() => {
        // Autoplay may require user interaction on some browsers
      });
    },
    pause: () => {
      const video = videoRef.current;
      if (!video) return;
      beginProgrammaticSync();
      video.pause();
    },
    seekTo: (seconds: number) => {
      const video = videoRef.current;
      if (!video) return;
      const safe = Math.max(0, seconds);
      if (Math.abs(video.currentTime - safe) > 0.75) {
        beginProgrammaticSync();
        try {
          video.currentTime = safe;
        } catch {
          // Ignore seek before metadata loaded
        }
      }
    },
    getCurrentTime: () => videoRef.current?.currentTime ?? 0,
    isPaused: () => videoRef.current?.paused ?? true,
  }));

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    setErrorMessage(null);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const applyInitialState = () => {
      if (initialRef.current.initialTimeSec > 1) {
        beginProgrammaticSync();
        try {
          video.currentTime = initialRef.current.initialTimeSec;
        } catch {
          // ignore
        }
      }
      if (initialRef.current.initialPlaying) {
        beginProgrammaticSync();
        video.play().catch(() => {});
      }
    };

    if (isHls) {
      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
        });
        hlsRef.current = hls;

        hls.loadSource(src);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          setErrorMessage(null);
          applyInitialState();
        });

        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) return;
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            setErrorMessage(
              'Unable to load this .m3u8 stream (network error, CORS restriction, or expired link).'
            );
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
          } else {
            setErrorMessage(
              'This HLS stream could not be played in your browser. Try a different link or open it directly.'
            );
          }
        });
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        // Native HLS support (Safari / iOS)
        video.src = src;
        video.addEventListener('loadedmetadata', applyInitialState, { once: true });
      } else {
        setErrorMessage(
          'Your browser does not support HLS (.m3u8) streaming playback.'
        );
      }
    } else {
      video.src = src;
      video.addEventListener('loadedmetadata', applyInitialState, { once: true });
    }

    return () => {
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [src, isHls, reloadNonce]);

  const handlePlay = () => {
    if (isSyncingRef.current) return;
    onSyncEventRef.current?.('play', videoRef.current?.currentTime ?? 0);
  };

  const handlePause = () => {
    if (isSyncingRef.current) return;
    onSyncEventRef.current?.('pause', videoRef.current?.currentTime ?? 0);
  };

  const handleSeeked = () => {
    if (isSyncingRef.current) return;
    onSyncEventRef.current?.('seek', videoRef.current?.currentTime ?? 0);
  };

  const handleError = () => {
    if (!isHls || !Hls.isSupported()) {
      setErrorMessage(
        'Could not load this video file. The link may have expired, use an unsupported format, or block cross-origin playback (CORS).'
      );
    }
  };

  if (errorMessage) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center text-center px-6 py-10 bg-[#09090d] gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-500/15 border border-rose-400/30 text-rose-300">
          <AlertCircle className="h-5 w-5" />
        </div>
        <div className="space-y-1 max-w-md">
          <h3 className="font-display text-2xl font-semibold text-white">
            Video failed to load
          </h3>
          <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
            {errorMessage}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] px-3.5 py-2 text-xs font-medium text-white transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retry
          </button>
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-pink-400/30 bg-pink-500/10 hover:bg-pink-500/20 px-3.5 py-2 text-xs font-medium text-pink-200 transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open Link
          </a>
        </div>
      </div>
    );
  }

  return (
    <video
      ref={videoRef}
      controls
      playsInline
      preload="metadata"
      onPlay={handlePlay}
      onPause={handlePause}
      onSeeked={handleSeeked}
      onError={handleError}
      className="w-full h-full bg-black object-contain focus:outline-none"
    />
  );
});

DirectVideoPlayer.displayName = 'DirectVideoPlayer';
