import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import {
  isSupabaseConfigured,
  supabase,
  supabaseConfigReason,
} from '../lib/supabase';
import type { UserProfile } from '../types';

export interface AuthActionResult {
  success: boolean;
  error?: string;
  needsEmailConfirmation?: boolean;
  message?: string;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  loading: boolean;
  isConfigured: boolean;
  configReason: string | null;
  isRecoveryMode: boolean;
  signUp: (params: {
    email: string;
    password: string;
    username: string;
  }) => Promise<AuthActionResult>;
  signIn: (params: {
    email: string;
    password: string;
  }) => Promise<AuthActionResult>;
  signInWithGoogle: (redirectNext?: string) => Promise<AuthActionResult>;
  signOut: () => Promise<AuthActionResult>;
  requestPasswordReset: (email: string) => Promise<AuthActionResult>;
  updatePassword: (newPassword: string) => Promise<AuthActionResult>;
  updateUsername: (username: string) => Promise<AuthActionResult>;
  refreshProfile: () => Promise<void>;
  clearRecoveryMode: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function mapAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Invalid email or password. Please double-check your credentials and try again.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Your email address has not been confirmed yet. Please check your inbox for the verification link before signing in.';
  }
  if (lower.includes('user already registered')) {
    return 'An account with this email already exists. Try signing in or resetting your password.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Too many attempts. Please wait a minute and try again.';
  }
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return 'Google Sign-In is not enabled in your Supabase project yet. Enable the Google provider under Authentication → Providers, or sign in with email and password.';
  }
  if (lower.includes('weak password') || lower.includes('password should be')) {
    return message;
  }
  return message;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [isRecoveryMode, setIsRecoveryMode] = useState<boolean>(false);

  const loadProfile = useCallback(async (activeUser: User | null) => {
    if (!supabase || !activeUser) {
      setProfile(null);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, email, username, created_at')
        .eq('id', activeUser.id)
        .maybeSingle();

      if (error) {
        // Table might not be created yet; keep profile null and surface honestly on /profile
        console.warn('Could not load profile from profiles table:', error.message);
        setProfile(null);
        return;
      }

      if (data) {
        setProfile(data as UserProfile);
        return;
      }

      // If row doesn't exist yet (e.g. schema applied after signup), attempt owner-only insert
      const metadataUsername =
        typeof activeUser.user_metadata?.username === 'string' &&
        activeUser.user_metadata.username.trim().length >= 2
          ? activeUser.user_metadata.username.trim()
          : (activeUser.email?.split('@')[0] ?? 'viewer').slice(0, 24);

      const { data: inserted, error: insertError } = await supabase
        .from('profiles')
        .insert({
          id: activeUser.id,
          email: activeUser.email ?? '',
          username: metadataUsername,
        })
        .select('id, email, username, created_at')
        .single();

      if (!insertError && inserted) {
        setProfile(inserted as UserProfile);
      } else {
        setProfile(null);
      }
    } catch (err) {
      console.warn('Profile fetch error:', err);
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let isMounted = true;

    // Detect recovery hash before async init resolves
    if (typeof window !== 'undefined' && window.location.hash.includes('type=recovery')) {
      setIsRecoveryMode(true);
    }

    supabase.auth
      .getSession()
      .then(async ({ data, error }) => {
        if (!isMounted) return;
        if (error) {
          console.warn('Error retrieving session:', error.message);
        }
        const currentSession = data.session ?? null;
        setSession(currentSession);
        setUser(currentSession?.user ?? null);
        if (currentSession?.user) {
          await loadProfile(currentSession.user);
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange(
      async (event, nextSession) => {
        if (!isMounted) return;
        setSession(nextSession);
        setUser(nextSession?.user ?? null);

        if (event === 'PASSWORD_RECOVERY') {
          setIsRecoveryMode(true);
        } else if (event === 'SIGNED_OUT') {
          setIsRecoveryMode(false);
          setProfile(null);
        }

        if (nextSession?.user) {
          await loadProfile(nextSession.user);
        } else {
          setProfile(null);
        }
        setLoading(false);
      }
    );

    return () => {
      isMounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signUp = useCallback(
    async ({
      email,
      password,
      username,
    }: {
      email: string;
      password: string;
      username: string;
    }): Promise<AuthActionResult> => {
      if (!supabase) {
        return {
          success: false,
          error:
            supabaseConfigReason ??
            'Supabase is not configured. Add your environment variables to create real accounts.',
        };
      }

      const trimmedEmail = email.trim().toLowerCase();
      const trimmedUsername = username.trim();
      const redirectUrl = `${window.location.origin}/login`;

      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: redirectUrl,
          data: {
            username: trimmedUsername,
          },
        },
      });

      if (error) {
        return { success: false, error: mapAuthError(error.message) };
      }

      // Supabase returns an empty identities array if the email already exists (when email enumeration protection is on)
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return {
          success: false,
          error:
            'An account with this email is already registered. Try signing in or using Forgot Password.',
        };
      }

      // If no session was returned, email confirmation is required — do NOT fake login
      if (!data.session) {
        return {
          success: true,
          needsEmailConfirmation: true,
          message: `Account created for ${trimmedEmail}. Please check your inbox and click the confirmation link before signing in.`,
        };
      }

      // Session exists immediately (email confirmation disabled in Supabase)
      await loadProfile(data.session.user);
      return {
        success: true,
        needsEmailConfirmation: false,
        message: 'Welcome to TwoFlix! Your account is ready.',
      };
    },
    [loadProfile]
  );

  const signIn = useCallback(
    async ({
      email,
      password,
    }: {
      email: string;
      password: string;
    }): Promise<AuthActionResult> => {
      if (!supabase) {
        return {
          success: false,
          error:
            supabaseConfigReason ??
            'Supabase is not configured. Add your environment variables before signing in.',
        };
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) {
        return { success: false, error: mapAuthError(error.message) };
      }

      if (!data.session || !data.user) {
        return {
          success: false,
          error: 'Sign-in did not return an active session. Please try again.',
        };
      }

      await loadProfile(data.user);
      return {
        success: true,
        message: 'Signed in successfully.',
      };
    },
    [loadProfile]
  );

  const signInWithGoogle = useCallback(
    async (redirectNext = '/dashboard'): Promise<AuthActionResult> => {
      if (!supabase) {
        return {
          success: false,
          error:
            'Google Sign-In requires Supabase keys and Google OAuth configured in your Supabase project. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env first.',
        };
      }

      const safeNext = redirectNext.startsWith('/') ? redirectNext : '/dashboard';
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}${safeNext}`,
        },
      });

      if (error) {
        return { success: false, error: mapAuthError(error.message) };
      }

      return { success: true };
    },
    []
  );

  const signOut = useCallback(async (): Promise<AuthActionResult> => {
    if (!supabase) {
      setSession(null);
      setUser(null);
      setProfile(null);
      return {
        success: false,
        error: 'Supabase is not configured.',
      };
    }

    const { error } = await supabase.auth.signOut();
    if (error) {
      return { success: false, error: mapAuthError(error.message) };
    }

    setSession(null);
    setUser(null);
    setProfile(null);
    setIsRecoveryMode(false);
    return { success: true, message: 'You have been signed out.' };
  }, []);

  const requestPasswordReset = useCallback(async (email: string): Promise<AuthActionResult> => {
    if (!supabase) {
      return {
        success: false,
        error:
          supabaseConfigReason ??
          'Supabase is not configured. Password reset emails require a live Supabase project.',
      };
    }

    const redirectTo = `${window.location.origin}/reset-password`;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo,
    });

    if (error) {
      return { success: false, error: mapAuthError(error.message) };
    }

    return {
      success: true,
      message:
        'If an account exists for that email address, we have sent a password reset link. Check your inbox and spam folder.',
    };
  }, []);

  const updatePassword = useCallback(async (newPassword: string): Promise<AuthActionResult> => {
    if (!supabase) {
      return {
        success: false,
        error:
          supabaseConfigReason ??
          'Supabase is not configured. Password updates require a live Supabase project.',
      };
    }

    const { data, error } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (error) {
      return { success: false, error: mapAuthError(error.message) };
    }

    if (!data.user) {
      return {
        success: false,
        error: 'Your recovery session may have expired. Please request a new reset link.',
      };
    }

    setIsRecoveryMode(false);
    return {
      success: true,
      message: 'Your password has been updated securely.',
    };
  }, []);

  const updateUsername = useCallback(
    async (nextUsername: string): Promise<AuthActionResult> => {
      if (!supabase || !user) {
        return {
          success: false,
          error: 'You must be signed in to update your profile.',
        };
      }

      const trimmed = nextUsername.trim();
      const { data, error } = await supabase
        .from('profiles')
        .upsert(
          {
            id: user.id,
            email: user.email ?? '',
            username: trimmed,
          },
          { onConflict: 'id' }
        )
        .select('id, email, username, created_at')
        .single();

      if (error) {
        if (error.message.toLowerCase().includes('duplicate') || error.code === '23505') {
          return {
            success: false,
            error: 'That username is already taken. Please try a different one.',
          };
        }
        return { success: false, error: error.message };
      }

      setProfile(data as UserProfile);
      // Also mirror username into auth metadata so future fallbacks match
      await supabase.auth.updateUser({ data: { username: trimmed } });
      return {
        success: true,
        message: 'Profile username updated.',
      };
    },
    [user]
  );

  const refreshProfile = useCallback(async () => {
    await loadProfile(user);
  }, [loadProfile, user]);

  const clearRecoveryMode = useCallback(() => {
    setIsRecoveryMode(false);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      profile,
      loading,
      isConfigured: isSupabaseConfigured,
      configReason: supabaseConfigReason,
      isRecoveryMode,
      signUp,
      signIn,
      signInWithGoogle,
      signOut,
      requestPasswordReset,
      updatePassword,
      updateUsername,
      refreshProfile,
      clearRecoveryMode,
    }),
    [
      user,
      session,
      profile,
      loading,
      isRecoveryMode,
      signUp,
      signIn,
      signInWithGoogle,
      signOut,
      requestPasswordReset,
      updatePassword,
      updateUsername,
      refreshProfile,
      clearRecoveryMode,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
