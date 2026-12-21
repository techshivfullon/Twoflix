import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, CheckCircle2, ArrowRight, ShieldAlert } from 'lucide-react';
import { Input } from '../components/Input';
import { Button } from '../components/Button';
import { SupabaseNotice, StatusBanner } from '../components/SupabaseNotice';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  getPasswordStrength,
  validatePassword,
  validatePasswordConfirm,
} from '../lib/validation';

export function ResetPasswordPage() {
  const { user, loading, isConfigured, updatePassword } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [confirmError, setConfirmError] = useState('');
  const [formError, setFormError] = useState('');
  const [updated, setUpdated] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const strength = getPasswordStrength(password);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError('');

    const p = validatePassword(password);
    const c = validatePasswordConfirm(password, confirmPassword);
    setPasswordError(p.error ?? '');
    setConfirmError(c.error ?? '');
    if (!p.valid || !c.valid) return;

    setSubmitting(true);
    const result = await updatePassword(password);
    setSubmitting(false);

    if (!result.success) {
      setFormError(result.error ?? 'Could not update password.');
      return;
    }

    setUpdated(true);
    showToast({
      variant: 'success',
      title: 'Password updated',
      message: 'Your new password is now active.',
    });
  };

  return (
    <div className="mx-auto max-w-md px-4 sm:px-6 py-14 sm:py-20">
      <div className="text-center mb-8 animate-fade-up">
        <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#fdf6f8]">
          Choose a new password
        </h1>
        <p className="mt-2 text-sm text-[#b8a9c4]">
          Keep your screening room account secure with a strong new password.
        </p>
      </div>

      <div className="surface-glass rounded-3xl p-6 sm:p-8 space-y-5 shadow-[0_28px_70px_-20px_rgba(0,0,0,0.85)] animate-fade-up">
        <SupabaseNotice compact />

        {updated ? (
          <div className="space-y-4 text-center py-2">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h2 className="font-display text-3xl font-semibold text-white">
              All set
            </h2>
            <p className="text-sm text-[#cbbcd6]">
              Your password has been updated securely.
            </p>
            <Button
              fullWidth
              size="lg"
              icon={<ArrowRight className="h-4 w-4" />}
              onClick={() => navigate('/dashboard', { replace: true })}
            >
              Go to Dashboard
            </Button>
          </div>
        ) : !loading && isConfigured && !user ? (
          <div className="space-y-4 text-center py-2">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 border border-amber-400/35 text-amber-300">
              <ShieldAlert className="h-7 w-7" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-2xl font-semibold text-white">
                Recovery link required
              </h2>
              <p className="text-sm text-[#c4b4cf] leading-relaxed">
                Open this page from the password-reset link in your email so Supabase can verify your recovery session.
              </p>
            </div>
            <Link to="/forgot-password" className="block pt-1">
              <Button fullWidth variant="secondary">
                Request a new reset link
              </Button>
            </Link>
          </div>
        ) : (
          <>
            {formError && <StatusBanner tone="error" message={formError} />}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div className="space-y-2">
                <Input
                  label="New password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (passwordError) setPasswordError('');
                  }}
                  error={passwordError}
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
                label="Confirm new password"
                type="password"
                autoComplete="new-password"
                placeholder="Repeat your new password"
                value={confirmPassword}
                onChange={(event) => {
                  setConfirmPassword(event.target.value);
                  if (confirmError) setConfirmError('');
                }}
                error={confirmError}
                leftIcon={<Lock className="h-4 w-4" />}
                allowPasswordToggle
              />

              <Button
                type="submit"
                fullWidth
                size="lg"
                loading={submitting}
                disabled={loading}
              >
                {submitting ? 'Updating password…' : 'Update Password'}
              </Button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
