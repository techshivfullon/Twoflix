import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  User,
  Mail,
  Calendar,
  ShieldCheck,
  LogOut,
  Save,
  RefreshCw,
  KeyRound,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { validateUsername } from '../lib/validation';
import { Input } from '../components/Input';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { StatusBanner } from '../components/SupabaseNotice';

export function ProfilePage() {
  const { user, profile, updateUsername, refreshProfile, signOut } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [username, setUsername] = useState(
    profile?.username || user?.user_metadata?.username || ''
  );
  const [usernameError, setUsernameError] = useState('');
  const [statusMessage, setStatusMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (profile?.username) {
      setUsername(profile.username);
    }
  }, [profile?.username]);

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setStatusMessage(null);

    const check = validateUsername(username);
    setUsernameError(check.error ?? '');
    if (!check.valid) return;

    setSaving(true);
    const result = await updateUsername(username);
    setSaving(false);

    if (!result.success) {
      setStatusMessage({
        tone: 'error',
        text: result.error ?? 'Could not save your username.',
      });
      return;
    }

    setStatusMessage({
      tone: 'success',
      text: 'Your username has been saved to your private profile.',
    });
    showToast({
      variant: 'success',
      title: 'Profile updated',
      message: 'Username saved securely via Supabase RLS.',
    });
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshProfile();
    setRefreshing(false);
    showToast({ variant: 'info', title: 'Profile refreshed' });
  };

  const handleSignOut = async () => {
    const result = await signOut();
    if (result.success) {
      showToast({ variant: 'info', title: 'Signed out' });
      navigate('/');
    } else {
      showToast({ variant: 'error', title: 'Sign out failed', message: result.error });
    }
  };

  const memberSince = profile?.created_at || user?.created_at;
  const displayInitial = (
    profile?.username ||
    user?.email ||
    'T'
  )
    .slice(0, 1)
    .toUpperCase();

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <Badge tone="live" pulse>
            Owner-Only Profile
          </Badge>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#fdf6f8]">
            Your Profile
          </h1>
          <p className="text-sm text-[#b8a9c4]">
            Manage the identity stored in your private Supabase{' '}
            <code className="rounded bg-white/8 px-1.5 py-0.5 text-pink-200">
              profiles
            </code>{' '}
            row.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          loading={refreshing}
          icon={<RefreshCw className="h-3.5 w-3.5" />}
          onClick={handleRefresh}
        >
          Refresh
        </Button>
      </div>

      {/* Main Profile Card */}
      <div className="surface-glass rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5 pb-6 border-b border-white/8">
          <div className="flex h-18 w-18 items-center justify-center rounded-2xl glow-rose-btn font-display text-4xl font-bold text-white shrink-0">
            {displayInitial}
          </div>
          <div className="min-w-0 space-y-1">
            <h2 className="font-display text-3xl font-semibold text-white truncate">
              {profile?.username || user?.email?.split('@')[0] || 'Viewer'}
            </h2>
            <p className="text-sm text-[#cbbcd6] truncate">{user?.email}</p>
            <p className="text-xs text-[#9c88ab] flex items-center gap-1.5 pt-0.5">
              <Calendar className="h-3.5 w-3.5 text-pink-300" />
              Member since{' '}
              {memberSince
                ? new Date(memberSince).toLocaleDateString(undefined, {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })
                : '—'}
            </p>
          </div>
        </div>

        {!profile && (
          <StatusBanner
            tone="info"
            title="Profile row not found yet"
            message="Make sure you have run supabase/schema.sql in your Supabase SQL Editor. Saving your username below will create your owner-only row automatically once the table exists."
          />
        )}

        {statusMessage && (
          <StatusBanner tone={statusMessage.tone} message={statusMessage.text} />
        )}

        <form onSubmit={handleSave} className="space-y-5" noValidate>
          <Input
            label="Username"
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              if (usernameError) setUsernameError('');
            }}
            error={usernameError}
            hint="2–32 characters. Letters, numbers, underscores, dots, or hyphens."
            leftIcon={<User className="h-4 w-4" />}
          />

          <Input
            label="Email address"
            value={user?.email ?? ''}
            disabled
            leftIcon={<Mail className="h-4 w-4" />}
            hint="Email changes are managed securely by Supabase Auth."
            className="opacity-70 cursor-not-allowed"
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-white/8 bg-[#120b18]/75 p-4 space-y-1">
              <p className="text-[11px] uppercase tracking-[0.14em] text-[#a594b4]">
                User ID (UUID)
              </p>
              <p className="font-mono text-xs text-[#e5d9ec] break-all">
                {user?.id ?? '—'}
              </p>
            </div>
            <div className="rounded-2xl border border-emerald-400/20 bg-emerald-950/20 p-4 space-y-1">
              <p className="text-[11px] uppercase tracking-[0.14em] text-emerald-200/80 flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5" />
                Row Level Security
              </p>
              <p className="text-xs text-emerald-100/90 leading-relaxed">
                Only <code className="text-emerald-200">auth.uid() = id</code> can read or update this row.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <Button
              type="submit"
              loading={saving}
              icon={<Save className="h-4 w-4" />}
            >
              {saving ? 'Saving…' : 'Save Username'}
            </Button>

            <Link to="/reset-password">
              <Button variant="ghost" size="sm" icon={<KeyRound className="h-4 w-4" />}>
                Update Password
              </Button>
            </Link>
          </div>
        </form>
      </div>

      {/* Danger / Session Card */}
      <div className="surface-card rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="font-display text-2xl font-semibold text-white">
            Session &amp; Sign Out
          </h3>
          <p className="text-xs text-[#b4a3c2]">
            Your login persists across page refreshes until you sign out here.
          </p>
        </div>
        <Button
          variant="danger"
          icon={<LogOut className="h-4 w-4" />}
          onClick={handleSignOut}
        >
          Sign Out
        </Button>
      </div>
    </div>
  );
}
