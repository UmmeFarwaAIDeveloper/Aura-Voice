import type { Appointment, CallLog, Caller, WaitlistEntry } from '../types';

function formatOffsetDate(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getInitialCallers(): Caller[] {
  return [
    {
      id: 'clr-101',
      name: 'Maya Lin',
      phone: '(415) 890-3341',
      email: 'maya.lin@example.com',
      pastVisitNotes:
        'Completed initial Telehealth Primary Care intake; prefers morning video slots and lab result summaries via portal.',
      lastVisitDate: formatOffsetDate(-18),
      totalVisits: 3,
    },
    {
      id: 'clr-102',
      name: 'Marcus Vance',
      phone: '(312) 449-8820',
      email: 'm.vance@example.com',
      pastVisitNotes:
        'Integrative Nutrition Consult for metabolic & glycemic optimization; follows a Mediterranean plant-forward plan.',
      lastVisitDate: formatOffsetDate(-12),
      totalVisits: 2,
    },
    {
      id: 'clr-103',
      name: 'Priya Nair',
      phone: '(646) 219-7704',
      email: 'priya.nair@example.com',
      pastVisitNotes:
        'Hormone & Longevity Panel baseline bloodwork reviewed; cleared for Q4 peptide & micronutrient follow-up.',
      lastVisitDate: formatOffsetDate(-7),
      totalVisits: 4,
    },
    {
      id: 'clr-104',
      name: 'Daniel Brooks',
      phone: '(206) 512-9043',
      email: 'd.brooks@example.com',
      pastVisitNotes:
        'Behavioral Therapy Session client since September; prefers late-afternoon telehealth visits after 3:00 PM.',
      lastVisitDate: formatOffsetDate(-5),
      totalVisits: 6,
    },
  ];
}

export function getInitialAppointments(): Appointment[] {
  const today = formatOffsetDate(0);
  const tomorrow = formatOffsetDate(1);
  const dayAfter = formatOffsetDate(2);

  return [
    {
      id: 'apt-201',
      patientName: 'Maya Lin',
      identifier: 'maya.lin@example.com',
      serviceType: 'Telehealth Primary Care',
      date: today,
      time: '10:00 AM',
      status: 'Confirmed',
      createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
      intake: {
        chiefComplaint: 'Persistent afternoon fatigue and mild dizziness over 5 days',
        duration: '5 days',
        severity: 'moderate',
        medications: 'Levothyroxine 50mcg daily, Vitamin D3 2000 IU',
        allergies: 'Penicillin (rash)',
        prepInstructions:
          'Have a recent home blood pressure reading ready and join from a quiet, well-lit room 5 minutes early.',
        triageRecommendation: 'Standard Telehealth Primary Care evaluation with thyroid panel review',
        recordedAt: new Date(Date.now() - 3600000 * 3).toISOString(),
      },
    },
    {
      id: 'apt-202',
      patientName: 'Marcus Vance',
      identifier: '(312) 449-8820',
      serviceType: 'Integrative Nutrition Consult',
      date: today,
      time: '2:30 PM',
      status: 'Confirmed',
      createdAt: new Date(Date.now() - 86400000).toISOString(),
      intake: {
        chiefComplaint: 'Post-meal glucose spikes and energy dips after lunch',
        duration: '2 weeks',
        severity: 'mild',
        medications: 'Magnesium Glycinate 200mg nightly',
        allergies: 'None reported',
        prepInstructions:
          'Keep your past 3 days of meal logs or CGM readings accessible during the video consultation.',
        triageRecommendation: 'Routine Integrative Nutrition Consult',
        recordedAt: new Date(Date.now() - 3600000 * 5).toISOString(),
      },
    },
    {
      id: 'apt-203',
      patientName: 'Priya Nair',
      identifier: 'priya.nair@example.com',
      serviceType: 'Hormone & Longevity Panel',
      date: tomorrow,
      time: '9:30 AM',
      status: 'Confirmed',
      createdAt: new Date(Date.now() - 43200000).toISOString(),
    },
    {
      id: 'apt-204',
      patientName: 'Daniel Brooks',
      identifier: '(206) 512-9043',
      serviceType: 'Behavioral Therapy Session',
      date: dayAfter,
      time: '4:00 PM',
      status: 'Confirmed',
      createdAt: new Date(Date.now() - 21600000).toISOString(),
    },
  ];
}

export function getInitialWaitlist(): WaitlistEntry[] {
  const today = formatOffsetDate(0);
  const tomorrow = formatOffsetDate(1);

  return [
    {
      id: 'wl-301',
      patientName: 'Sofia Martinez',
      identifier: 'sofia.m@example.com',
      serviceType: 'Telehealth Primary Care',
      preferredDate: today,
      preferredWindow: 'Morning (9:00 AM - 12:00 PM)',
      notes: 'Requested earlier morning opening if any 10 AM slot frees up.',
      status: 'Waiting',
      createdAt: new Date(Date.now() - 3600000 * 4).toISOString(),
    },
    {
      id: 'wl-302',
      patientName: 'Liam Chen',
      identifier: '(415) 701-8824',
      serviceType: 'Integrative Nutrition Consult',
      preferredDate: tomorrow,
      preferredWindow: 'Afternoon (1:00 PM - 4:30 PM)',
      notes: 'Flexible for any 30-minute afternoon cancellation.',
      status: 'Waiting',
      createdAt: new Date(Date.now() - 3600000 * 2).toISOString(),
    },
  ];
}

export function getInitialCallLogs(): CallLog[] {
  const today = formatOffsetDate(0);
  const tomorrow = formatOffsetDate(1);

  return [
    {
      id: 'call-904',
      callerName: 'Maya Lin',
      timestamp: new Date(Date.now() - 3600000 * 3).toISOString(),
      durationSec: 128,
      outcome: 'booked',
      webhookStatus: 'sent',
      webhookDetail: '200 OK - Sent',
      transcript: [
        {
          speaker: 'agent',
          text: 'Thank you for calling AuraWell Telehealth Clinic. This is AuraVoice. How can I assist you today?',
          timestamp: '09:14:02',
        },
        {
          speaker: 'caller',
          text: 'Hi, this is Maya Lin. I have been feeling fatigued and mildly dizzy for 5 days and want a Telehealth Primary Care visit today.',
          timestamp: '09:14:09',
        },
        {
          speaker: 'tool',
          text: 'lookup_caller("Maya Lin") -> Returning patient matched (3 prior visits)',
          timestamp: '09:14:10',
        },
        {
          speaker: 'tool',
          text: `check_available_slots("${today}") -> 15 slots open`,
          timestamp: '09:14:11',
        },
        {
          speaker: 'tool',
          text: `book_appointment("Maya Lin", "maya.lin@example.com", "Telehealth Primary Care", "${today}", "10:00 AM")`,
          timestamp: '09:14:22',
        },
        {
          speaker: 'tool',
          text: 'record_symptom_intake("Maya Lin", "Persistent afternoon fatigue and mild dizziness", "5 days", "moderate")',
          timestamp: '09:14:24',
        },
        {
          speaker: 'agent',
          text: 'You are confirmed for Telehealth Primary Care today at 10:00 AM, Maya. I have also attached your fatigue and medication intake summary for the clinician.',
          timestamp: '09:14:26',
        },
      ],
      extractedPayload: {
        event: 'appointment.booked_with_intake',
        clinic: 'AuraWell Telehealth & Wellness',
        patient: {
          full_name: 'Maya Lin',
          identifier: 'maya.lin@example.com',
          returning_patient: true,
        },
        appointment: {
          service_type: 'Telehealth Primary Care',
          date: today,
          time: '10:00 AM',
          status: 'Confirmed',
        },
        pre_visit_intake: {
          chief_complaint: 'Persistent afternoon fatigue and mild dizziness',
          duration: '5 days',
          severity: 'moderate',
          medications: 'Levothyroxine 50mcg daily, Vitamin D3 2000 IU',
          allergies: 'Penicillin (rash)',
        },
        webhook_delivery: '200 OK - Sent',
      },
    },
    {
      id: 'call-903',
      callerName: 'Elena Rostova',
      timestamp: new Date(Date.now() - 3600000 * 6).toISOString(),
      durationSec: 68,
      outcome: 'answered_faq',
      webhookStatus: 'sent',
      webhookDetail: 'Logged Locally',
      transcript: [
        {
          speaker: 'agent',
          text: 'Thank you for calling AuraWell Telehealth Clinic. How can I help you today?',
          timestamp: '08:05:11',
        },
        {
          speaker: 'caller',
          text: 'Hi, this is Elena Rostova. Do you accept Aetna PPO for the Hormone and Longevity Panel, and how much is self-pay?',
          timestamp: '08:05:18',
        },
        {
          speaker: 'tool',
          text: 'lookup_caller("Elena Rostova") -> New caller',
          timestamp: '08:05:19',
        },
        {
          speaker: 'agent',
          text: 'Yes, Elena, we accept Aetna PPO as well as HSA and FSA cards. For self-pay patients, the Hormone and Longevity Panel is 240 dollars including the lab requisition.',
          timestamp: '08:05:22',
        },
      ],
      extractedPayload: {
        event: 'call.faq_resolved',
        caller_name: 'Elena Rostova',
        topics: ['insurance_aetna_ppo', 'hormone_panel_pricing'],
        resolution: 'Provided PPO eligibility and $240 self-pay pricing',
        webhook_delivery: 'Logged Locally',
      },
    },
    {
      id: 'call-902',
      callerName: 'Arthur Pendelton',
      timestamp: new Date(Date.now() - 3600000 * 18).toISOString(),
      durationSec: 47,
      outcome: 'escalated_to_human',
      webhookStatus: 'sent',
      webhookDetail: '200 OK - Sent',
      transcript: [
        {
          speaker: 'agent',
          text: 'Thank you for calling AuraWell Telehealth Clinic. How may I assist you?',
          timestamp: '16:41:03',
        },
        {
          speaker: 'caller',
          text: 'This is Arthur Pendelton. I was billed twice on my HSA card for last week’s nutrition consult and I need to speak with a billing manager immediately.',
          timestamp: '16:41:11',
        },
        {
          speaker: 'tool',
          text: 'escalate_to_human("Arthur Pendelton", "Duplicate HSA charge billing dispute; requested manager", "high")',
          timestamp: '16:41:12',
        },
        {
          speaker: 'agent',
          text: 'I understand how frustrating a duplicate charge is, Arthur. I have flagged this as a high-priority billing escalation and connected your case directly to our billing supervisor.',
          timestamp: '16:41:15',
        },
      ],
      extractedPayload: {
        event: 'call.escalated_to_human',
        caller_name: 'Arthur Pendelton',
        urgency_level: 'high',
        reason: 'Duplicate HSA charge billing dispute; requested manager',
        assigned_queue: 'Billing Supervisor Priority Queue',
        webhook_delivery: '200 OK - Sent',
      },
    },
    {
      id: 'call-901',
      callerName: 'Priya Nair',
      timestamp: new Date(Date.now() - 3600000 * 27).toISOString(),
      durationSec: 94,
      outcome: 'booked',
      webhookStatus: 'sent',
      webhookDetail: '200 OK - Sent',
      transcript: [
        {
          speaker: 'agent',
          text: 'Welcome to AuraWell Telehealth Clinic. How can I help you today?',
          timestamp: '11:20:04',
        },
        {
          speaker: 'caller',
          text: 'Hi, Priya Nair here. Could I book my Hormone and Longevity Panel follow-up for tomorrow morning at 9:30 AM?',
          timestamp: '11:20:10',
        },
        {
          speaker: 'tool',
          text: 'lookup_caller("Priya Nair") -> Returning patient matched (4 prior visits)',
          timestamp: '11:20:11',
        },
        {
          speaker: 'tool',
          text: `check_available_slots("${tomorrow}") -> 9:30 AM available`,
          timestamp: '11:20:12',
        },
        {
          speaker: 'tool',
          text: `book_appointment("Priya Nair", "priya.nair@example.com", "Hormone & Longevity Panel", "${tomorrow}", "9:30 AM")`,
          timestamp: '11:20:14',
        },
        {
          speaker: 'agent',
          text: 'Good to hear from you again, Priya. You are all set for your Hormone and Longevity Panel tomorrow at 9:30 AM.',
          timestamp: '11:20:17',
        },
      ],
      extractedPayload: {
        event: 'appointment.booked',
        clinic: 'AuraWell Telehealth & Wellness',
        patient: {
          full_name: 'Priya Nair',
          identifier: 'priya.nair@example.com',
          returning_patient: true,
        },
        appointment: {
          service_type: 'Hormone & Longevity Panel',
          date: tomorrow,
          time: '9:30 AM',
          status: 'Confirmed',
        },
        webhook_delivery: '200 OK - Sent',
      },
    },
  ];
}
