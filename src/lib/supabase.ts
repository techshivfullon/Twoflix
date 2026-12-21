import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const rawUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const rawAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';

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

export const isSupabaseConfigured: boolean =
  !isPlaceholderValue(rawUrl) &&
  !isPlaceholderValue(rawAnonKey) &&
  isValidHttpUrl(rawUrl);

export const supabaseConfigReason: string | null = isSupabaseConfigured
  ? null
  : 'Supabase authentication is not configured yet. Copy .env.example to .env and add your VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, then restart the dev server.';

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawUrl, rawAnonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null;
