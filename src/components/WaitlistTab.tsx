import { useMemo, useState } from 'react';
import { ArrowUpRight, BellRing, CheckCircle2, Clock } from 'lucide-react';
import type { Appointment, WaitlistEntry } from '../types';
import { CLINIC_TIME_SLOTS } from '../utils/storage';

interface WaitlistTabProps {
  waitlist: WaitlistEntry[];
  appointments: Appointment[];
  onPromote: (waitlistId: string, date: string, time: string) => void;
}

export function WaitlistTab({ waitlist, appointments, onPromote }: WaitlistTabProps) {
  const [selectedSlots, setSelectedSlots] = useState<Record<string, string>>({});

  const getOpenSlotsForDate = (date: string): string[] => {
    const booked = appointments
      .filter((a) => a.date === date && a.status !== 'Cancelled')
      .map((a) => a.time.toUpperCase());
    return CLINIC_TIME_SLOTS.filter((slot) => !booked.includes(slot.toUpperCase()));
  };

  const sortedWaitlist = useMemo(() => {
    const rank = { Matched: 0, Waiting: 1, Promoted: 2 };
    return [...waitlist].sort((a, b) => rank[a.status] - rank[b.status]);
  }, [waitlist]);

  return (
    <div className="space-y-6">
      <div className="glass-subtle flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-4">
        <div className="flex items-start sm:items-center gap-3 text-[13px] leading-relaxed text-slate-700">
          <Clock className="mt-0.5 sm:mt-0 h-4 w-4 shrink-0 text-[#0F766E]" aria-hidden="true" />
          <span>
            When an appointment is cancelled or rescheduled, matching waitlist patients automatically surface as{' '}
            <strong className="text-[#090E1A]">Matched</strong> for 1-click slot backfill.
          </span>
        </div>
      </div>

      {sortedWaitlist.length === 0 ? (
        <div className="glass-subtle rounded-2xl px-6 py-14 text-center">
          <p className="font-display text-base font-semibold text-slate-700">
            Smart Waitlist is currently empty
          </p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">
            Ask AuraVoice to place a caller on the waitlist when their preferred window is full.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {sortedWaitlist.map((entry) => {
            const openSlots = getOpenSlotsForDate(entry.preferredDate);
            const chosenTime = selectedSlots[entry.id] || openSlots[0] || '10:00 AM';

            return (
              <div
                key={entry.id}
                className={`glass-subtle flex flex-col gap-5 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6 ${
                  entry.status === 'Matched'
                    ? 'border-[#0F766E]/40 bg-teal-500/[0.06]'
                    : ''
                }`}
              >
                <div className="min-w-0 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-display text-base font-bold tracking-[-0.01em] text-[#090E1A]">
                      {entry.patientName}
                    </span>
                    <span className="font-mono text-xs text-slate-500">{entry.identifier}</span>
                    {entry.status === 'Matched' ? (
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-teal-500/30 bg-teal-500/15 px-2.5 py-0.5 text-[11px] font-bold text-[#0F766E]">
                        <BellRing className="h-3 w-3" aria-hidden="true" />
                        <span>Matched — Slot Opened</span>
                      </span>
                    ) : entry.status === 'Promoted' ? (
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                        <span>Promoted to Schedule</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/20 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                        <Clock className="h-3 w-3 text-indigo-600" aria-hidden="true" />
                        <span>Waiting</span>
                      </span>
                    )}
                  </div>

                  <div className="text-[13px] font-medium text-slate-700">
                    {entry.serviceType} ·{' '}
                    <span className="font-mono tabular-nums">{entry.preferredDate}</span> ·{' '}
                    {entry.preferredWindow}
                  </div>
                  <p className="text-[13px] leading-relaxed text-slate-500">{entry.notes}</p>
                </div>

                {entry.status !== 'Promoted' && (
                  <div className="flex items-center gap-2.5 shrink-0">
                    {openSlots.length > 0 ? (
                      <>
                        <select
                          aria-label={`Select open slot for ${entry.patientName}`}
                          value={chosenTime}
                          onChange={(e) =>
                            setSelectedSlots((prev) => ({
                              ...prev,
                              [entry.id]: e.target.value,
                            }))
                          }
                          className="rounded-xl border border-slate-900/12 bg-white/95 px-3 py-2.5 font-mono text-xs text-[#090E1A] focus:border-[#0F766E] focus:outline-none"
                        >
                          {openSlots.map((slot) => (
                            <option key={slot} value={slot}>
                              {slot}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            onPromote(entry.id, entry.preferredDate, chosenTime)
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#090E1A] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#1E293B] whitespace-nowrap cursor-pointer"
                        >
                          <span>Promote to Slot</span>
                          <ArrowUpRight className="h-3.5 w-3.5 text-teal-400" aria-hidden="true" />
                        </button>
                      </>
                    ) : (
                      <span className="text-xs font-medium text-slate-400">
                        No slots open on {entry.preferredDate}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
