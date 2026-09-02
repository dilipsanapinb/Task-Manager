'use client';

import { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: string;
  /** 'full' fills the entire viewport (no backdrop, no centered box) — for
   * flows that need real room, e.g. the task detail view and new-task form.
   * Defaults to the existing centered dialog everywhere else. */
  size?: 'default' | 'full';
}

export function Modal({
  open,
  onClose,
  title,
  children,
  maxWidth = 'max-w-lg',
  size = 'default',
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const header = (
    <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      <button
        type="button"
        onClick={onClose}
        className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
        aria-label="Close"
      >
        <X className="h-5 w-5" />
      </button>
    </div>
  );

  if (size === 'full') {
    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-white">
        {header}
        <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-8">
          {/* Fill the page (no backdrop, no boxed dialog) but keep the
              content itself readable instead of stretching form fields
              and text edge-to-edge on wide screens. */}
          <div className="mx-auto max-w-4xl">{children}</div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 pt-16"
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidth} rounded-lg border border-slate-200 bg-white shadow-lg`}
        onClick={(e) => e.stopPropagation()}
      >
        {header}
        <div className="max-h-[75vh] overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}
