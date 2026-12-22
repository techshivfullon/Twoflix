import type { VideoType } from '../types';

export type DetectedVideoKind = 'youtube' | 'gdrive' | 'direct' | 'hls' | 'iframe';

export interface ParsedVideo {
  type: DetectedVideoKind;
  id: string;
  originalUrl: string;
  embedUrl: string;
  normalizedUrl: string;
}

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{15,}$/;
const HLS_REGEX = /\.m3u8(\?|$|#)/i;
const DIRECT_VIDEO_REGEX = /\.(mp4|webm|ogg|ogv|mov|m4v)(\?|$|#)/i;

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

    const fileMatch = url.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (fileMatch && DRIVE_ID_REGEX.test(fileMatch[1])) {
      return fileMatch[1];
    }

    const idParam = url.searchParams.get('id');
    if (idParam && DRIVE_ID_REGEX.test(idParam)) {
      return idParam;
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Classifies any pasted video URL into one of:
 * `youtube` | `gdrive` | `direct` | `hls` | `iframe`
 */
export function detectVideoType(rawInput: string): DetectedVideoKind | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (parseYouTubeId(trimmed)) return 'youtube';
  if (parseGoogleDriveId(trimmed)) return 'gdrive';

  try {
    const withProtocol = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const url = new URL(withProtocol);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;

    const fullPathAndQuery = `${url.pathname}${url.search}${url.hash}`;
    if (HLS_REGEX.test(url.pathname) || HLS_REGEX.test(fullPathAndQuery)) {
      return 'hls';
    }
    if (DIRECT_VIDEO_REGEX.test(url.pathname)) {
      return 'direct';
    }

    // Fallback iframe requires HTTPS for security and mixed-content safety
    if (url.protocol === 'https:') {
      return 'iframe';
    }
  } catch {
    return null;
  }

  return null;
}

export function isDbLegacyVideoType(type: VideoType): boolean {
  return type === 'youtube' || type === 'drive';
}

export function toDbSafeVideoType(type: VideoType): 'youtube' | 'drive' {
  return type === 'youtube' ? 'youtube' : 'drive';
}

export function parseVideoUrl(rawInput: string): {
  video: ParsedVideo | null;
  error?: string;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      video: null,
      error: 'Paste a YouTube, Google Drive, .mp4, .m3u8, or HTTPS video link.',
    };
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
        type: 'gdrive',
        id: driveId,
        originalUrl: trimmed,
        embedUrl: `https://drive.google.com/file/d/${driveId}/preview`,
        normalizedUrl: `https://drive.google.com/file/d/${driveId}/view`,
      },
    };
  }

  // Reject dangerous or non-web schemes explicitly
  if (/^(javascript|data|file|vbscript|blob):/i.test(trimmed)) {
    return {
      video: null,
      error: 'Please enter a valid HTTPS video or webpage URL.',
    };
  }

  let url: URL;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    url = new URL(withProtocol);
  } catch {
    return {
      video: null,
      error:
        'Enter a valid YouTube, Google Drive, .mp4, .m3u8, or HTTPS video link.',
    };
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return {
      video: null,
      error: 'Only HTTP/HTTPS video URLs are supported.',
    };
  }

  const fullPathAndQuery = `${url.pathname}${url.search}${url.hash}`;

  if (HLS_REGEX.test(url.pathname) || HLS_REGEX.test(fullPathAndQuery)) {
    return {
      video: {
        type: 'hls',
        id: url.toString(),
        originalUrl: trimmed,
        embedUrl: url.toString(),
        normalizedUrl: url.toString(),
      },
    };
  }

  if (DIRECT_VIDEO_REGEX.test(url.pathname)) {
    return {
      video: {
        type: 'direct',
        id: url.toString(),
        originalUrl: trimmed,
        embedUrl: url.toString(),
        normalizedUrl: url.toString(),
      },
    };
  }

  if (url.protocol !== 'https:') {
    return {
      video: null,
      error:
        'Webpage embeds must use https:// (insecure http:// sites are blocked by browsers).',
    };
  }

  return {
    video: {
      type: 'iframe',
      id: url.toString(),
      originalUrl: trimmed,
      embedUrl: url.toString(),
      normalizedUrl: url.toString(),
    },
  };
}

export function parseTimestampInput(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    const parts = trimmed.split(':').map(Number);
    if (parts.length === 2) {
      return parts[0] * 60 + parts[1];
    }
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }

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
