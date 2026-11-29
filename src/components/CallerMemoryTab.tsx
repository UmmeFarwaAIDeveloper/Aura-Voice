import { useMemo, useState, type FormEvent } from 'react';
import { Check, Search, Send, Trash2, UserCheck, Webhook } from 'lucide-react';
import type { Caller, WebhookDispatchResult } from '../types';
import { dispatchWebhook } from '../utils/storage';

interface CallerMemoryTabProps {
  callers: Caller[];
  webhookUrl: string;
  onSaveWebhookUrl: (url: string) => void;
}

export function CallerMemoryTab({
  callers,
  webhookUrl,
  onSaveWebhookUrl,
}: CallerMemoryTabProps) {
  const [urlInput, setUrlInput] = useState(webhookUrl);
  const [savedNotice, setSavedNotice] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [testResult, setTestResult] = useState<WebhookDispatchResult | null>(null);
  const [search, setSearch] = useState('');

  const filteredCallers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return callers;
    return callers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.pastVisitNotes.toLowerCase().includes(q)
    );
  }, [callers, search]);

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = urlInput.trim();
    onSaveWebhookUrl(cleaned);
    setSavedNotice(true);
    setTestResult(null);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleClear = () => {
    setUrlInput('');
    onSaveWebhookUrl('');
    setTestResult(null);
  };

  const handleTestPing = async () => {
    setTestingWebhook(true);
    setTestResult(null);
    const cleaned = urlInput.trim();
    onSaveWebhookUrl(cleaned);
    const result = await dispatchWebhook(cleaned, {
      event: 'auravoice.webhook_test',
      clinic: 'AuraWell Telehealth & Wellness',
      timestamp: new Date().toISOString(),
      message: 'Connectivity verification ping from AuraVoice Ops',
    });
    setTestResult(result);
    setTestingWebhook(false);
  };

  return (
    <div className="space-y-8">
      <div className="glass-subtle rounded-2xl p-6">
        <div className="flex items-start gap-3">
          <Webhook className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#0F766E]" aria-hidden="true" />
          <div className="space-y-1.5">
            <h3 className="font-display text-base font-semibold text-[#0B1120]">
              n8n Webhook Integration
            </h3>
            <p className="text-[13px] leading-relaxed text-slate-600">
              When <code className="font-mono text-xs text-[#0B1120]">book_appointment</code> or{' '}
              <code className="font-mono text-xs text-[#0B1120]">escalate_to_human</code> executes, AuraVoice sends a JSON <code className="font-mono text-xs text-[#0B1120]">POST</code> with up to 3 automatic retries. Leave blank to log locally.
            </p>
          </div>
        </div>

        <form onSubmit={handleSave} className="mt-5 flex flex-col gap-3 sm:flex-row">
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://your-n8n-instance.app.n8n.cloud/webhook/auravoice"
            className="flex-1 rounded-xl border border-slate-900/12 bg-white/95 px-4 py-2.5 font-mono text-xs text-[#0B1120] placeholder:text-slate-400 focus:border-[#0F766E] focus:bg-white focus:outline-none"
          />
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1120] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E293B] whitespace-nowrap cursor-pointer"
            >
              {savedNotice ? (
                <>
                  <Check className="h-3.5 w-3.5 text-teal-400" aria-hidden="true" />
                  <span>Saved</span>
                </>
              ) : (
                <span>Save URL</span>
              )}
            </button>

            <button
              type="button"
              disabled={testingWebhook}
              onClick={handleTestPing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-900/12 bg-white/95 px-3.5 py-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-white disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Send className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <span>{testingWebhook ? 'Testing...' : 'Test Ping'}</span>
            </button>

            {urlInput && (
              <button
                type="button"
                onClick={handleClear}
                title="Clear webhook URL"
                className="inline-flex items-center justify-center rounded-xl border border-slate-900/12 bg-white/95 p-2.5 text-slate-500 transition-colors hover:bg-white hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </form>

        {testResult && (
          <div
            className={`mt-4 rounded-xl border px-4 py-3 font-mono text-xs ${
              testResult.ok
                ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-800'
                : 'border-red-500/25 bg-red-500/10 text-red-800'
            }`}
          >
            Result: {testResult.statusText}
            {testResult.attempts > 0
              ? ` (${testResult.attempts} attempt${testResult.attempts > 1 ? 's' : ''})`
              : ''}
          </div>
        )}
      </div>

      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <UserCheck className="h-4.5 w-4.5 text-[#0F766E]" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-[#0B1120]">
              Caller Memory Directory ({callers.length})
            </h3>
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient memory..."
              className="w-full rounded-xl border border-slate-900/12 bg-white/90 py-2.5 pl-9.5 pr-3.5 text-[13px] text-[#0B1120] placeholder:text-slate-400 focus:border-[#0F766E] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="glass-subtle divide-y divide-slate-900/[0.08] rounded-2xl">
          {filteredCallers.length === 0 ? (
            <div className="px-6 py-10 text-center text-[13px] text-slate-500">
              No matching patient profiles found.
            </div>
          ) : (
            filteredCallers.map((caller) => (
              <div key={caller.id} className="space-y-2.5 px-6 py-5">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <div className="flex flex-wrap items-baseline gap-3">
                    <span className="text-[15px] font-semibold text-[#0B1120]">
                      {caller.name}
                    </span>
                    <span className="font-mono text-xs text-slate-500">
                      {caller.phone} · {caller.email}
                    </span>
                  </div>
                  <div className="font-mono text-xs tabular-nums text-slate-500">
                    {caller.totalVisits} visit{caller.totalVisits === 1 ? '' : 's'} · Last:{' '}
                    {caller.lastVisitDate}
                  </div>
                </div>
                <p className="text-[13px] leading-relaxed text-slate-600">
                  {caller.pastVisitNotes}
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
