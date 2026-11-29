import {
  getInitialAppointments,
  getInitialCallLogs,
  getInitialCallers,
  getInitialWaitlist,
} from '../data/seedData';
import type {
  Appointment,
  CallLog,
  Caller,
  PriorityAlert,
  SymptomIntake,
  TranscriptLine,
  UrgencyLevel,
  WaitlistEntry,
  WebhookDispatchResult,
} from '../types';

const STORAGE_KEYS = {
  CALLERS: 'auravoice_callers',
  APPOINTMENTS: 'auravoice_appointments',
  WAITLIST: 'auravoice_waitlist',
  CALL_LOGS: 'auravoice_call_logs',
  WEBHOOK_URL: 'auravoice_webhook_url',
} as const;

export const CLINIC_TIME_SLOTS = [
  '9:00 AM',
  '9:30 AM',
  '10:00 AM',
  '10:30 AM',
  '11:00 AM',
  '11:30 AM',
  '12:00 PM',
  '12:30 PM',
  '1:00 PM',
  '1:30 PM',
  '2:00 PM',
  '2:30 PM',
  '3:00 PM',
  '3:30 PM',
  '4:00 PM',
  '4:30 PM',
] as const;

function readJson<T>(key: string, fallback: () => T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      const initial = fallback();
      localStorage.setItem(key, JSON.stringify(initial));
      return initial;
    }
    return JSON.parse(raw) as T;
  } catch {
    const initial = fallback();
    localStorage.setItem(key, JSON.stringify(initial));
    return initial;
  }
}

export function loadCallers(): Caller[] {
  return readJson<Caller[]>(STORAGE_KEYS.CALLERS, getInitialCallers);
}

export function saveCallers(callers: Caller[]): void {
  localStorage.setItem(STORAGE_KEYS.CALLERS, JSON.stringify(callers));
}

export function loadAppointments(): Appointment[] {
  return readJson<Appointment[]>(STORAGE_KEYS.APPOINTMENTS, getInitialAppointments);
}

export function saveAppointments(appointments: Appointment[]): void {
  localStorage.setItem(STORAGE_KEYS.APPOINTMENTS, JSON.stringify(appointments));
}

export function loadWaitlist(): WaitlistEntry[] {
  return readJson<WaitlistEntry[]>(STORAGE_KEYS.WAITLIST, getInitialWaitlist);
}

export function saveWaitlist(waitlist: WaitlistEntry[]): void {
  localStorage.setItem(STORAGE_KEYS.WAITLIST, JSON.stringify(waitlist));
}

export function loadCallLogs(): CallLog[] {
  const logs = readJson<CallLog[]>(STORAGE_KEYS.CALL_LOGS, getInitialCallLogs);
  let migrated = false;
  const cleaned = logs.map((log) => {
    if (
      log.id === 'call-901' &&
      log.webhookDetail === '503 Service Unavailable - Logged Locally'
    ) {
      migrated = true;
      return {
        ...log,
        webhookStatus: 'sent' as const,
        webhookDetail: '200 OK - Sent',
        extractedPayload: {
          ...log.extractedPayload,
          webhook_delivery: '200 OK - Sent',
        },
      };
    }
    return log;
  });
  if (migrated) {
    saveCallLogs(cleaned);
  }
  return cleaned;
}

export function saveCallLogs(logs: CallLog[]): void {
  localStorage.setItem(STORAGE_KEYS.CALL_LOGS, JSON.stringify(logs));
}

export function loadWebhookUrl(): string {
  return localStorage.getItem(STORAGE_KEYS.WEBHOOK_URL) ?? '';
}

export function saveWebhookUrl(url: string): void {
  localStorage.setItem(STORAGE_KEYS.WEBHOOK_URL, url);
}

export function resetAllDemoData(): {
  callers: Caller[];
  appointments: Appointment[];
  waitlist: WaitlistEntry[];
  callLogs: CallLog[];
} {
  const callers = getInitialCallers();
  const appointments = getInitialAppointments();
  const waitlist = getInitialWaitlist();
  const callLogs = getInitialCallLogs();
  saveCallers(callers);
  saveAppointments(appointments);
  saveWaitlist(waitlist);
  saveCallLogs(callLogs);
  return { callers, appointments, waitlist, callLogs };
}

