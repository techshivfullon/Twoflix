import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';

export interface YouTubePlayerHandle {
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getPlayerState: () => number;
}

interface YouTubeSyncPlayerProps {
  videoId: string;
  initialTimeSec?: number;
  initialPlaying?: boolean;
  onStateEvent?: (state: 'playing' | 'paused' | 'ended', currentTime: number) => void;
  onReady?: () => void;
}

interface YTPlayerInstance {
  destroy: () => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getPlayerState: () => number;
}

interface YTGlobal {
  Player: new (
    el: HTMLElement,
    opts: {
      videoId: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
  };
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiLoadPromise: Promise<YTGlobal> | null = null;

function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (typeof window !== 'undefined' && window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (apiLoadPromise) return apiLoadPromise;

  apiLoadPromise = new Promise<YTGlobal>((resolve) => {
    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (previousReady) previousReady();
      if (window.YT) resolve(window.YT);
    };

    const existingScript = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      document.head.appendChild(script);
    }
  });

  return apiLoadPromise;
}

export const YouTubeSyncPlayer = forwardRef<
  YouTubePlayerHandle,
  YouTubeSyncPlayerProps
>(({ videoId, initialTimeSec = 0, initialPlaying = false, onStateEvent, onReady }, ref) => {
  const hostElRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const readyRef = useRef(false);
  const callbacksRef = useRef({ onStateEvent, onReady });
  const initialRef = useRef({ initialTimeSec, initialPlaying });

  callbacksRef.current = { onStateEvent, onReady };

  useImperativeHandle(ref, () => ({
    play: () => {
      if (readyRef.current) playerRef.current?.playVideo();
    },
    pause: () => {
      if (readyRef.current) playerRef.current?.pauseVideo();
    },
    seekTo: (seconds: number, allowSeekAhead = true) => {
      if (readyRef.current) {
        playerRef.current?.seekTo(Math.max(0, seconds), allowSeekAhead);
      }
    },
    getCurrentTime: () => {
      if (!readyRef.current) return 0;
      try {
        return playerRef.current?.getCurrentTime() ?? 0;
      } catch {
        return 0;
      }
    },
    getPlayerState: () => {
      if (!readyRef.current) return -1;
      try {
        return playerRef.current?.getPlayerState() ?? -1;
      } catch {
        return -1;
      }
    },
  }));

  useEffect(() => {
    let cancelled = false;
    readyRef.current = false;
    const container = hostElRef.current;
    if (!container) return;

    // Fresh inner div so YT can replace it safely across videoId changes
    container.innerHTML = '';
    const mountTarget = document.createElement('div');
    mountTarget.className = 'w-full h-full';
    container.appendChild(mountTarget);

    loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !hostElRef.current) return;

      playerRef.current = new YT.Player(mountTarget, {
        videoId,
        playerVars: {
          enablejsapi: 1,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          origin: window.location.origin,
          start: Math.max(0, Math.floor(initialRef.current.initialTimeSec)),
        },
        events: {
          onReady: (event) => {
            if (cancelled) return;
            readyRef.current = true;
            if (initialRef.current.initialTimeSec > 1) {
              event.target.seekTo(initialRef.current.initialTimeSec, true);
            }
            if (initialRef.current.initialPlaying) {
              event.target.playVideo();
            }
            callbacksRef.current.onReady?.();
          },
          onStateChange: (event) => {
            if (cancelled) return;
            const time = (() => {
              try {
                return event.target.getCurrentTime() ?? 0;
              } catch {
                return 0;
              }
            })();

            if (event.data === YT.PlayerState.PLAYING) {
              callbacksRef.current.onStateEvent?.('playing', time);
            } else if (event.data === YT.PlayerState.PAUSED) {
              callbacksRef.current.onStateEvent?.('paused', time);
            } else if (event.data === YT.PlayerState.ENDED) {
              callbacksRef.current.onStateEvent?.('ended', time);
            }
          },
        },
      });
    });

    return () => {
      cancelled = true;
      readyRef.current = false;
      try {
        playerRef.current?.destroy();
      } catch {
        // Ignore cleanup errors
      }
      playerRef.current = null;
    };
  }, [videoId]);

  return (
    <div
      ref={hostElRef}
      className="w-full h-full bg-black [&>iframe]:w-full [&>iframe]:h-full [&>iframe]:border-0"
    />
  );
});

YouTubeSyncPlayer.displayName = 'YouTubeSyncPlayer';
