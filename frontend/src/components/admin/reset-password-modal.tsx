'use client';

import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { resetUserPassword } from '@/lib/users-api';
import { getErrorMessage } from '@/lib/error';
import { Modal } from '@/components/ui/modal';
import { Check, Eye, EyeOff, Loader2 } from 'lucide-react';

interface ResetPasswordModalProps {
  open: boolean;
  onClose: () => void;
  /** The user whose password is being reset. null when the modal is closed. */
  target: { id: string; name: string } | null;
}

export function ResetPasswordModal({ open, onClose, target }: ResetPasswordModalProps) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);

  // Reset transient state each time the modal opens for a (possibly new) user,
  // so a previous entry never leaks into the next reset.
  useEffect(() => {
    if (open) {
      setPassword('');
      setConfirm('');
      setShow(false);
    }
  }, [open, target?.id]);

  const mutation = useMutation({
    mutationFn: () => resetUserPassword(target!.id, password),
  });

  const tooShort = password.length > 0 && password.length < 8;
  const mismatch = confirm.length > 0 && confirm !== password;
  const canSubmit =
    !!target && password.length >= 8 && confirm === password && !mutation.isPending;

  const handleClose = () => {
    mutation.reset();
    onClose();
  };

  return (
    <Modal open={open} onClose={handleClose} title={`Reset password${target ? ` — ${target.name}` : ''}`}>
      {mutation.isSuccess ? (
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-green-100 text-green-600">
            <Check className="h-5 w-5" />
          </div>
          <p className="text-sm text-slate-700">
            Password updated for <span className="font-medium">{target?.name}</span>. Share the new
            password with them securely — they can change it later from their profile.
          </p>
          <button
            type="button"
            onClick={handleClose}
            className="mt-1 rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canSubmit) mutation.mutate();
          }}
          className="flex flex-col gap-3"
        >
          <p className="text-sm text-slate-500">
            Set a new password for <span className="font-medium text-slate-700">{target?.name}</span>.
            This does not require their current password.
          </p>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">New password</label>
            <div className="relative">
              <input
                type={show ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus
                placeholder="At least 8 characters"
                className="w-full rounded-md border border-slate-200 px-3 py-1.5 pr-9 text-sm"
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                className="absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-400 hover:text-slate-600"
                aria-label={show ? 'Hide password' : 'Show password'}
                tabIndex={-1}
              >
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {tooShort && (
              <p className="mt-1 text-xs text-red-600">Must be at least 8 characters.</p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Confirm password</label>
            <input
              type={show ? 'text' : 'password'}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Re-enter the password"
              className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
            />
            {mismatch && <p className="mt-1 text-xs text-red-600">Passwords don&apos;t match.</p>}
          </div>

          {mutation.isError && (
            <p className="text-sm text-red-600">
              {getErrorMessage(mutation.error, 'Failed to reset password.')}
            </p>
          )}

          <div className="mt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Reset password
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