export function getTodayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatTimeClock(date: Date = new Date()): string {
  return date.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export async function dispatchWebhook(
  webhookUrl: string,
  payload: Record<string, unknown>
): Promise<WebhookDispatchResult> {
  if (!webhookUrl.trim()) {
    return {
      ok: true,
      statusCode: 200,
      statusText: 'Logged Locally',
      attempts: 0,
      simulated: true,
    };
  }
  try {
    const res = await fetch('/api/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ webhookUrl, payload }),
    });
    if (!res.ok) {
      return {
        ok: false,
        statusCode: res.status,
        statusText: `${res.status} Error - Logged Locally`,
        attempts: 1,
        simulated: false,
      };
    }
    return (await res.json()) as WebhookDispatchResult;
  } catch (err: unknown) {
    return {
      ok: false,
      statusCode: 0,
      statusText: 'Network Error - Logged Locally',
      attempts: 1,
      simulated: false,
      error: err instanceof Error ? err.message : 'Failed to reach webhook proxy',
    };
  }
}

function matchPatientQuery(queryRaw: string, name: string, identifier: string): boolean {
  const q = queryRaw.trim().toLowerCase();
  if (!q) return false;
  const digits = q.replace(/\D/g, '');
  const idLower = identifier.toLowerCase();
  const idDigits = identifier.replace(/\D/g, '');
  return (
    name.toLowerCase().includes(q) ||
    q.includes(name.toLowerCase()) ||
    idLower === q ||
    (digits.length >= 4 && idDigits.includes(digits))
  );
}

export function executeLookupCaller(identifier: string): {
  found: boolean;
  caller?: Caller;
  upcomingAppointments: Appointment[];
  waitlistEntries: WaitlistEntry[];
  message: string;
} {
  const query = identifier.trim().toLowerCase();
  const normalizedPhone = query.replace(/\D/g, '');
  const callers = loadCallers();
  const appointments = loadAppointments();
  const waitlist = loadWaitlist();

  const match = callers.find((c) => {
    const nameMatch = c.name.toLowerCase().includes(query) || query.includes(c.name.toLowerCase());
    const emailMatch = c.email.toLowerCase() === query;
    const cPhone = c.phone.replace(/\D/g, '');
    const phoneMatch = normalizedPhone.length >= 4 && cPhone.includes(normalizedPhone);
    return nameMatch || emailMatch || phoneMatch;
  });

  const activeAppointments = appointments.filter(
    (a) =>
      a.status === 'Confirmed' &&
      (match
        ? a.patientName.toLowerCase() === match.name.toLowerCase() ||
          a.identifier.toLowerCase() === match.email.toLowerCase()
        : matchPatientQuery(identifier, a.patientName, a.identifier))
  );

  const activeWaitlist = waitlist.filter(
    (w) =>
      w.status !== 'Promoted' &&
      (match
        ? w.patientName.toLowerCase() === match.name.toLowerCase()
        : matchPatientQuery(identifier, w.patientName, w.identifier))
  );

  if (!match && activeAppointments.length === 0) {
    return {
      found: false,
      upcomingAppointments: [],
      waitlistEntries: activeWaitlist,
      message: `No prior patient record matched "${identifier}". Treat as a new caller and collect full name plus phone or email before booking.`,
    };
  }

  const aptSummary =
    activeAppointments.length > 0
      ? ` Upcoming appointments: ${activeAppointments
          .map((a) => `${a.serviceType} on ${a.date} at ${a.time} (ID: ${a.id})`)
          .join('; ')}.`
      : ' No upcoming confirmed appointments.';

  if (!match) {
    return {
      found: true,
      upcomingAppointments: activeAppointments,
      waitlistEntries: activeWaitlist,
      message: `Found upcoming appointment(s) for "${identifier}".${aptSummary}`,
    };
  }

  return {
    found: true,
    caller: match,
    upcomingAppointments: activeAppointments,
    waitlistEntries: activeWaitlist,
    message: `Returning patient found: ${match.name} (${match.phone}, ${match.email}). Total prior visits: ${match.totalVisits}. Last visit: ${match.lastVisitDate}. Notes: ${match.pastVisitNotes}.${aptSummary}`,
  };
}

export function executeCheckAvailableSlots(date: string): {
  date: string;
  availableSlots: string[];
  bookedSlots: string[];
} {
  const appointments = loadAppointments();
  const bookedSlots = appointments
    .filter((a) => a.date === date && a.status !== 'Cancelled')
    .map((a) => a.time.toUpperCase());

  const availableSlots = CLINIC_TIME_SLOTS.filter(
    (slot) => !bookedSlots.includes(slot.toUpperCase())
  );

  return {
    date,
    availableSlots,
    bookedSlots,
  };
}

