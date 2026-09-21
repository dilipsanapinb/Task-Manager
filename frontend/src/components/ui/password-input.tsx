'use client';

import { forwardRef, useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface PasswordInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  /** Classes for the wrapper — put width constraints (e.g. max-w-sm) here. */
  wrapperClassName?: string;
}

/**
 * A password field with a show/hide toggle. Forwards its ref so it works
 * with react-hook-form's register() as well as controlled value/onChange.
 * `className` styles the input itself; it's always full-width inside the
 * wrapper, with right padding reserved for the eye button.
 */
export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput({ className = '', wrapperClassName = '', ...props }, ref) {
    const [show, setShow] = useState(false);
    return (
      <div className={`relative ${wrapperClassName}`}>
        <input
          ref={ref}
          type={show ? 'text' : 'password'}
          className={`${className} w-full pr-9`}
          {...props}
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          className="absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-400 hover:text-slate-600"
          aria-label={show ? 'Hide password' : 'Show password'}
          title={show ? 'Hide password' : 'Show password'}
          tabIndex={-1}
        >
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    );
  },
);
