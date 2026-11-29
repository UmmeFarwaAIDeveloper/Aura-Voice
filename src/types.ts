export type CallOutcome =
  | 'booked'
  | 'rescheduled'
  | 'cancelled'
  | 'waitlisted'
  | 'intake_completed'
  | 'answered_faq'
  | 'escalated_to_human';

export type WebhookStatus = 'sent' | 'failed_logged';
export type UrgencyLevel = 'critical' | 'high' | 'medium';

export interface SymptomIntake {
  chiefComplaint: string;
  duration: string;
  severity: 'mild' | 'moderate' | 'severe';
  medications: string;
  allergies: string;
  prepInstructions: string;
  triageRecommendation: string;
  recordedAt: string;
}

export interface Caller {
  id: string;
  name: string;
  phone: string;
  email: string;
  pastVisitNotes: string;
  lastVisitDate: string;
  totalVisits: number;
}

export interface Appointment {
  id: string;
  patientName: string;
  identifier: string;
  serviceType: string;
  date: string; // YYYY-MM-DD
  time: string; // e.g., "10:00 AM"
  status: 'Confirmed' | 'Completed' | 'Cancelled';
  createdAt: string;
  intake?: SymptomIntake;
}

export interface WaitlistEntry {
  id: string;
  patientName: string;
  identifier: string;
  serviceType: string;
  preferredDate: string; // YYYY-MM-DD
  preferredWindow: string;
  notes: string;
  status: 'Waiting' | 'Matched' | 'Promoted';
  createdAt: string;
}

export interface TranscriptLine {
  speaker: 'caller' | 'agent' | 'tool';
  text: string;
  timestamp: string;
}

export interface CallLog {
  id: string;
  callerName: string;
  timestamp: string;
  durationSec: number;
  outcome: CallOutcome;
  webhookStatus: WebhookStatus;
  webhookDetail: string;
  transcript: TranscriptLine[];
  extractedPayload: Record<string, unknown>;
}

export type AgentToolName =
  | 'lookup_caller'
  | 'check_available_slots'
  | 'book_appointment'
  | 'reschedule_appointment'
  | 'cancel_appointment'
  | 'join_waitlist'
  | 'record_symptom_intake'
  | 'escalate_to_human';

export interface ToolExecutionEvent {
  id: string;
  name: AgentToolName;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
  timestamp: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  toolsExecuted?: ToolExecutionEvent[];
}

export interface PriorityAlert {
  id: string;
  callerName: string;
  reason: string;
  urgencyLevel: UrgencyLevel;
  timestamp: string;
  webhookDetail: string;
}

export interface WebhookDispatchResult {
  ok: boolean;
  statusCode: number;
  statusText: string;
  attempts: number;
  simulated: boolean;
  error?: string;
}