export async function executeBookAppointment(
  args: {
    full_name: string;
    identifier: string;
    service_type: string;
    date: string;
    time: string;
  },
  transcriptSoFar: TranscriptLine[],
  durationSec: number
): Promise<{
  success: boolean;
  appointment?: Appointment;
  callLog: CallLog;
  callers: Caller[];
  appointments: Appointment[];
  callLogs: CallLog[];
  message: string;
}> {
  const { full_name, identifier, service_type, date, time } = args;
  const appointments = loadAppointments();
  const callers = loadCallers();
  const callLogs = loadCallLogs();

  const slotConflict = appointments.find(
    (a) =>
      a.date === date &&
      a.status !== 'Cancelled' &&
      a.time.toLowerCase() === time.trim().toLowerCase()
  );

  if (slotConflict) {
    const open = executeCheckAvailableSlots(date).availableSlots;
    return {
      success: false,
      callLog: callLogs[0],
      callers,
      appointments,
      callLogs,
      message: `The ${time} slot on ${date} is already booked. Available slots on ${date} are: ${open.slice(0, 6).join(', ')}.`,
    };
  }

  const isEmail = identifier.includes('@');
  const query = full_name.trim().toLowerCase();
  const existingCallerIdx = callers.findIndex(
    (c) =>
      c.name.toLowerCase() === query ||
      (isEmail && c.email.toLowerCase() === identifier.trim().toLowerCase()) ||
      (!isEmail &&
        identifier.replace(/\D/g, '').length >= 4 &&
        c.phone.replace(/\D/g, '') === identifier.replace(/\D/g, ''))
  );

  let updatedCallers: Caller[];
  let returningPatient = false;

  if (existingCallerIdx >= 0) {
    returningPatient = true;
    const prev = callers[existingCallerIdx];
    const updatedCaller: Caller = {
      ...prev,
      phone: !isEmail && identifier.trim() ? identifier.trim() : prev.phone,
      email: isEmail && identifier.trim() ? identifier.trim() : prev.email,
      lastVisitDate: date,
      totalVisits: prev.totalVisits + 1,
      pastVisitNotes: `${prev.pastVisitNotes} Booked ${service_type} for ${date} at ${time}.`,
    };
    updatedCallers = callers.map((c, idx) => (idx === existingCallerIdx ? updatedCaller : c));
  } else {
    const newCaller: Caller = {
      id: `clr-${Date.now().toString().slice(-5)}`,
      name: full_name.trim(),
      phone: isEmail ? 'Not provided' : identifier.trim(),
      email: isEmail ? identifier.trim() : 'Not provided',
      pastVisitNotes: `New patient intake; scheduled ${service_type} for ${date} at ${time}.`,
      lastVisitDate: date,
      totalVisits: 1,
    };
    updatedCallers = [newCaller, ...callers];
  }
  saveCallers(updatedCallers);

  const newAppointment: Appointment = {
    id: `apt-${Date.now().toString().slice(-5)}`,
    patientName: full_name.trim(),
    identifier: identifier.trim(),
    serviceType: service_type.trim(),
    date,
    time: time.trim(),
    status: 'Confirmed',
    createdAt: new Date().toISOString(),
  };

  const updatedAppointments = [newAppointment, ...appointments];
  saveAppointments(updatedAppointments);

  const webhookUrl = loadWebhookUrl();
  const webhookPayload: Record<string, unknown> = {
    event: 'appointment.booked',
    clinic: 'AuraWell Telehealth & Wellness',
    timestamp: new Date().toISOString(),
    patient: {
      full_name: full_name.trim(),
      identifier: identifier.trim(),
      returning_patient: returningPatient,
    },
    appointment: {
      id: newAppointment.id,
      service_type: service_type.trim(),
      date,
      time: time.trim(),
      status: 'Confirmed',
    },
  };

  const webhookResult = await dispatchWebhook(webhookUrl, webhookPayload);
  const webhookStatus = webhookResult.ok ? 'sent' : 'failed_logged';

  const toolLine: TranscriptLine = {
    speaker: 'tool',
    text: `book_appointment("${full_name}", "${identifier}", "${service_type}", "${date}", "${time}") -> ${webhookResult.statusText}`,
    timestamp: formatTimeClock(),
  };

  const newCallLog: CallLog = {
    id: `call-${Date.now().toString().slice(-5)}`,
    callerName: full_name.trim(),
    timestamp: new Date().toISOString(),
    durationSec: Math.max(durationSec, 24),
    outcome: 'booked',
    webhookStatus,
    webhookDetail: webhookResult.statusText,
    transcript: [...transcriptSoFar, toolLine],
    extractedPayload: {
      ...webhookPayload,
      webhook_delivery: webhookResult.statusText,
      webhook_attempts: webhookResult.attempts,
    },
  };

  const updatedLogs = [newCallLog, ...callLogs];
  saveCallLogs(updatedLogs);

  return {
    success: true,
    appointment: newAppointment,
    callLog: newCallLog,
    callers: updatedCallers,
    appointments: updatedAppointments,
    callLogs: updatedLogs,
    message: `Appointment confirmed for ${full_name} (${service_type}) on ${date} at ${time}. Webhook status: ${webhookResult.statusText}.`,
  };
}

