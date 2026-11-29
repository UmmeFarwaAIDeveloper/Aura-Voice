import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import type { Appointment } from '../types';
import { CLINIC_TIME_SLOTS, getTodayIsoDate } from '../utils/storage';
import { renderHighlightedJson } from './CallLogsTab';

interface AppointmentsTabProps {
  appointments: Appointment[];
  onToggleStatus: (id: string) => void;
}

export function AppointmentsTab({ appointments, onToggleStatus }: AppointmentsTabProps) {
  const [search, setSearch] = useState('');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [inspectIntakeApt, setInspectIntakeApt] = useState<Appointment | null>(null);
  const [copied, setCopied] = useState(false);

  const today = getTodayIsoDate();

  useEffect(() => {
    if (!inspectIntakeApt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspectIntakeApt(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inspectIntakeApt]);

  const todayOpenCount = useMemo(() => {
    const bookedToday = appointments
      .filter((a) => a.date === today && a.status !== 'Cancelled')
      .map((a) => a.time.toUpperCase());
    return CLINIC_TIME_SLOTS.filter((slot) => !bookedToday.includes(slot.toUpperCase())).length;
  }, [appointments, today]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return appointments
      .filter((a) => {
        const matchesDate = !selectedDate || a.date === selectedDate;
        const matchesQuery =
          !q ||
          a.patientName.toLowerCase().includes(q) ||
          a.serviceType.toLowerCase().includes(q) ||
          a.identifier.toLowerCase().includes(q) ||
          (a.intake?.chiefComplaint.toLowerCase().includes(q) ?? false);
        return matchesDate && matchesQuery;
      })
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  }, [appointments, search, selectedDate]);

  const handleCopyIntakeJson = async () => {
    if (!inspectIntakeApt?.intake) return;
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          {
            appointment_id: inspectIntakeApt.id,
            patient_name: inspectIntakeApt.patientName,
            service_type: inspectIntakeApt.serviceType,
            scheduled_slot: `${inspectIntakeApt.date} ${inspectIntakeApt.time}`,
            pre_visit_symptom_intake: inspectIntakeApt.intake,
          },
          null,
          2
        )
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient, service, or symptom..."
              className="w-full rounded-xl border border-slate-900/12 bg-white/90 py-2.5 pl-9.5 pr-3.5 text-[13px] text-[#090E1A] placeholder:text-slate-400 focus:border-[#0F766E] focus:bg-white focus:outline-none"
            />
          </div>

          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            aria-label="Filter appointments by date"
            className="rounded-xl border border-slate-900/12 bg-white/90 px-3 py-2.5 font-mono text-xs text-slate-700 focus:border-[#0F766E] focus:bg-white focus:outline-none"
          />

          {selectedDate && (
            <button
              type="button"
              onClick={() => setSelectedDate('')}
              className="text-xs font-semibold text-[#0F766E] hover:text-teal-900 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-[13px] text-slate-600">
          <Clock className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
          <span>
            Today ({today}): <strong className="font-mono tabular-nums">{todayOpenCount}</strong> of{' '}
            <span className="font-mono tabular-nums">{CLINIC_TIME_SLOTS.length}</span> slots open
          </span>
        </div>
      </div>

      <div className="glass-subtle overflow-x-auto rounded-2xl">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <Calendar className="mx-auto h-7 w-7 text-slate-300" aria-hidden="true" />
            <p className="font-display mt-3 text-base font-semibold text-slate-700">
              No appointments match filter
            </p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">
              Ask AuraVoice to book, reschedule, or record pre-visit symptom intake.
            </p>
          </div>
        ) : (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-900/[0.08] bg-white/60 text-[11px] font-bold uppercase tracking-[0.06em] text-slate-500">
                <th className="px-6 py-4">Patient</th>
                <th className="px-5 py-4">Service Type</th>
                <th className="px-5 py-4">Date & Time</th>
                <th className="px-5 py-4">Pre-Visit Intake</th>
                <th className="px-5 py-4">Status</th>
                <th className="px-6 py-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-900/[0.07]">
              {filtered.map((apt) => (
                <tr key={apt.id} className="transition-colors hover:bg-white/90">
                  <td className="px-6 py-4.5">
                    <div className="space-y-1.5">
                      <div className="text-[14px] font-semibold text-[#090E1A]">
                        {apt.patientName}
                      </div>
                      <div className="text-xs text-slate-500">{apt.identifier}</div>
                    </div>
                  </td>
                  <td className="px-5 py-4.5 text-[13px] font-semibold text-slate-700">
                    {apt.serviceType}
                  </td>
                  <td className="px-5 py-4.5 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                    {apt.date} · {apt.time}
                  </td>
                  <td className="px-5 py-4.5">
                    {apt.intake ? (
                      <button
                        type="button"
                        onClick={() => setInspectIntakeApt(apt)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-teal-600/25 bg-teal-500/10 px-3 py-1.5 text-xs font-semibold text-[#0F766E] transition-colors hover:bg-teal-500/20 whitespace-nowrap cursor-pointer"
                      >
                        <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>View Intake JSON ({apt.intake.severity})</span>
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">Pending</span>
                    )}
                  </td>
                  <td className="px-5 py-4.5">
                    {apt.status === 'Cancelled' ? (
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300/70 bg-slate-100/80 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                        <XCircle className="h-3 w-3 text-slate-500" aria-hidden="true" />
                        <span>Cancelled</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                        <span>{apt.status}</span>
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4.5 text-right">
                    <button
                      type="button"
                      onClick={() => onToggleStatus(apt.id)}
                      className="text-xs font-semibold text-slate-600 hover:text-[#090E1A] underline-offset-2 hover:underline cursor-pointer whitespace-nowrap"
                    >
                      {apt.status === 'Cancelled' ? 'Restore' : 'Cancel'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Pre-Visit Symptom Intake JSON Inspector Drawer */}
      {inspectIntakeApt && inspectIntakeApt.intake && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#090E1A]/35 backdrop-blur-xs"
          onClick={() => setInspectIntakeApt(null)}
        >
          <aside
            aria-label="Pre-Visit Symptom Intake Inspector"
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-xl flex-col border-l border-white/60 bg-white/95 shadow-2xl backdrop-blur-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-900/[0.08] px-7 py-5">
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-bold text-[#090E1A]">
                  Pre-Visit Clinical Intake · {inspectIntakeApt.patientName}
                </h3>
                <p className="font-mono text-xs tabular-nums text-slate-500">
                  {inspectIntakeApt.serviceType} · {inspectIntakeApt.date} at{' '}
                  {inspectIntakeApt.time}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectIntakeApt(null)}
                aria-label="Close intake inspector"
                className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-900/5 hover:text-[#090E1A] cursor-pointer"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-7 py-6 space-y-6">
              <div className="glass-subtle rounded-xl p-4 space-y-3 text-xs">
                <div>
                  <span className="font-bold uppercase tracking-wider text-slate-400 text-[10px]">
                    Chief Complaint
                  </span>
                  <p className="mt-0.5 text-sm font-semibold text-[#090E1A]">
                    {inspectIntakeApt.intake.chiefComplaint}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <span className="font-bold uppercase tracking-wider text-slate-400 text-[10px]">
                      Duration
                    </span>
                    <p className="mt-0.5 font-medium text-slate-800">
                      {inspectIntakeApt.intake.duration}
                    </p>
                  </div>
                  <div>
                    <span className="font-bold uppercase tracking-wider text-slate-400 text-[10px]">
                      Severity
                    </span>
                    <p className="mt-0.5 font-semibold capitalize text-[#0F766E]">
                      {inspectIntakeApt.intake.severity}
                    </p>
                  </div>
                  <div>
                    <span className="font-bold uppercase tracking-wider text-slate-400 text-[10px]">
                      Medications
                    </span>
                    <p className="mt-0.5 text-slate-700">
                      {inspectIntakeApt.intake.medications}
                    </p>
                  </div>
                  <div>
                    <span className="font-bold uppercase tracking-wider text-slate-400 text-[10px]">
                      Allergies
                    </span>
                    <p className="mt-0.5 text-slate-700">
                      {inspectIntakeApt.intake.allergies}
                    </p>
                  </div>
                </div>

                <div className="border-t border-slate-900/[0.07] pt-3">
                  <span className="font-bold uppercase tracking-wider text-slate-400 text-[10px]">
                    Prep Instructions Sent
                  </span>
                  <p className="mt-0.5 leading-relaxed text-slate-700">
                    {inspectIntakeApt.intake.prepInstructions}
                  </p>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Structured Pre-Visit Intake JSON
                  </h4>
                  <button
                    type="button"
                    onClick={handleCopyIntakeJson}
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
                  <code>
                    {renderHighlightedJson({
                      appointment_id: inspectIntakeApt.id,
                      patient_name: inspectIntakeApt.patientName,
                      service_type: inspectIntakeApt.serviceType,
                      scheduled_slot: `${inspectIntakeApt.date} ${inspectIntakeApt.time}`,
                      pre_visit_symptom_intake: inspectIntakeApt.intake,
                    })}
                  </code>
                </pre>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
