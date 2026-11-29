import { CalendarCheck2, PhoneIncoming, ShieldAlert, Webhook } from 'lucide-react';
import type { Appointment, CallLog, WaitlistEntry } from '../types';

interface KpiStripProps {
  callLogs: CallLog[];
  appointments: Appointment[];
  waitlist: WaitlistEntry[];
}

export function KpiStrip({ callLogs, appointments, waitlist }: KpiStripProps) {
  const totalCalls = callLogs.length;
  const bookedAppointments = appointments.filter((a) => a.status !== 'Cancelled').length;
  const intakesAttached = appointments.filter(
    (a) => a.status !== 'Cancelled' && Boolean(a.intake)
  ).length;
  const escalations = callLogs.filter((c) => c.outcome === 'escalated_to_human').length;
  const activeWaitlist = waitlist.filter((w) => w.status !== 'Promoted').length;
  const webhookSuccessCount = callLogs.filter((c) => c.webhookStatus === 'sent').length;
  const webhookRate =
    totalCalls > 0 ? Math.round((webhookSuccessCount / totalCalls) * 100) : 100;

  const cards = [
    {
      label: 'Total Calls',
      value: String(totalCalls),
      subtext: `${activeWaitlist} active on smart waitlist`,
      icon: PhoneIncoming,
      iconColor: 'text-[#0F766E]',
      topGlow: 'from-[#0D9488] to-teal-300',
    },
    {
      label: 'Appointments Booked',
      value: String(bookedAppointments),
      subtext: `${intakesAttached} with pre-visit symptom intake`,
      icon: CalendarCheck2,
      iconColor: 'text-emerald-600',
      topGlow: 'from-emerald-500 to-teal-400',
    },
    {
      label: 'Human Escalations',
      value: String(escalations),
      subtext: 'Priority supervisor queue',
      icon: ShieldAlert,
      iconColor: escalations > 0 ? 'text-red-600' : 'text-slate-400',
      topGlow: escalations > 0 ? 'from-red-500 to-amber-400' : 'from-slate-300 to-slate-200',
    },
    {
      label: 'Webhook Success Rate',
      value: `${webhookRate}%`,
      subtext: `${webhookSuccessCount} of ${totalCalls} delivered or logged`,
      icon: Webhook,
      iconColor: 'text-sky-600',
      topGlow: 'from-sky-500 to-teal-400',
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="glass-card relative flex min-h-[148px] flex-col justify-between overflow-hidden rounded-2xl px-6 py-5.5 transition-transform duration-150 hover:-translate-y-0.5"
          >
            <div
              className={`absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r ${card.topGlow} opacity-85`}
              aria-hidden="true"
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">
                {card.label}
              </span>
              <Icon className={`h-4 w-4 shrink-0 ${card.iconColor}`} aria-hidden="true" />
            </div>
            <div className="font-display mt-3.5 text-[34px] leading-none font-bold tracking-[-0.02em] tabular-nums text-[#090E1A]">
              {card.value}
            </div>
            <p className="mt-3 text-[13px] leading-snug font-medium text-slate-600">
              {card.subtext}
            </p>
          </div>
        );
      })}
    </div>
  );
}