export async function executeRescheduleAppointment(
  args: {
    patient_identifier: string;
    current_date?: string;
    new_date: string;
    new_time: string;
  },
  transcriptSoFar: TranscriptLine[],
  durationSec: number
): Promise<{
  success: boolean;
  appointment?: Appointment;
  appointments: Appointment[];
  waitlist: WaitlistEntry[];
  callLog?: CallLog;
  callLogs: CallLog[];
  waitlistMatch?: WaitlistEntry;
  message: string;
}> {
  const { patient_identifier, current_date, new_date, new_time } = args;
  const appointments = loadAppointments();
  const waitlist = loadWaitlist();
  const callLogs = loadCallLogs();

  const target = appointments.find(
    (a) =>
      a.status === 'Confirmed' &&
      (!current_date || a.date === current_date) &&
      (a.id.toLowerCase() === patient_identifier.trim().toLowerCase() ||
        matchPatientQuery(patient_identifier, a.patientName, a.identifier))
  );

  if (!target) {
    return {
      success: false,
      appointments,
      waitlist,
      callLogs,
      message: `No active confirmed appointment found for "${patient_identifier}"${
        current_date ? ` on ${current_date}` : ''
      }. Ask the caller to verify their name or email.`,
    };
  }

  const slotConflict = appointments.find(
    (a) =>
      a.id !== target.id &&
      a.date === new_date &&
      a.status !== 'Cancelled' &&
      a.time.toLowerCase() === new_time.trim().toLowerCase()
  );

  if (slotConflict) {
    const open = executeCheckAvailableSlots(new_date).availableSlots;
    return {
      success: false,
      appointments,
      waitlist,
      callLogs,
      message: `The ${new_time} slot on ${new_date} is already booked. Open slots on ${new_date} include: ${open
        .slice(0, 6)
        .join(', ')}.`,
    };
  }

  const previousDate = target.date;
  const previousTime = target.time;
  const updatedApt: Appointment = {
    ...target,
    date: new_date,
    time: new_time.trim(),
  };

  const updatedAppointments = appointments.map((a) =>
    a.id === target.id ? updatedApt : a
  );
  saveAppointments(updatedAppointments);

  // Check if freeing previousDate created a Smart Waitlist match
  const matchedWaitlist = waitlist.find(
    (w) => w.status === 'Waiting' && w.preferredDate === previousDate
  );
  const updatedWaitlist = matchedWaitlist
    ? waitlist.map((w) =>
        w.id === matchedWaitlist.id ? { ...w, status: 'Matched' as const } : w
      )
    : waitlist;
  if (matchedWaitlist) {
    saveWaitlist(updatedWaitlist);
  }

  const webhookUrl = loadWebhookUrl();
  const webhookPayload: Record<string, unknown> = {
    event: 'appointment.rescheduled',
    clinic: 'AuraWell Telehealth & Wellness',
    timestamp: new Date().toISOString(),
    patient_name: target.patientName,
    appointment_id: target.id,
    service_type: target.serviceType,
    previous_slot: { date: previousDate, time: previousTime },
    new_slot: { date: new_date, time: new_time.trim() },
    waitlist_backfill_candidate: matchedWaitlist ? matchedWaitlist.patientName : null,
  };

  const webhookResult = await dispatchWebhook(webhookUrl, webhookPayload);
  const webhookStatus = webhookResult.ok ? 'sent' : 'failed_logged';

  const toolLine: TranscriptLine = {
    speaker: 'tool',
    text: `reschedule_appointment("${target.patientName}", "${previousDate} ${previousTime}" -> "${new_date} ${new_time}") -> ${webhookResult.statusText}`,
    timestamp: formatTimeClock(),
  };

  const newCallLog: CallLog = {
    id: `call-${Date.now().toString().slice(-5)}`,
    callerName: target.patientName,
    timestamp: new Date().toISOString(),
    durationSec: Math.max(durationSec, 20),
    outcome: 'rescheduled',
    webhookStatus,
    webhookDetail: webhookResult.statusText,
    transcript: [...transcriptSoFar, toolLine],
    extractedPayload: {
      ...webhookPayload,
      webhook_delivery: webhookResult.statusText,
      webhook_attempts: webhookResult.attempts,
    },
  };

  const updatedLogs = [newCallLog, ...callLogs];
  saveCallLogs(updatedLogs);

  return {
    success: true,
    appointment: updatedApt,
    appointments: updatedAppointments,
    waitlist: updatedWaitlist,
    callLog: newCallLog,
    callLogs: updatedLogs,
    waitlistMatch: matchedWaitlist,
    message: `Rescheduled ${target.patientName}'s ${target.serviceType} from ${previousDate} at ${previousTime} to ${new_date} at ${new_time}.${
      matchedWaitlist
        ? ` Smart Waitlist alert: ${matchedWaitlist.patientName} is waiting for ${previousDate} and has been flagged as Matched.`
        : ''
    }`,
  };
}

