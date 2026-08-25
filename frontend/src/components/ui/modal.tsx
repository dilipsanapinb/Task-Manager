'use client';

import { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: string;
  /** 'full' gives a much larger popup (wider + taller) — for forms that need real room, e.g. a markdown editor. Defaults to the existing compact size everywhere else. */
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

  const isFull = size === 'full';

  return (
    <div
      className={`fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 ${isFull ? 'sm:p-8' : 'pt-16'}`}
      onClick={onClose}
    >
      <div
        className={`w-full ${isFull ? 'max-w-5xl' : maxWidth} rounded-lg border border-slate-200 bg-white shadow-lg`}
        onClick={(e) => e.stopPropagation()}
      >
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
        <div className={`overflow-y-auto px-5 py-4 ${isFull ? 'max-h-[88vh]' : 'max-h-[75vh]'}`}>
          {children}
        </div>
      </div>
    </div>
  );
}
