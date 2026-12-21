import { forwardRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  leftIcon?: ReactNode;
  allowPasswordToggle?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      error,
      hint,
      leftIcon,
      type = 'text',
      allowPasswordToggle = false,
      id,
      className = '',
      ...rest
    },
    ref
  ) => {
    const [showPassword, setShowPassword] = useState(false);
    const inputId = id || rest.name || label?.toLowerCase().replace(/\s+/g, '-');
    const resolvedType = allowPasswordToggle && type === 'password'
      ? showPassword
        ? 'text'
        : 'password'
      : type;

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-xs font-medium tracking-wide text-[#e8dce9]"
          >
            {label}
          </label>
        )}
        <div className="relative group">
          {leftIcon && (
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#a894b8] group-focus-within:text-pink-300 transition-colors">
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            type={resolvedType}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}
            className={`w-full rounded-xl bg-[#120b18]/90 text-sm text-[#fdf6f8] placeholder:text-[#7e6d8c] border transition-all duration-200 focus:outline-none focus:ring-2 ${
              leftIcon ? 'pl-10' : 'pl-4'
            } ${allowPasswordToggle && type === 'password' ? 'pr-11' : 'pr-4'} py-3 ${
              error
                ? 'border-rose-400/65 focus:border-rose-400 focus:ring-rose-500/25'
                : 'border-white/12 hover:border-pink-300/25 focus:border-pink-400/60 focus:ring-pink-400/20'
            } ${className}`}
            {...rest}
          />
          {allowPasswordToggle && type === 'password' && (
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-[#9e8bac] hover:text-pink-200 transition-colors cursor-pointer"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          )}
        </div>
        {error ? (
          <p id={`${inputId}-error`} className="text-xs text-rose-300 leading-relaxed">
            {error}
          </p>
        ) : hint ? (
          <p id={`${inputId}-hint`} className="text-xs text-[#9c88ab] leading-relaxed">
            {hint}
          </p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = 'Input';