export async function executeCancelAppointment(
  args: {
    patient_identifier: string;
    date?: string;
    reason?: string;
  },
  transcriptSoFar: TranscriptLine[],
  durationSec: number
): Promise<{
  success: boolean;
  appointments: Appointment[];
  waitlist: WaitlistEntry[];
  callLog?: CallLog;
  callLogs: CallLog[];
  waitlistMatch?: WaitlistEntry;
  message: string;
}> {
  const { patient_identifier, date, reason } = args;
  const appointments = loadAppointments();
  const waitlist = loadWaitlist();
  const callLogs = loadCallLogs();

  const target = appointments.find(
    (a) =>
      a.status === 'Confirmed' &&
      (!date || a.date === date) &&
      (a.id.toLowerCase() === patient_identifier.trim().toLowerCase() ||
        matchPatientQuery(patient_identifier, a.patientName, a.identifier))
  );

  if (!target) {
    return {
      success: false,
      appointments,
      waitlist,
      callLogs,
      message: `No active confirmed appointment found to cancel for "${patient_identifier}".`,
    };
  }

  const updatedAppointments = appointments.map((a) =>
    a.id === target.id ? { ...a, status: 'Cancelled' as const } : a
  );
  saveAppointments(updatedAppointments);

  const matchedWaitlist = waitlist.find(
    (w) => w.status === 'Waiting' && w.preferredDate === target.date
  );
  const updatedWaitlist = matchedWaitlist
    ? waitlist.map((w) =>
        w.id === matchedWaitlist.id ? { ...w, status: 'Matched' as const } : w
      )
    : waitlist;
  if (matchedWaitlist) {
    saveWaitlist(updatedWaitlist);
  }

  const webhookUrl = loadWebhookUrl();
  const webhookPayload: Record<string, unknown> = {
    event: 'appointment.cancelled',
    clinic: 'AuraWell Telehealth & Wellness',
    timestamp: new Date().toISOString(),
    patient_name: target.patientName,
    appointment_id: target.id,
    service_type: target.serviceType,
    freed_slot: { date: target.date, time: target.time },
    reason: reason?.trim() || 'Caller requested cancellation',
    waitlist_backfill_candidate: matchedWaitlist ? matchedWaitlist.patientName : null,
  };

  const webhookResult = await dispatchWebhook(webhookUrl, webhookPayload);
  const webhookStatus = webhookResult.ok ? 'sent' : 'failed_logged';

  const toolLine: TranscriptLine = {
    speaker: 'tool',
    text: `cancel_appointment("${target.patientName}", "${target.date} ${target.time}") -> ${webhookResult.statusText}`,
    timestamp: formatTimeClock(),
  };

  const newCallLog: CallLog = {
    id: `call-${Date.now().toString().slice(-5)}`,
    callerName: target.patientName,
    timestamp: new Date().toISOString(),
    durationSec: Math.max(durationSec, 18),
    outcome: 'cancelled',
    webhookStatus,
    webhookDetail: webhookResult.statusText,
    transcript: [...transcriptSoFar, toolLine],
    extractedPayload: {
      ...webhookPayload,
      webhook_delivery: webhookResult.statusText,
      webhook_attempts: webhookResult.attempts,
    },
  };

  const updatedLogs = [newCallLog, ...callLogs];
  saveCallLogs(updatedLogs);

  return {
    success: true,
    appointments: updatedAppointments,
    waitlist: updatedWaitlist,
    callLog: newCallLog,
    callLogs: updatedLogs,
    waitlistMatch: matchedWaitlist,
    message: `Cancelled ${target.patientName}'s ${target.serviceType} on ${target.date} at ${target.time}.${
      matchedWaitlist
        ? ` Smart Waitlist match found: ${matchedWaitlist.patientName} (${matchedWaitlist.preferredWindow}) was flagged for backfill.`
        : ''
    }`,
  };
}

