'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth-store';
import { Role, type AiConnectionTestResult } from '@/lib/types';
import {
  fetchAiSettings,
  resetAiSettings,
  testAiConnection,
  updateAiSettings,
} from '@/lib/settings-api';
import { getErrorMessage } from '@/lib/error';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  CheckCircle2,
  FlaskConical,
  Loader2,
  RotateCcw,
  Save,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { PasswordInput } from '@/components/ui/password-input';

const PROVIDER_PRESETS = [
  {
    value: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    needsKey: true,
  },
  {
    value: 'ollama',
    label: 'Local · Ollama (Qwen)',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen3.6:35b',
    needsKey: false,
  },
  {
    value: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o',
    needsKey: true,
  },
  {
    value: 'custom',
    label: 'Custom (OpenAI-compatible)',
    baseUrl: '',
    model: '',
    needsKey: false,
  },
] as const;

export default function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();

  const [provider, setProvider] = useState<string>('custom');
  const [model, setModel] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [justSaved, setJustSaved] = useState(false);
  const [testResult, setTestResult] = useState<AiConnectionTestResult | null>(null);
  const [resetOpen, setResetOpen] = useState(false);

  const settingsQuery = useQuery({
    queryKey: ['settings', 'ai'],
    queryFn: fetchAiSettings,
  });

  useEffect(() => {
    const s = settingsQuery.data;
    if (!s) return;
    const known = PROVIDER_PRESETS.find((p) => p.value === s.provider);
    setProvider(known ? known.value : 'custom');
    setModel(s.model);
    setBaseUrl(s.baseUrl);
    setApiKey('');
    setTestResult(null);
  }, [settingsQuery.data]);

  const saveMutation = useMutation({
    mutationFn: () =>
      updateAiSettings({
        provider,
        model: model.trim(),
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim() || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings', 'ai'] });
      setApiKey('');
      setTestResult(null);
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2000);
    },
  });

  const testMutation = useMutation({
    mutationFn: () =>
      testAiConnection({
        provider,
        model: model.trim(),
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim() || undefined,
      }),
    onSuccess: (res) => setTestResult(res),
  });

  const resetMutation = useMutation({
    mutationFn: resetAiSettings,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings', 'ai'] });
      setApiKey('');
      setTestResult(null);
    },
  });

  if (user?.role !== Role.ADMIN) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-500">
        You don&apos;t have access to this page.
      </div>
    );
  }

  const selectPreset = (value: string) => {
    setProvider(value);
    const preset = PROVIDER_PRESETS.find((p) => p.value === value);
    if (preset) {
      setModel(preset.model);
      setBaseUrl(preset.baseUrl);
    }
  };

  const current = settingsQuery.data;
  const selectedPreset = PROVIDER_PRESETS.find((p) => p.value === provider);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Settings</h1>
          <p className="mt-1 text-sm text-slate-500">
            Choose which AI provider powers task extraction, standups, briefings, and Ask-your-data.
          </p>
        </div>
        <span className="flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
          <ShieldCheck className="h-3.5 w-3.5" /> Admin only
        </span>
      </div>

      {settingsQuery.isLoading && (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading settings...
        </div>
      )}
      {settingsQuery.isError && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {getErrorMessage(settingsQuery.error, 'Failed to load AI settings.')}
        </div>
      )}

      {current && (
        <div className="space-y-6">
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <label className="mb-1.5 block text-sm font-medium text-slate-700">Provider</label>
            <select
              value={provider}
              onChange={(e) => selectPreset(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
            >
              {PROVIDER_PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-slate-400">
              Switching presets fills the model and base URL below — you can still edit them.
            </p>

            <label className="mt-4 mb-1.5 block text-sm font-medium text-slate-700">Model</label>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="e.g. qwen3.6:35b or deepseek-chat"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
            />

            <label className="mt-4 mb-1.5 block text-sm font-medium text-slate-700">
              Base URL
            </label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="e.g. http://localhost:11434/v1"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
            />

            <label className="mt-4 mb-1.5 block text-sm font-medium text-slate-700">API key</label>
            <PasswordInput
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={
                current.hasCustomKey || current.apiKeyPreview
                  ? `${current.apiKeyPreview ?? '••••'} (leave blank to keep current)`
                  : selectedPreset?.needsKey
                    ? 'Enter API key'
                    : 'Any non-empty value (local providers ignore it)'
              }
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
            />
            {!selectedPreset?.needsKey && (
              <p className="mt-1 text-xs text-slate-400">
                Local providers like Ollama ignore the key — any non-empty value works.
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => saveMutation.mutate()}
                disabled={!model.trim() || !baseUrl.trim() || saveMutation.isPending}
                className="flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {saveMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Save
              </button>
              <button
                type="button"
                onClick={() => testMutation.mutate()}
                disabled={!model.trim() || testMutation.isPending}
                className="flex items-center gap-1.5 rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {testMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FlaskConical className="h-4 w-4" />
                )}
                Test connection
              </button>
              {justSaved && (
                <span className="flex items-center gap-1 text-xs font-medium text-green-700">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Saved — applied immediately
                </span>
              )}
            </div>

            {saveMutation.isError && (
              <p className="mt-2 text-sm text-red-600">
                {getErrorMessage(saveMutation.error, 'Failed to save AI settings.')}
              </p>
            )}

            {testResult && (
              <div
                className={`mt-3 flex items-start gap-2 rounded-md px-3 py-2 text-sm ${
                  testResult.success
                    ? 'bg-green-50 text-green-700'
                    : 'bg-red-50 text-red-700'
                }`}
              >
                {testResult.success ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>{testResult.message}</span>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Active configuration</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Source: {current.source === 'database' ? 'saved settings' : '.env defaults'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetOpen(true)}
                disabled={resetMutation.isPending}
                className="flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                {resetMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" />
                )}
                Reset to .env defaults
              </button>
            </div>
            <dl className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-slate-400">Provider</dt>
                <dd className="text-slate-800">{current.provider || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">Model</dt>
                <dd className="text-slate-800">{current.model || '—'}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-slate-400">Base URL</dt>
                <dd className="break-all text-slate-800">{current.baseUrl || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">API key</dt>
                <dd className="text-slate-800">{current.apiKeyPreview ?? 'not set'}</dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={resetOpen}
        title="Reset AI settings"
        message="Reset AI settings back to the .env defaults? Your saved provider, model, base URL and API key will be cleared."
        confirmLabel="Reset"
        danger
        pending={resetMutation.isPending}
        onConfirm={() => {
          setResetOpen(false);
          resetMutation.mutate();
        }}
        onCancel={() => setResetOpen(false)}
      />
    </div>
  );
}
