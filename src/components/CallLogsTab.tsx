import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Copy,
  HelpCircle,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import type { CallLog, CallOutcome } from '../types';

interface CallLogsTabProps {
  callLogs: CallLog[];
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

function formatLogTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function OutcomeBadge({ outcome }: { outcome: CallOutcome }) {
  if (outcome === 'booked') {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 whitespace-nowrap">
        <CheckCircle2 className="h-3 w-3 text-emerald-600" aria-hidden="true" />
        <span>booked</span>
      </span>
    );
  }
  if (outcome === 'rescheduled') {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg border border-sky-500/25 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800 whitespace-nowrap">
        <CalendarClock className="h-3 w-3 text-sky-600" aria-hidden="true" />
        <span>rescheduled</span>
      </span>
    );
  }
  if (outcome === 'cancelled') {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg border border-slate-400/30 bg-slate-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 whitespace-nowrap">
        <XCircle className="h-3 w-3 text-slate-500" aria-hidden="true" />
        <span>cancelled</span>
      </span>
    );
  }
  if (outcome === 'waitlisted') {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/25 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800 whitespace-nowrap">
        <Clock className="h-3 w-3 text-indigo-600" aria-hidden="true" />
        <span>waitlisted</span>
      </span>
    );
  }
  if (outcome === 'intake_completed') {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg border border-teal-500/25 bg-teal-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#0F766E] whitespace-nowrap">
        <ClipboardCheck className="h-3 w-3 text-[#0F766E]" aria-hidden="true" />
        <span>intake_completed</span>
      </span>
    );
  }
  if (outcome === 'escalated_to_human') {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg border border-red-500/25 bg-red-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-red-800 whitespace-nowrap">
        <AlertCircle className="h-3 w-3 text-red-600" aria-hidden="true" />
        <span>escalated_to_human</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 whitespace-nowrap">
      <HelpCircle className="h-3 w-3 text-amber-600" aria-hidden="true" />
      <span>answered_faq</span>
    </span>
  );
}

export function renderHighlightedJson(data: Record<string, unknown>): ReactNode[] {
  const jsonString = JSON.stringify(data, null, 2);
  return jsonString.split('\n').map((line, index) => {
    const keyMatch = line.match(/^(\s*)"([^"]+)":(.*)$/);
    if (keyMatch) {
      const [, indent, key, rest] = keyMatch;
      let styledRest: ReactNode = <span className="text-slate-300">{rest}</span>;
      const trimmedRest = rest.trim();

      if (trimmedRest.startsWith('"')) {
        styledRest = <span className="text-emerald-300">{rest}</span>;
      } else if (
        trimmedRest.startsWith('true') ||
        trimmedRest.startsWith('false') ||
        trimmedRest.startsWith('null')
      ) {
        styledRest = <span className="text-amber-300">{rest}</span>;
      } else if (/^-?\d/.test(trimmedRest)) {
        styledRest = <span className="text-sky-300">{rest}</span>;
      }

      return (
        <div key={index} className="leading-relaxed">
          <span>{indent}</span>
          <span className="text-teal-300">"{key}"</span>
          <span className="text-slate-400">:</span>
          {styledRest}
        </div>
      );
    }

    return (
      <div key={index} className="leading-relaxed text-slate-300">
        {line}
      </div>
    );
  });
}