export async function executeJoinWaitlist(
  args: {
    full_name: string;
    identifier: string;
    service_type: string;
    preferred_date: string;
    preferred_window: string;
    notes?: string;
  },
  transcriptSoFar: TranscriptLine[],
  durationSec: number
): Promise<{
  entry: WaitlistEntry;
  waitlist: WaitlistEntry[];
  callLog: CallLog;
  callLogs: CallLog[];
  message: string;
}> {
  const { full_name, identifier, service_type, preferred_date, preferred_window, notes } = args;
  const waitlist = loadWaitlist();
  const callLogs = loadCallLogs();

  const newEntry: WaitlistEntry = {
    id: `wl-${Date.now().toString().slice(-5)}`,
    patientName: full_name.trim(),
    identifier: identifier.trim(),
    serviceType: service_type.trim(),
    preferredDate: preferred_date,
    preferredWindow: preferred_window.trim() || 'Anytime',
    notes: notes?.trim() || 'Added via AuraVoice waitlist automation',
    status: 'Waiting',
    createdAt: new Date().toISOString(),
  };

  const updatedWaitlist = [newEntry, ...waitlist];
  saveWaitlist(updatedWaitlist);

  const webhookUrl = loadWebhookUrl();
  const webhookPayload: Record<string, unknown> = {
    event: 'waitlist.joined',
    clinic: 'AuraWell Telehealth & Wellness',
    timestamp: new Date().toISOString(),
    waitlist_entry: newEntry,
  };

  const webhookResult = await dispatchWebhook(webhookUrl, webhookPayload);
  const webhookStatus = webhookResult.ok ? 'sent' : 'failed_logged';

  const toolLine: TranscriptLine = {
    speaker: 'tool',
    text: `join_waitlist("${full_name}", "${service_type}", "${preferred_date}", "${preferred_window}") -> ${webhookResult.statusText}`,
    timestamp: formatTimeClock(),
  };

  const newCallLog: CallLog = {
    id: `call-${Date.now().toString().slice(-5)}`,
    callerName: full_name.trim(),
    timestamp: new Date().toISOString(),
    durationSec: Math.max(durationSec, 20),
    outcome: 'waitlisted',
    webhookStatus,
    webhookDetail: webhookResult.statusText,
    transcript: [...transcriptSoFar, toolLine],
    extractedPayload: {
      ...webhookPayload,
      webhook_delivery: webhookResult.statusText,
      webhook_attempts: webhookResult.attempts,
    },
  };

  const updatedLogs = [newCallLog, ...callLogs];
  saveCallLogs(updatedLogs);

  return {
    entry: newEntry,
    waitlist: updatedWaitlist,
    callLog: newCallLog,
    callLogs: updatedLogs,
    message: `Added ${full_name} to the Smart Waitlist for ${service_type} on ${preferred_date} (${preferred_window}).`,
  };
}

function buildPrepInstructions(serviceType: string): string {
  const lower = serviceType.toLowerCase();
  if (lower.includes('hormone') || lower.includes('longevity') || lower.includes('panel')) {
    return 'Fast for 8 to 10 hours (water permitted) prior to your baseline lab draw and avoid biotin supplements for 48 hours.';
  }
  if (lower.includes('nutrition')) {
    return 'Bring your past 3 days of meal logs, supplements list, and any recent lab or glucose readings.';
  }
  if (lower.includes('therapy') || lower.includes('behavioral')) {
    return 'Join from a private, quiet space with stable Wi-Fi 5 minutes prior to your session start.';
  }
  return 'Have a recent temperature or blood pressure reading ready if available, and join the video link 5 minutes early.';
}

