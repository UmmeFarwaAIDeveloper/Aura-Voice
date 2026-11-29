import { AlertTriangle, X } from 'lucide-react';
import type { PriorityAlert } from '../types';

interface PriorityAlertBannerProps {
  alerts: PriorityAlert[];
  onDismiss: (id: string) => void;
}

export function PriorityAlertBanner({ alerts, onDismiss }: PriorityAlertBannerProps) {
  if (alerts.length === 0) return null;

  const latest = alerts[0];
  const isCritical = latest.urgencyLevel === 'critical';

  return (
    <div
      role="alert"
      className={`border-b backdrop-blur-xl ${
        isCritical
          ? 'border-red-500/20 bg-red-50/85 text-red-950'
          : 'border-amber-500/20 bg-amber-50/85 text-amber-950'
      }`}
    >
      <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-5 px-6 py-3.5 sm:px-8">
        <div className="flex min-w-0 items-center gap-3.5">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl shadow-xs ${
              isCritical ? 'bg-red-600 text-white' : 'bg-amber-600 text-white'
            }`}
          >
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold">
              <span
                className={`rounded-md px-2 py-0.5 uppercase tracking-wide ${
                  isCritical ? 'bg-red-600 text-white' : 'bg-amber-600 text-white'
                }`}
              >
                {latest.urgencyLevel} Escalation
              </span>
              <span className="font-display text-sm font-semibold text-[#0B1120]">
                Human Intervention Required: {latest.callerName}
              </span>
              <span className="text-slate-400" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-xs text-slate-600">{latest.webhookDetail}</span>
            </div>
            <p className="truncate text-[13px] leading-snug text-slate-700">{latest.reason}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onDismiss(latest.id)}
          aria-label="Dismiss priority alert"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-black/5 hover:text-[#0B1120] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
