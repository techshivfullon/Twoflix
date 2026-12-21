import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Mail, ArrowLeft, Send, MailCheck } from 'lucide-react';
import { Input } from '../components/Input';
import { Button } from '../components/Button';
import { SupabaseNotice, StatusBanner } from '../components/SupabaseNotice';
import { useAuth } from '../contexts/AuthContext';
import { validateEmail } from '../lib/validation';

export function ForgotPasswordPage() {
  const { requestPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [formError, setFormError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    setSuccessMessage('');

    const check = validateEmail(email);
    setEmailError(check.error ?? '');
    if (!check.valid) return;

    setSubmitting(true);
    const result = await requestPasswordReset(email);
    setSubmitting(false);

    if (!result.success) {
      setFormError(result.error ?? 'Could not send reset email.');
      return;
    }

    setSuccessMessage(
      result.message ??
        'If an account exists for that email, a password reset link is on its way.'
    );
  };

  return (
    <div className="mx-auto max-w-md px-4 sm:px-6 py-14 sm:py-20">
      <div className="text-center mb-8 animate-fade-up">
        <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#fdf6f8]">
          Forgot password
        </h1>
        <p className="mt-2 text-sm text-[#b8a9c4]">
          Enter your email and we will send a secure link to choose a new password.
        </p>
      </div>

      <div className="surface-glass rounded-3xl p-6 sm:p-8 space-y-5 shadow-[0_28px_70px_-20px_rgba(0,0,0,0.85)] animate-fade-up">
        <SupabaseNotice compact />

        {successMessage ? (
          <div className="space-y-4 text-center py-2">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300">
              <MailCheck className="h-7 w-7" />
            </div>
            <p className="text-sm text-[#d9cce3] leading-relaxed">{successMessage}</p>
            <p className="text-xs text-[#9b87aa]">
              The link will bring you back to <code className="text-pink-200">/reset-password</code>.
            </p>
            <Link to="/login" className="block pt-2">
              <Button variant="secondary" fullWidth icon={<ArrowLeft className="h-4 w-4" />}>
                Back to Sign In
              </Button>
            </Link>
          </div>
        ) : (
          <>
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

              <Button
                type="submit"
                fullWidth
                size="lg"
                loading={submitting}
                icon={<Send className="h-4 w-4" />}
              >
                {submitting ? 'Sending link…' : 'Send Reset Link'}
              </Button>
            </form>

            <div className="text-center pt-1">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 text-sm text-[#b8a9c4] hover:text-pink-200 transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Sign In
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