export async function executeRecordSymptomIntake(
  args: {
    patient_identifier: string;
    chief_complaint: string;
    duration: string;
    severity: 'mild' | 'moderate' | 'severe';
    medications?: string;
    allergies?: string;
  },
  transcriptSoFar: TranscriptLine[],
  durationSec: number
): Promise<{
  intake: SymptomIntake;
  attachedAppointment?: Appointment;
  appointments: Appointment[];
  callLog: CallLog;
  callLogs: CallLog[];
  message: string;
}> {
  const { patient_identifier, chief_complaint, duration, severity, medications, allergies } = args;
  const appointments = loadAppointments();
  const callLogs = loadCallLogs();

  const normalizedSeverity: SymptomIntake['severity'] =
    severity === 'mild' || severity === 'moderate' || severity === 'severe'
      ? severity
      : 'moderate';

  const targetApt = appointments.find(
    (a) =>
      a.status === 'Confirmed' &&
      (a.id.toLowerCase() === patient_identifier.trim().toLowerCase() ||
        matchPatientQuery(patient_identifier, a.patientName, a.identifier))
  );

  const prepInstructions = buildPrepInstructions(targetApt?.serviceType || 'Primary Care');
  const triageRecommendation =
    normalizedSeverity === 'severe'
      ? 'Expedited Urgent Triage review recommended; verify red-flag absence'
      : normalizedSeverity === 'moderate'
      ? 'Standard clinician review with pre-visit symptom summary attached'
      : 'Routine wellness or follow-up evaluation';

  const intake: SymptomIntake = {
    chiefComplaint: chief_complaint.trim(),
    duration: duration.trim(),
    severity: normalizedSeverity,
    medications: medications?.trim() || 'None reported',
    allergies: allergies?.trim() || 'None reported',
    prepInstructions,
    triageRecommendation,
    recordedAt: new Date().toISOString(),
  };

  let updatedAppointments = appointments;
  if (targetApt) {
    updatedAppointments = appointments.map((a) =>
      a.id === targetApt.id ? { ...a, intake } : a
    );
    saveAppointments(updatedAppointments);
  }

  const callerName = targetApt?.patientName || patient_identifier.trim() || 'Clinic Caller';

  const webhookUrl = loadWebhookUrl();
  const webhookPayload: Record<string, unknown> = {
    event: 'clinical.symptom_intake_recorded',
    clinic: 'AuraWell Telehealth & Wellness',
    timestamp: new Date().toISOString(),
    patient_name: callerName,
    appointment_id: targetApt?.id ?? null,
    service_type: targetApt?.serviceType ?? 'Pre-Visit Triage',
    pre_visit_symptom_intake: intake,
  };

  const webhookResult = await dispatchWebhook(webhookUrl, webhookPayload);
  const webhookStatus = webhookResult.ok ? 'sent' : 'failed_logged';

  const toolLine: TranscriptLine = {
    speaker: 'tool',
    text: `record_symptom_intake("${callerName}", "${chief_complaint}", "${duration}", "${normalizedSeverity}") -> ${webhookResult.statusText}`,
    timestamp: formatTimeClock(),
  };

  const newCallLog: CallLog = {
    id: `call-${Date.now().toString().slice(-5)}`,
    callerName,
    timestamp: new Date().toISOString(),
    durationSec: Math.max(durationSec, 24),
    outcome: 'intake_completed',
    webhookStatus,
    webhookDetail: webhookResult.statusText,
    transcript: [...transcriptSoFar, toolLine],
    extractedPayload: {
      ...webhookPayload,
      webhook_delivery: webhookResult.statusText,
      webhook_attempts: webhookResult.attempts,
    },
  };

  const updatedLogs = [newCallLog, ...callLogs];
  saveCallLogs(updatedLogs);

  return {
    intake,
    attachedAppointment: targetApt ? { ...targetApt, intake } : undefined,
    appointments: updatedAppointments,
    callLog: newCallLog,
    callLogs: updatedLogs,
    message: `Pre-visit symptom intake JSON recorded for ${callerName}${
      targetApt ? ` and attached to ${targetApt.serviceType} (${targetApt.date} ${targetApt.time})` : ''
    }. Prep guidance: ${prepInstructions}`,
  };
}

