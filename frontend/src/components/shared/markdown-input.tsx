'use client';

import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { renderMarkdownSafely } from '@/lib/markdown';
import { uploadScreenshot } from '@/lib/uploads-api';
import { getErrorMessage } from '@/lib/error';
import { Eye, ImagePlus, Loader2, Pencil } from 'lucide-react';

interface MarkdownInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Textarea row count in edit mode. Defaults to 14. */
  rows?: number;
  /** Opt-in: adds an "Add screenshot" button and paste-image support. Off by default. */
  enableScreenshotUpload?: boolean;
  /**
   * Which mode to start in. Defaults to 'edit' (a blank/new description has
   * nothing to preview). Pass 'preview' for an existing, already-written
   * description — e.g. viewing a task's details — so it opens rendered
   * (screenshots showing as real images, not raw markdown syntax) with an
   * explicit Edit button to switch into the raw textarea.
   *
   * The caller decides this (rather than this component inferring it from
   * `value.trim()` itself) deliberately: when `value` is fed from a
   * react-hook-form `watch()` that's populated via a `reset()` in a
   * useEffect keyed off async query data, `value` is still empty on the
   * very first render where this component mounts (the effect hasn't run
   * yet) — checking `value.trim()` here at mount time would always see ''
   * and silently fall back to 'edit'. The caller has synchronous access to
   * the real loaded data at that same render and doesn't have this lag.
   */
  defaultMode?: 'edit' | 'preview';
}

export function MarkdownInput({
  value,
  onChange,
  placeholder,
  disabled,
  rows = 14,
  enableScreenshotUpload = false,
  defaultMode = 'edit',
}: MarkdownInputProps) {
  const [mode, setMode] = useState<'edit' | 'preview'>(defaultMode);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const uploadMutation = useMutation({
    mutationFn: uploadScreenshot,
    onSuccess: (screenshot) => {
      const insertion = `\n![screenshot](${screenshot.url})\n`;
      onChange(value ? `${value}${insertion}` : insertion.trimStart());
    },
  });

  const handleFileSelected = (file: File | null | undefined) => {
    if (file) {
      uploadMutation.mutate(file);
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (!enableScreenshotUpload) return;
    const imageItem = Array.from(event.clipboardData.items).find((item) =>
      item.type.startsWith('image/'),
    );
    if (imageItem) {
      event.preventDefault();
      handleFileSelected(imageItem.getAsFile());
    }
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
        <span className="text-xs font-medium text-slate-500">Markdown supported</span>
        <div className="flex items-center gap-2">
          {enableScreenshotUpload && mode === 'edit' && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  handleFileSelected(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={disabled || uploadMutation.isPending}
                className="flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 disabled:opacity-40"
              >
                {uploadMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ImagePlus className="h-3.5 w-3.5" />
                )}
                {uploadMutation.isPending ? 'Uploading...' : 'Add screenshot'}
              </button>
            </>
          )}
          <div className="flex items-center gap-1 rounded-md bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setMode('edit')}
              className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-medium ${
                mode === 'edit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              <Pencil className="h-3.5 w-3.5" /> Edit
            </button>
            <button
              type="button"
              onClick={() => setMode('preview')}
              disabled={!value.trim()}
              className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-medium disabled:opacity-40 ${
                mode === 'preview' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              <Eye className="h-3.5 w-3.5" /> Preview
            </button>
          </div>
        </div>
      </div>

      {uploadMutation.isError && (
        <p className="border-b border-slate-100 px-3 py-1.5 text-xs text-red-600">
          {getErrorMessage(uploadMutation.error, 'Failed to upload the screenshot.')}
        </p>
      )}

      {mode === 'edit' ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onPaste={enableScreenshotUpload ? handlePaste : undefined}
          placeholder={placeholder}
          disabled={disabled}
          rows={rows}
          className="w-full resize-y rounded-b-lg px-3 py-3 font-mono text-sm text-slate-800 focus:outline-none"
        />
      ) : (
        <div
          className="markdown-prose px-3 py-3"
          // Rendered through renderMarkdownSafely (marked + DOMPurify) — never
          // inject raw user text here.
          dangerouslySetInnerHTML={{ __html: renderMarkdownSafely(value) }}
        />
      )}
    </div>
  );
}
