import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Lock, User, ArrowRight, MailCheck, Heart } from 'lucide-react';
import { Input } from '../components/Input';
import { Button } from '../components/Button';
import { SupabaseNotice, StatusBanner } from '../components/SupabaseNotice';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  getPasswordStrength,
  validateEmail,
  validatePassword,
  validatePasswordConfirm,
  validateUsername,
} from '../lib/validation';

export function SignupPage() {
  const { signUp } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [errors, setErrors] = useState<{
    username?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});
  const [formError, setFormError] = useState('');
  const [confirmationMessage, setConfirmationMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const strength = getPasswordStrength(password);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    setConfirmationMessage('');

    const u = validateUsername(username);
    const e = validateEmail(email);
    const p = validatePassword(password);
    const c = validatePasswordConfirm(password, confirmPassword);

    const nextErrors = {
      username: u.error,
      email: e.error,
      password: p.error,
      confirmPassword: c.error,
    };
    setErrors(nextErrors);

    if (!u.valid || !e.valid || !p.valid || !c.valid) return;

    setSubmitting(true);
    const result = await signUp({ username, email, password });
    setSubmitting(false);

    if (!result.success) {
      setFormError(result.error ?? 'Could not create your account. Please try again.');
      return;
    }

    if (result.needsEmailConfirmation) {
      setConfirmationMessage(
        result.message ??
          'Please check your email inbox and confirm your address before signing in.'
      );
      showToast({
        variant: 'info',
        title: 'Check your email',
        message: 'Confirmation link sent. Confirm before logging in.',
      });
      return;
    }

    showToast({
      variant: 'success',
      title: 'Account created',
      message: result.message ?? 'Welcome to TwoFlix!',
    });
    navigate('/dashboard', { replace: true });
  };

  return (
    <div className="mx-auto max-w-md px-4 sm:px-6 py-14 sm:py-20">
      <div className="text-center mb-8 animate-fade-up">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl glow-rose-btn text-white">
          <Heart className="h-5 w-5 fill-current" />
        </div>
        <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#fdf6f8]">
          Save your seats
        </h1>
        <p className="mt-2 text-sm text-[#b8a9c4]">
          Create your TwoFlix account to host private nights and manage your profile.
        </p>
      </div>

      <div className="surface-glass rounded-3xl p-6 sm:p-8 space-y-5 shadow-[0_28px_70px_-20px_rgba(0,0,0,0.85)] animate-fade-up">
        <SupabaseNotice compact />

        {confirmationMessage ? (
          <div className="space-y-5 py-2 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300">
              <MailCheck className="h-7 w-7" />
            </div>
            <div className="space-y-2">
              <h2 className="font-display text-3xl font-semibold text-white">
                Confirm your email
              </h2>
              <p className="text-sm text-[#cbbcd6] leading-relaxed">
                {confirmationMessage}
              </p>
              <p className="text-xs text-[#9b87aa]">
                You are not signed in yet. Once you click the verification link in your inbox, return here to log in.
              </p>
            </div>
            <Link to="/login" className="block">
              <Button fullWidth size="lg" icon={<ArrowRight className="h-4 w-4" />}>
                Go to Sign In
              </Button>
            </Link>
          </div>
        ) : (
          <>
            {formError && <StatusBanner tone="error" message={formError} />}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <Input
                label="Username"
                type="text"
                autoComplete="username"
                placeholder="e.g. maya_k"
                value={username}
                onChange={(event) => {
                  setUsername(event.target.value);
                  if (errors.username) {
                    setErrors((prev) => ({ ...prev, username: undefined }));
                  }
                }}
                error={errors.username}
                hint="2–32 characters. Shown inside your profile and rooms."
                leftIcon={<User className="h-4 w-4" />}
              />

              <Input
                label="Email address"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (errors.email) {
                    setErrors((prev) => ({ ...prev, email: undefined }));
                  }
                }}
                error={errors.email}
                leftIcon={<Mail className="h-4 w-4" />}
              />

              <div className="space-y-2">
                <Input
                  label="Password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (errors.password) {
                      setErrors((prev) => ({ ...prev, password: undefined }));
                    }
                  }}
                  error={errors.password}
                  leftIcon={<Lock className="h-4 w-4" />}
                  allowPasswordToggle
                />
                {password && (
                  <div className="space-y-1">
                    <div className="flex gap-1.5">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className={`h-1 flex-1 rounded-full transition-colors ${
                            strength.score >= step ? strength.colorClass : 'bg-white/10'
                          }`}
                        />
                      ))}
                    </div>
                    <p className="text-[11px] text-[#b4a3c2]">
                      Strength: <span className="font-medium text-white">{strength.label}</span>
                    </p>
                  </div>
                )}
              </div>

              <Input
                label="Confirm password"
                type="password"
                autoComplete="new-password"
                placeholder="Repeat your password"
                value={confirmPassword}
                onChange={(event) => {
                  setConfirmPassword(event.target.value);
                  if (errors.confirmPassword) {
                    setErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                  }
                }}
                error={errors.confirmPassword}
                leftIcon={<Lock className="h-4 w-4" />}
                allowPasswordToggle
              />

              <Button
                type="submit"
                fullWidth
                size="lg"
                loading={submitting}
                icon={<ArrowRight className="h-4 w-4" />}
              >
                {submitting ? 'Creating account…' : 'Create Account'}
              </Button>
            </form>

            <p className="text-center text-sm text-[#b8a9c4] pt-2">
              Already have an account?{' '}
              <Link
                to="/login"
                className="font-semibold text-pink-200 hover:text-white underline decoration-pink-300/40 underline-offset-4 transition-colors"
              >
                Sign in
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