export function promoteWaitlistEntry(
  waitlistId: string,
  date: string,
  time: string
): {
  appointment: Appointment;
  appointments: Appointment[];
  waitlist: WaitlistEntry[];
} | null {
  const waitlist = loadWaitlist();
  const appointments = loadAppointments();
  const entry = waitlist.find((w) => w.id === waitlistId);
  if (!entry) return null;

  const newAppointment: Appointment = {
    id: `apt-${Date.now().toString().slice(-5)}`,
    patientName: entry.patientName,
    identifier: entry.identifier,
    serviceType: entry.serviceType,
    date,
    time,
    status: 'Confirmed',
    createdAt: new Date().toISOString(),
  };

  const updatedAppointments = [newAppointment, ...appointments];
  const updatedWaitlist = waitlist.map((w) =>
    w.id === waitlistId ? { ...w, status: 'Promoted' as const } : w
  );

  saveAppointments(updatedAppointments);
  saveWaitlist(updatedWaitlist);

  return {
    appointment: newAppointment,
    appointments: updatedAppointments,
    waitlist: updatedWaitlist,
  };
}

export async function executeEscalateToHuman(
  args: {
    caller_name: string;
    reason: string;
    urgency_level: UrgencyLevel;
  },
  transcriptSoFar: TranscriptLine[],
  durationSec: number
): Promise<{
  alert: PriorityAlert;
  callLog: CallLog;
  callLogs: CallLog[];
  message: string;
}> {
  const { caller_name, reason, urgency_level } = args;
  const callLogs = loadCallLogs();
  const webhookUrl = loadWebhookUrl();

  const normalizedUrgency: UrgencyLevel =
    urgency_level === 'critical' || urgency_level === 'high' || urgency_level === 'medium'
      ? urgency_level
      : 'high';

  const webhookPayload: Record<string, unknown> = {
    event: 'call.escalated_to_human',
    clinic: 'AuraWell Telehealth & Wellness',
    timestamp: new Date().toISOString(),
    caller_name: caller_name.trim() || 'Unknown Caller',
    urgency_level: normalizedUrgency,
    reason: reason.trim(),
    assigned_queue:
      normalizedUrgency === 'critical'
        ? 'On-Call Clinical Triage Lead'
        : 'Care Operations Supervisor Queue',
  };

  const webhookResult = await dispatchWebhook(webhookUrl, webhookPayload);
  const webhookStatus = webhookResult.ok ? 'sent' : 'failed_logged';

  const toolLine: TranscriptLine = {
    speaker: 'tool',
    text: `escalate_to_human("${caller_name}", "${reason}", "${normalizedUrgency}") -> ${webhookResult.statusText}`,
    timestamp: formatTimeClock(),
  };

  const newCallLog: CallLog = {
    id: `call-${Date.now().toString().slice(-5)}`,
    callerName: caller_name.trim() || 'Unknown Caller',
    timestamp: new Date().toISOString(),
    durationSec: Math.max(durationSec, 18),
    outcome: 'escalated_to_human',
    webhookStatus,
    webhookDetail: webhookResult.statusText,
    transcript: [...transcriptSoFar, toolLine],
    extractedPayload: {
      ...webhookPayload,
      webhook_delivery: webhookResult.statusText,
      webhook_attempts: webhookResult.attempts,
    },
  };

  const updatedLogs = [newCallLog, ...callLogs];
  saveCallLogs(updatedLogs);

  const alert: PriorityAlert = {
    id: `alert-${Date.now().toString().slice(-5)}`,
    callerName: newCallLog.callerName,
    reason: reason.trim(),
    urgencyLevel: normalizedUrgency,
    timestamp: new Date().toISOString(),
    webhookDetail: webhookResult.statusText,
  };

  return {
    alert,
    callLog: newCallLog,
    callLogs: updatedLogs,
    message: `Escalation logged (${normalizedUrgency.toUpperCase()}) for ${newCallLog.callerName}. Priority supervisor alert triggered. Webhook: ${webhookResult.statusText}.`,
  };
}

export function logFaqSession(
  callerName: string,
  transcript: TranscriptLine[],
  durationSec: number
): CallLog[] {
  const callLogs = loadCallLogs();
  const newCallLog: CallLog = {
    id: `call-${Date.now().toString().slice(-5)}`,
    callerName: callerName.trim() || 'Clinic Caller',
    timestamp: new Date().toISOString(),
    durationSec: Math.max(durationSec, 15),
    outcome: 'answered_faq',
    webhookStatus: 'sent',
    webhookDetail: 'Logged Locally',
    transcript,
    extractedPayload: {
      event: 'call.faq_resolved',
      caller_name: callerName.trim() || 'Clinic Caller',
      turns: transcript.filter((t) => t.speaker === 'caller').length,
      resolution: 'Answered clinic inquiry without booking or escalation',
      webhook_delivery: 'Logged Locally',
    },
  };
  const updated = [newCallLog, ...callLogs];
  saveCallLogs(updated);
  return updated;
}
