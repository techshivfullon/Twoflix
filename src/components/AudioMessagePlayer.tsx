import { useEffect, useRef, useState } from 'react';
import { Play, Pause, Volume2 } from 'lucide-react';
import { formatDurationFromSeconds } from '../lib/video';

interface AudioMessagePlayerProps {
  src: string;
  durationSec?: number | null;
  isMe: boolean;
}

export function AudioMessagePlayer({
  src,
  durationSec,
  isMe,
}: AudioMessagePlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(
    typeof durationSec === 'number' && durationSec > 0 ? durationSec : 0
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onTimeUpdate = () => setCurrentTime(audio.currentTime);
    const onEnded = () => {
      setPlaying(false);
      setCurrentTime(0);
    };
    const onPause = () => setPlaying(false);
    const onPlay = () => setPlaying(true);
    const onError = () => {
      setFailed(true);
      setPlaying(false);
    };

    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('error', onError);

    return () => {
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('error', onError);
    };
  }, [src]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio || failed) return;

    if (playing) {
      audio.pause();
    } else {
      try {
        await audio.play();
      } catch {
        setFailed(true);
      }
    }
  };

  const handleSeek = (event: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * duration;
    setCurrentTime(audio.currentTime);
  };

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  if (failed) {
    return (
      <div className="flex items-center gap-2 text-[11px] opacity-85 py-0.5">
        <Volume2 className="h-3.5 w-3.5 shrink-0" />
        <span>Voice note unavailable</span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5 min-w-[185px] max-w-[240px]">
      <audio ref={audioRef} src={src} preload="metadata" className="hidden" />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95 cursor-pointer ${
          isMe
            ? 'bg-white/20 hover:bg-white/30 text-white'
            : 'bg-pink-500/25 hover:bg-pink-500/35 text-pink-100 border border-pink-300/30'
        }`}
      >
        {playing ? (
          <Pause className="h-3.5 w-3.5 fill-current" />
        ) : (
          <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
        )}
      </button>

      <div className="flex-1 min-w-0 space-y-1">
        <div
          onClick={handleSeek}
          role="slider"
          aria-label="Audio progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          className={`relative h-1.5 w-full rounded-full overflow-hidden cursor-pointer ${
            isMe ? 'bg-white/25' : 'bg-white/12'
          }`}
        >
          <div
            className={`absolute inset-y-0 left-0 rounded-full transition-[width] duration-100 ${
              isMe ? 'bg-white' : 'bg-pink-400'
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>

        <div
          className={`flex items-center justify-between text-[10px] font-mono leading-none ${
            isMe ? 'text-pink-100/90' : 'text-[#c2b2ce]'
          }`}
        >
          <span>{formatDurationFromSeconds(currentTime)}</span>
          <span>{formatDurationFromSeconds(duration)}</span>
        </div>
      </div>
    </div>
  );
}
