import type { VideoType } from '../types';

export interface ParsedVideo {
  type: VideoType;
  id: string;
  originalUrl: string;
  embedUrl: string;
  normalizedUrl: string;
}

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{15,}$/;

export function parseYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  try {
    const withProtocol = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const url = new URL(withProtocol);
    const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');

    if (host === 'youtu.be') {
      const candidate = url.pathname.split('/').filter(Boolean)[0] ?? '';
      return YOUTUBE_ID_REGEX.test(candidate) ? candidate : null;
    }

    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const vParam = url.searchParams.get('v');
      if (vParam && YOUTUBE_ID_REGEX.test(vParam)) {
        return vParam;
      }

      const parts = url.pathname.split('/').filter(Boolean);
      // /embed/ID, /shorts/ID, /live/ID, /v/ID
      if (parts.length >= 2 && ['embed', 'shorts', 'live', 'v'].includes(parts[0])) {
        const candidate = parts[1];
        return YOUTUBE_ID_REGEX.test(candidate) ? candidate : null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

export function parseGoogleDriveId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  try {
    const withProtocol = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const url = new URL(withProtocol);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');

    if (host !== 'drive.google.com' && host !== 'docs.google.com') {
      return null;
    }

    // /file/d/FILE_ID/view or /file/d/FILE_ID/preview
    const fileMatch = url.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (fileMatch && DRIVE_ID_REGEX.test(fileMatch[1])) {
      return fileMatch[1];
    }

    // /open?id=FILE_ID or /uc?id=FILE_ID
    const idParam = url.searchParams.get('id');
    if (idParam && DRIVE_ID_REGEX.test(idParam)) {
      return idParam;
    }
  } catch {
    return null;
  }

  return null;
}

export function parseVideoUrl(rawInput: string): {
  video: ParsedVideo | null;
  error?: string;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { video: null, error: 'Paste a YouTube or Google Drive video link.' };
  }

  const ytId = parseYouTubeId(trimmed);
  if (ytId) {
    return {
      video: {
        type: 'youtube',
        id: ytId,
        originalUrl: trimmed,
        embedUrl: `https://www.youtube.com/embed/${ytId}?enablejsapi=1&rel=0&modestbranding=1`,
        normalizedUrl: `https://www.youtube.com/watch?v=${ytId}`,
      },
    };
  }

  const driveId = parseGoogleDriveId(trimmed);
  if (driveId) {
    return {
      video: {
        type: 'drive',
        id: driveId,
        originalUrl: trimmed,
        embedUrl: `https://drive.google.com/file/d/${driveId}/preview`,
        normalizedUrl: `https://drive.google.com/file/d/${driveId}/view`,
      },
    };
  }

  return {
    video: null,
    error:
      'Enter a valid YouTube link (youtube.com/watch?v=..., youtu.be/..., or /embed/...) or a Google Drive link (drive.google.com/file/d/FILE_ID/view).',
  };
}

export function parseTimestampInput(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Support MM:SS or HH:MM:SS
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    const parts = trimmed.split(':').map(Number);
    if (parts.length === 2) {
      return parts[0] * 60 + parts[1];
    }
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }

  // Plain seconds
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed);
  }

  return null;
}

export function formatDurationFromSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}
