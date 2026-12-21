import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function cleanEnvValue(value: string | undefined): string {
  if (!value) return '';
  // Trim whitespace and accidental surrounding quotes pasted in hosting dashboards
  let cleaned = value.trim().replace(/^["']|["']$/g, '').trim();
  // Unwrap accidental Markdown links like [https://...](https://...)
  const markdownLinkMatch = cleaned.match(/^\[[^\]]*\]\((https?:\/\/[^)\s]+)\)$/i);
  if (markdownLinkMatch) {
    cleaned = markdownLinkMatch[1].trim();
  }
  return cleaned;
}

const rawUrl = cleanEnvValue(import.meta.env.VITE_SUPABASE_URL);
const rawAnonKey = cleanEnvValue(import.meta.env.VITE_SUPABASE_ANON_KEY);
const rawPublishableKey = cleanEnvValue(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
const resolvedKey = rawAnonKey || rawPublishableKey;

function isPlaceholderValue(value: string): boolean {
  if (!value) return true;
  const lowered = value.toLowerCase();
  return (
    lowered.includes('your-project-ref') ||
    lowered.includes('your-supabase-anon-key') ||
    lowered.includes('your_supabase') ||
    lowered === 'placeholder'
  );
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const urlMissing = !rawUrl;
const urlIsPlaceholder = !urlMissing && isPlaceholderValue(rawUrl);
const urlInvalid = !urlMissing && !urlIsPlaceholder && !isValidHttpUrl(rawUrl);

const keyMissing = !resolvedKey;
const keyIsPlaceholder = !keyMissing && isPlaceholderValue(resolvedKey);

export const isSupabaseConfigured: boolean =
  !urlMissing &&
  !urlIsPlaceholder &&
  !urlInvalid &&
  !keyMissing &&
  !keyIsPlaceholder;

if (!isSupabaseConfigured && typeof window !== 'undefined') {
  console.warn('[TwoFlix Supabase Diagnostics]', {
    VITE_SUPABASE_URL: urlMissing
      ? 'missing'
      : urlIsPlaceholder
      ? 'placeholder'
      : urlInvalid
      ? 'invalid-url'
      : 'ok',
    VITE_SUPABASE_ANON_KEY: rawAnonKey
      ? isPlaceholderValue(rawAnonKey)
        ? 'placeholder'
        : 'present'
      : 'missing',
    VITE_SUPABASE_PUBLISHABLE_KEY: rawPublishableKey
      ? isPlaceholderValue(rawPublishableKey)
        ? 'placeholder'
        : 'present'
      : 'missing',
    hint: 'On Vercel, VITE_* variables must be set for Production and require a new deployment to take effect.',
  });
}

export const supabaseConfigReason: string | null = isSupabaseConfigured
  ? null
  : 'Supabase authentication is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY) to your environment variables, then redeploy or restart the dev server.';

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawUrl, resolvedKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null;
