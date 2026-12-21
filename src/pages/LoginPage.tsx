import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Mail, Lock, ArrowRight, Heart } from 'lucide-react';
import { Input } from '../components/Input';
import { Button } from '../components/Button';
import { SupabaseNotice, StatusBanner } from '../components/SupabaseNotice';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { validateEmail } from '../lib/validation';

export function LoginPage() {
  const { signIn, signInWithGoogle, isConfigured } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const nextParam = searchParams.get('next');
  const safeNext = nextParam && nextParam.startsWith('/') ? nextParam : '/dashboard';
  const authRequired = searchParams.get('reason') === 'auth-required';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError('');

    const emailCheck = validateEmail(email);
    const pwErr = password ? '' : 'Please enter your password.';
    setEmailError(emailCheck.error ?? '');
    setPasswordError(pwErr);

    if (!emailCheck.valid || pwErr) return;

    setSubmitting(true);
    const result = await signIn({ email, password });
    setSubmitting(false);

    if (!result.success) {
      setFormError(result.error ?? 'Unable to sign in. Please try again.');
      return;
    }

    showToast({
      variant: 'success',
      title: 'Welcome back',
      message: 'Your private cinema space is ready.',
    });
    navigate(safeNext, { replace: true });
  };

  const handleGoogleSignIn = async () => {
    setFormError('');
    setGoogleLoading(true);
    const result = await signInWithGoogle(safeNext);
    setGoogleLoading(false);

    if (!result.success) {
      setFormError(result.error ?? 'Google Sign-In is not available right now.');
      showToast({
        variant: 'error',
        title: 'Google Sign-In unavailable',
        message: result.error,
      });
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 sm:px-6 py-14 sm:py-20">
      <div className="text-center mb-8 animate-fade-up">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl glow-rose-btn text-white">
          <Heart className="h-5 w-5 fill-current" />
        </div>
        <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#fdf6f8]">
          Welcome back
        </h1>
        <p className="mt-2 text-sm text-[#b8a9c4]">
          Sign in to open your watchlist, profile, and private screening rooms.
        </p>
      </div>

      <div className="surface-glass rounded-3xl p-6 sm:p-8 space-y-5 shadow-[0_28px_70px_-20px_rgba(0,0,0,0.85)] animate-fade-up">
        <SupabaseNotice compact />

        {authRequired && (
          <StatusBanner
            tone="info"
            title="Sign in to continue"
            message="That page is protected. Once you sign in, we'll take you right back."
          />
        )}

        {formError && <StatusBanner tone="error" message={formError} />}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <Input
            label="Email address"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (emailError) setEmailError('');
            }}
            error={emailError}
            leftIcon={<Mail className="h-4 w-4" />}
          />

          <div className="space-y-1.5">
            <Input
              label="Password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (passwordError) setPasswordError('');
              }}
              error={passwordError}
              leftIcon={<Lock className="h-4 w-4" />}
              allowPasswordToggle
            />
            <div className="flex justify-end">
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-pink-300 hover:text-pink-100 transition-colors"
              >
                Forgot password?
              </Link>
            </div>
          </div>

          <Button
            type="submit"
            fullWidth
            size="lg"
            loading={submitting}
            icon={<ArrowRight className="h-4 w-4" />}
          >
            {submitting ? 'Signing in…' : 'Sign In'}
          </Button>
        </form>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-white/10" />
          <span className="mx-3 text-[11px] uppercase tracking-[0.14em] text-[#8f7da0]">
            or
          </span>
          <div className="flex-grow border-t border-white/10" />
        </div>

        <Button
          variant="secondary"
          fullWidth
          loading={googleLoading}
          onClick={handleGoogleSignIn}
          icon={
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3.2 14.7 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
              />
            </svg>
          }
        >
          Continue with Google
        </Button>
        {!isConfigured && (
          <p className="text-[11px] text-center text-[#9b87aa]">
            Google OAuth is only active after Supabase &amp; Google provider keys are configured.
          </p>
        )}

        <p className="text-center text-sm text-[#b8a9c4] pt-2">
          New to TwoFlix?{' '}
          <Link
            to="/signup"
            className="font-semibold text-pink-200 hover:text-white underline decoration-pink-300/40 underline-offset-4 transition-colors"
          >
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