export function CallLogsTab({ callLogs }: CallLogsTabProps) {
  const [search, setSearch] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState<string>('all');
  const [selectedLog, setSelectedLog] = useState<CallLog | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!selectedLog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedLog(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedLog]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return callLogs.filter((log) => {
      const matchesOutcome =
        outcomeFilter === 'all' ||
        (outcomeFilter === 'schedule_changes'
          ? log.outcome === 'rescheduled' ||
            log.outcome === 'cancelled' ||
            log.outcome === 'waitlisted'
          : log.outcome === outcomeFilter);
      const matchesSearch =
        !q ||
        log.callerName.toLowerCase().includes(q) ||
        log.webhookDetail.toLowerCase().includes(q) ||
        log.id.toLowerCase().includes(q);
      return matchesOutcome && matchesSearch;
    });
  }, [callLogs, outcomeFilter, search]);

  const handleCopyJson = async () => {
    if (!selectedLog) return;
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(selectedLog.extractedPayload, null, 2)
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by caller or status..."
            className="w-full rounded-xl border border-slate-900/12 bg-white/90 py-2.5 pl-9.5 pr-3.5 text-[13px] text-[#090E1A] placeholder:text-slate-400 focus:border-[#0F766E] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-900/[0.08] bg-slate-900/[0.04] p-1.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'booked', label: 'Booked' },
              { id: 'intake_completed', label: 'Intake' },
              { id: 'schedule_changes', label: 'Changes / Waitlist' },
              { id: 'answered_faq', label: 'FAQ' },
              { id: 'escalated_to_human', label: 'Escalated' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setOutcomeFilter(opt.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                outcomeFilter === opt.id
                  ? 'bg-white text-[#090E1A] shadow-xs'
                  : 'text-slate-600 hover:text-[#090E1A]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="glass-subtle overflow-x-auto rounded-2xl">
        {filteredLogs.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="font-display text-base font-semibold text-slate-700">
              No matching call logs found
            </p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">
              Try clearing your filter or start a conversation in the AuraVoice console above.
            </p>
          </div>
        ) : (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-900/[0.08] bg-white/60 text-[11px] font-bold uppercase tracking-[0.06em] text-slate-500">
                <th className="px-6 py-4">Caller</th>
                <th className="px-5 py-4">Outcome</th>
                <th className="px-5 py-4">Webhook Status</th>
                <th className="px-5 py-4 text-right">Duration</th>
                <th className="w-10 px-4 py-4" aria-label="Inspect" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-900/[0.07]">
              {filteredLogs.map((log) => (
                <tr
                  key={log.id}
                  onClick={() => setSelectedLog(log)}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedLog(log);
                    }
                  }}
                  className="cursor-pointer transition-colors hover:bg-white/90 focus-visible:bg-teal-50/40 focus-visible:outline-none"
                >
                  <td className="px-6 py-4.5">
                    <div className="space-y-1.5">
                      <div className="text-[14px] font-semibold text-[#090E1A]">
                        {log.callerName}
                      </div>
                      <div className="font-mono text-xs tabular-nums text-slate-500">
                        {log.id} · {formatLogTimestamp(log.timestamp)}
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-4.5">
                    <OutcomeBadge outcome={log.outcome} />
                  </td>
                  <td className="px-5 py-4.5">
                    <span
                      className={`font-mono text-xs font-medium ${
                        log.webhookStatus === 'sent' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {log.webhookDetail}
                    </span>
                  </td>
                  <td className="px-5 py-4.5 text-right font-mono text-xs tabular-nums text-slate-600">
                    {formatDuration(log.durationSec)}
                  </td>
                  <td className="px-4 py-4.5 text-slate-400">
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Liquid-Glass Slide-Over Inspector Drawer */}
      {selectedLog && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#090E1A]/35 backdrop-blur-xs"
          onClick={() => setSelectedLog(null)}
        >
          <aside
            aria-label="Call Log and JSON Inspector Drawer"
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-xl flex-col border-l border-white/60 bg-white/95 shadow-2xl backdrop-blur-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-900/[0.08] px-7 py-5">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="font-display text-lg font-bold text-[#090E1A]">
                    {selectedLog.callerName}
                  </h3>
                  <OutcomeBadge outcome={selectedLog.outcome} />
                </div>
                <p className="font-mono text-xs tabular-nums text-slate-500">
                  {selectedLog.id} · {formatLogTimestamp(selectedLog.timestamp)} ·{' '}
                  {formatDuration(selectedLog.durationSec)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                aria-label="Close inspector drawer"
                className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-900/5 hover:text-[#090E1A] cursor-pointer"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-7 py-6 space-y-7">
              <div className="glass-subtle flex items-center justify-between rounded-xl px-4 py-3">
                <span className="text-xs font-semibold text-slate-600">
                  Webhook Delivery Telemetry
                </span>
                <span
                  className={`font-mono text-xs font-semibold ${
                    selectedLog.webhookStatus === 'sent'
                      ? 'text-emerald-700'
                      : 'text-red-700'
                  }`}
                >
                  {selectedLog.webhookDetail}
                </span>
              </div>

              <div>
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Full Conversation Transcript
                </h4>
                <div className="glass-subtle mt-2.5 space-y-2.5 rounded-xl p-4">
                  {selectedLog.transcript.map((line, i) => (
                    <div key={i} className="text-xs leading-relaxed">
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-semibold ${
                            line.speaker === 'caller'
                              ? 'text-[#090E1A]'
                              : line.speaker === 'agent'
                              ? 'text-[#0F766E]'
                              : 'font-mono text-amber-700'
                          }`}
                        >
                          {line.speaker === 'caller'
                            ? 'Caller'
                            : line.speaker === 'agent'
                            ? 'AuraVoice'
                            : 'Action'}
                        </span>
                        <span className="font-mono text-[10px] tabular-nums text-slate-400">
                          {line.timestamp}
                        </span>
                      </div>
                      <p
                        className={`mt-0.5 ${
                          line.speaker === 'tool'
                            ? 'font-mono text-[11px] text-slate-600'
                            : 'text-slate-700'
                        }`}
                      >
                        {line.text}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Extracted Structured JSON Payload
                  </h4>
                  <button
                    type="button"
                    onClick={handleCopyJson}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900/10 bg-white/85 px-2.5 py-1 text-xs font-semibold text-slate-600 transition-colors hover:bg-white hover:text-[#090E1A] cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copy JSON</span>
                      </>
                    )}
                  </button>
                </div>

                <pre className="mt-2.5 overflow-x-auto rounded-xl border border-slate-800 bg-[#060A14] p-4 font-mono text-xs shadow-inner">
                  <code>{renderHighlightedJson(selectedLog.extractedPayload)}</code>
                </pre>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
