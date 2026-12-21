import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'outline' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
  fullWidth?: boolean;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'glow-rose-btn text-white border border-pink-300/25 focus-visible:ring-pink-400/60',
  secondary:
    'bg-[#22182d]/90 hover:bg-[#2d203b] text-[#fdf6f8] border border-pink-200/18 hover:border-pink-300/35 focus-visible:ring-pink-300/40',
  outline:
    'bg-transparent hover:bg-pink-500/10 text-pink-100 border border-pink-300/30 hover:border-pink-300/55 focus-visible:ring-pink-300/40',
  ghost:
    'bg-transparent hover:bg-white/7 text-[#e6dce9] hover:text-white border border-transparent focus-visible:ring-pink-300/30',
  danger:
    'bg-rose-950/70 hover:bg-rose-900/75 text-rose-100 border border-rose-400/35 hover:border-rose-300/60 focus-visible:ring-rose-400/50',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'px-3.5 py-2 text-xs rounded-xl gap-1.5',
  md: 'px-5 py-2.5 text-sm rounded-xl gap-2',
  lg: 'px-6.5 py-3.5 text-sm sm:text-base rounded-2xl gap-2.5',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      loading = false,
      disabled,
      icon,
      fullWidth = false,
      className = '',
      children,
      type = 'button',
      ...rest
    },
    ref
  ) => {
    const isDisabled = disabled || loading;

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        className={`inline-flex items-center justify-center font-semibold tracking-tight transition-all duration-200 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed disabled:hover:filter-none focus-visible:outline-none focus-visible:ring-2 active:scale-[0.98] whitespace-nowrap ${
          variantClasses[variant]
        } ${sizeClasses[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
        {...rest}
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
        ) : (
          icon && <span className="shrink-0">{icon}</span>
        )}
        <span>{children}</span>
      </button>
    );
  }
);

Button.displayName = 'Button';
