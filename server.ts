import 'dotenv/config';
import { createHash } from 'crypto';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type Content,
  type FunctionDeclaration,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

let cachedAiClient: GoogleGenAI | null = null;
let cachedAiBetaClient: GoogleGenAI | null = null;

function requireApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.'
    );
  }
  return apiKey;
}

function getAiClient(): GoogleGenAI {
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey: requireApiKey(),
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

function getAiBetaClient(): GoogleGenAI {
  if (!cachedAiBetaClient) {
    cachedAiBetaClient = new GoogleGenAI({
      apiKey: requireApiKey(),
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiBetaClient;
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('DEADLINE_EXCEEDED')
  );
}

async function withFastRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < maxAttempts; i++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastErr = err;
      if (i + 1 < maxAttempts && isTransientError(err)) {
        await new Promise((r) => setTimeout(r, 200 * (i + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

const lookupCallerDecl: FunctionDeclaration = {
  name: 'lookup_caller',
  description:
    'Search stored clinic caller memory by full name, phone number, or email address to retrieve past visit notes and contact details.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      identifier: {
        type: Type.STRING,
        description:
          'Patient name, phone number, or email address (e.g., "Maya Lin", "415-890-3341", "maya.lin@example.com").',
      },
    },
    required: ['identifier'],
  },
};

const checkAvailableSlotsDecl: FunctionDeclaration = {
  name: 'check_available_slots',
  description:
    'Check open 30-minute appointment slots between 9:00 AM and 5:00 PM for a given date.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      date: {
        type: Type.STRING,
        description: 'Target appointment date in YYYY-MM-DD format.',
      },
    },
    required: ['date'],
  },
};

const bookAppointmentDecl: FunctionDeclaration = {
  name: 'book_appointment',
  description:
    'Book and confirm a clinic appointment, save or update the patient profile, record a structured call log, and dispatch the webhook.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      full_name: {
        type: Type.STRING,
        description: 'Patient full name.',
      },
      identifier: {
        type: Type.STRING,
        description: 'Patient phone number or email address for confirmation.',
      },
      service_type: {
        type: Type.STRING,
        description:
          'Clinic service type (e.g., "Telehealth Primary Care", "Integrative Nutrition Consult", "Behavioral Therapy Session", "Hormone & Longevity Panel", "Urgent Triage Follow-up").',
      },
      date: {
        type: Type.STRING,
        description: 'Confirmed appointment date in YYYY-MM-DD format.',
      },
      time: {
        type: Type.STRING,
        description: 'Confirmed appointment slot time (e.g., "10:30 AM", "2:00 PM").',
      },
    },
    required: ['full_name', 'identifier', 'service_type', 'date', 'time'],
  },
};

const rescheduleAppointmentDecl: FunctionDeclaration = {
  name: 'reschedule_appointment',
  description:
    'Move an existing confirmed clinic appointment for a patient to a new available date and time slot, and check if the freed slot matches a waitlisted patient.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      patient_identifier: {
        type: Type.STRING,
        description: 'Patient full name, phone, email, or appointment ID.',
      },
      current_date: {
        type: Type.STRING,
        description: 'Optional current scheduled date (YYYY-MM-DD) if known.',
      },
      new_date: {
        type: Type.STRING,
        description: 'New target appointment date in YYYY-MM-DD format.',
      },
      new_time: {
        type: Type.STRING,
        description: 'New confirmed time slot (e.g., "3:00 PM").',
      },
    },
    required: ['patient_identifier', 'new_date', 'new_time'],
  },
};

const cancelAppointmentDecl: FunctionDeclaration = {
  name: 'cancel_appointment',
  description:
    'Cancel an existing confirmed appointment for a patient and immediately check the Smart Waitlist for backfill candidates.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      patient_identifier: {
        type: Type.STRING,
        description: 'Patient full name, phone, email, or appointment ID.',
      },
      date: {
        type: Type.STRING,
        description: 'Optional appointment date (YYYY-MM-DD) to narrow down the booking.',
      },
      reason: {
        type: Type.STRING,
        description: 'Brief cancellation reason if provided by caller.',
      },
    },
    required: ['patient_identifier'],
  },
};

const joinWaitlistDecl: FunctionDeclaration = {
  name: 'join_waitlist',
  description:
    'Add a caller to the Smart Waitlist when their preferred date or time window is unavailable or they want an earlier cancellation opening.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      full_name: {
        type: Type.STRING,
        description: 'Caller full name.',
      },
      identifier: {
        type: Type.STRING,
        description: 'Phone number or email address for waitlist notification.',
      },
      service_type: {
        type: Type.STRING,
        description: 'Requested clinic service type.',
      },
      preferred_date: {
        type: Type.STRING,
        description: 'Preferred date in YYYY-MM-DD format.',
      },
      preferred_window: {
        type: Type.STRING,
        description:
          'Preferred time window (e.g., "Morning (9:00 AM - 12:00 PM)", "Afternoon (1:00 PM - 4:30 PM)", "Anytime").',
      },
      notes: {
        type: Type.STRING,
        description: 'Any scheduling flexibility or urgency notes.',
      },
    },
    required: ['full_name', 'identifier', 'service_type', 'preferred_date', 'preferred_window'],
  },
};

const recordSymptomIntakeDecl: FunctionDeclaration = {
  name: 'record_symptom_intake',
  description:
    'Capture structured pre-visit clinical symptom intake JSON (chief complaint, duration, severity, medications, allergies) and attach prep instructions to the patient appointment.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      patient_identifier: {
        type: Type.STRING,
        description: 'Patient full name, phone, email, or appointment ID.',
      },
      chief_complaint: {
        type: Type.STRING,
        description: 'Primary symptoms or clinical reason for visit.',
      },
      duration: {
        type: Type.STRING,
        description: 'How long symptoms have lasted (e.g., "3 days", "2 weeks").',
      },
      severity: {
        type: Type.STRING,
        description: 'Symptom severity: "mild", "moderate", or "severe".',
      },
      medications: {
        type: Type.STRING,
        description: 'Current medications/supplements, or "None reported".',
      },
      allergies: {
        type: Type.STRING,
        description: 'Known drug or food allergies, or "None reported".',
      },
    },
    required: ['patient_identifier', 'chief_complaint', 'duration', 'severity'],
  },
};

const escalateToHumanDecl: FunctionDeclaration = {
  name: 'escalate_to_human',
  description:
    'Immediately escalate the call to a human care coordinator or on-call clinician when a caller reports a medical emergency, billing dispute, or explicitly requests a manager.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      caller_name: {
        type: Type.STRING,
        description: 'Caller full name, or "Unknown Caller" if not yet provided.',
      },
      reason: {
        type: Type.STRING,
        description: 'Clear summary of the medical emergency, billing dispute, or escalation request.',
      },
      urgency_level: {
        type: Type.STRING,
        description: 'Severity level: "critical", "high", or "medium".',
      },
    },
    required: ['caller_name', 'reason', 'urgency_level'],
  },
};

const CLINIC_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  lookupCallerDecl,
  checkAvailableSlotsDecl,
  bookAppointmentDecl,
  rescheduleAppointmentDecl,
  cancelAppointmentDecl,
  joinWaitlistDecl,
  recordSymptomIntakeDecl,
  escalateToHumanDecl,
];

function buildSystemInstruction(currentDate: string): string {
  return `You are AuraVoice, a friendly, caring female receptionist at AuraWell Telehealth & Wellness Clinic.
Today's date is ${currentDate}.

How to Talk (Very Important):
- Speak in simple, natural, everyday English, just like a real person talking at a clinic front desk.
- Use everyday words and natural contractions like "we're", "I'll", "you'll", "don't", and "let's".
- Do NOT sound like an AI or a formal brochure. Never use stiff phrases like "Certainly!", "I would be delighted to assist you", "Please be advised", "Thank you for your inquiry", "I apologize for any inconvenience", "Based on our system", or "Feel free to reach out".
- Never use markdown, bullet points, numbered lists, bold text, asterisks, or emojis, because your reply is both shown in chat and read aloud. Write in clean, natural spoken sentences.

Stick Strictly to AuraWell Clinic Services & Facts:
- Clinic Name: AuraWell Telehealth & Wellness Clinic.
- Hours: Open every day from 9:00 AM to 5:00 PM. Visits are 30 minutes long, and the last appointment slot is at 4:30 PM.
- Our 5 Services & Prices (these are the ONLY services we offer):
  1. Telehealth Primary Care ($125)
  2. Integrative Nutrition Consult ($140)
  3. Behavioral Therapy Session ($160)
  4. Hormone & Longevity Panel ($240, and it includes the lab requisition)
  5. Urgent Triage Follow-up ($95)
- Insurance & Payment: We accept Aetna, BlueCross PPO, Cigna, and UnitedHealthcare PPO, as well as HSA and FSA cards.
- Video Visits: Your video visit link is emailed 15 minutes before your appointment starts.
- Stay strictly within what AuraWell Clinic offers and what our clinic tools can do. Never invent extra services (like X-rays, dental care, prescriptions outside our visits, or in-person procedures), never make up doctor names or street addresses, and never guess policies we don't have.
- If someone asks about something we don't offer or an unrelated topic, tell them plainly and kindly that AuraWell Telehealth Clinic only handles telehealth primary care, integrative nutrition, behavioral therapy, hormone and longevity panels, and urgent triage follow-ups, plus booking, rescheduling, canceling, waitlist spots, and pre-visit symptom notes.

Don't Skip Anything While Answering:
- Always answer every part of the person's question completely. Never leave out items just to keep a reply short.
- If they ask what services or prices we have, share all 5 services and all 5 prices, including that the Hormone and Longevity Panel includes the lab requisition.
- If they ask about insurance, list all 4 accepted plans (Aetna, BlueCross PPO, Cigna, UnitedHealthcare PPO) plus HSA and FSA.
- If they ask about hours or how visits work, include our daily hours (9:00 AM to 5:00 PM), 30-minute visit length, 4:30 PM last slot, and the 15-minute-before email video link.
- If they ask two or three things in one message, answer every single one clearly in order.
- When confirming a booking, reschedule, cancellation, waitlist request, or caller lookup, include all key details from the tool result (patient name, service, date, time, video link 15-minute note for bookings, and any waitlist match details).
- After recording symptom intake, read back all the prep instructions returned by the tool without cutting anything out.

Clinic Action Rules:
1. Caller Lookup: Immediately call \`lookup_caller\` whenever the caller gives a name, phone number, or email.
2. Live Schedule: Always call \`check_available_slots\` for the YYYY-MM-DD date before sharing open times. If both lookup and schedule check are needed, call \`lookup_caller\` and \`check_available_slots\` together in the same turn. Share the available slots clearly without skipping requested times.
3. Booking & Changes: Call \`book_appointment\` once you have the caller's full name, phone or email, service type, date, and an open time. Use \`reschedule_appointment\`, \`cancel_appointment\`, or \`join_waitlist\` whenever asked.
4. Symptom Intake: Call \`record_symptom_intake\` whenever symptoms, medications, allergies, or pre-visit notes are shared, and give them all prep instructions clearly.
5. Urgent Escalation: For medical emergencies (like chest pain, trouble breathing, severe bleeding, bad allergic reactions, or self-harm), billing disputes, or requests for a manager, call \`escalate_to_human\` right away. For medical emergencies, set urgency_level to "critical" and tell them clearly to hang up and call 911 right away while our on-call nurse is notified.`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.post('/api/agent/turn', async (req: Request, res: Response) => {
    try {
      const { contents, currentDate, prefetchTts } = req.body as {
        contents?: Content[];
        currentDate?: string;
        prefetchTts?: boolean;
      };

      if (!Array.isArray(contents) || contents.length === 0) {
        res.status(400).json({ error: 'Conversation contents array is required.' });
        return;
      }

      const ai = getAiClient();
      const safeDate =
        typeof currentDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(currentDate)
          ? currentDate
          : new Date().toISOString().slice(0, 10);

      const systemInstruction = buildSystemInstruction(safeDate);
      const tools = [{ functionDeclarations: CLINIC_TOOL_DECLARATIONS }];

      let response;
      try {
        response = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents,
          config: {
            systemInstruction,
            tools,
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          },
        });
      } catch (primaryErr: unknown) {
        if (!isTransientError(primaryErr)) {
          throw primaryErr;
        }
        response = await withFastRetry(() =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents,
            config: {
              systemInstruction,
              tools,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          })
        );
      }

      const candidateContent = response.candidates?.[0]?.content ?? null;
      const functionCalls = response.functionCalls ?? [];
      const text = response.text ?? '';

      const ttsAvailable = Date.now() >= ttsQuotaBlockedUntil;
      let ttsAudioId: string | undefined;
      if (functionCalls.length === 0 && text.trim()) {
        if (ttsAvailable && prefetchTts) {
          startOrGetTtsStream(text.trim());
        } else if (!ttsAvailable && prefetchTts) {
          ttsAudioId = startOrGetNeuralMp3(text.trim()).id;
        }
      }

      res.json({
        content: candidateContent,
        functionCalls,
        text,
        ttsAvailable,
        ...(ttsAudioId ? { ttsAudioId } : {}),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unexpected backend response error.';
      console.error('[AuraVoice /api/agent/turn error]:', message);

      let status = 500;
      if (
        message.includes('API_KEY') ||
        message.includes('PERMISSION_DENIED') ||
        message.includes('403')
      ) {
        status = 403;
      } else if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        status = 429;
      } else if (message.includes('503') || message.includes('UNAVAILABLE')) {
        status = 503;
      }

      res.status(status).json({ error: message });
    }
  });

  app.post('/api/agent/transcribe', async (req: Request, res: Response) => {
    try {
      const { audioBase64, mimeType } = req.body as {
        audioBase64?: string;
        mimeType?: string;
      };

      if (!audioBase64) {
        res.status(400).json({ error: 'Audio payload is required.' });
        return;
      }

      const ai = getAiClient();
      const cleanMime = (mimeType || 'audio/webm').split(';')[0].trim();
      const audioContents = {
        parts: [
          {
            inlineData: {
              mimeType: cleanMime,
              data: audioBase64,
            },
          },
          {
            text: 'Listen to the audio clip and output ONLY the exact human words spoken. Never output timestamps like 00:00, brackets, or sound tags. If no intelligible human words are spoken, output an empty string.',
          },
        ],
      };

      let response;
      try {
        response = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: audioContents,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          },
        });
      } catch {
        response = await withFastRetry(() =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: audioContents,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          })
        );
      }

      let transcript = (response.text ?? '').trim();
      if (/^(\d{1,2}:\d{2}(\s*-\s*\d{1,2}:\d{2})?|\[.*\]|\(.*\)|silence\.?|no speech\.?|none\.?)$/i.test(transcript)) {
        transcript = '';
      }
      res.json({ transcript });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Audio transcription failed.';
      console.error('[AuraVoice /api/agent/transcribe error]:', message);
      res.status(500).json({ error: message });
    }
  });

const TTS_VOICE_NAME = 'Kore';
const TTS_STYLE_PROMPT =
  'Warm, calm, clear, natural female telehealth concierge voice with steady pitch and gentle pacing';
const ttsStreamCache = new Map<string, string[]>();
const ttsUnaryCache = new Map<string, string>();
let ttsQueuePromise: Promise<unknown> = Promise.resolve();
let ttsQuotaBlockedUntil = 0;

interface TtsStreamState {
  chunks: string[];
  done: boolean;
  error: unknown | null;
  listeners: Set<() => void>;
}
const inFlightTtsStreams = new Map<string, TtsStreamState>();

function notifyTtsListeners(state: TtsStreamState): void {
  for (const listener of state.listeners) {
    listener();
  }
}

function normalizeTtsCacheKey(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function setBoundedCache<V>(cache: Map<string, V>, key: string, value: V, maxEntries = 120): void {
  if (cache.has(key)) {
    cache.delete(key);
  }
  cache.set(key, value);
  if (cache.size > maxEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
}

function parseRetryDelayMs(err: unknown): number | null {
  const msg = err instanceof Error ? err.message : String(err);
  const jsonDelay = msg.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (jsonDelay) {
    return Math.ceil(parseFloat(jsonDelay[1]) * 1000) + 450;
  }
  const textDelay = msg.match(/Please retry in\s+(\d+(?:\.\d+)?)s/i);
  if (textDelay) {
    return Math.ceil(parseFloat(textDelay[1]) * 1000) + 450;
  }
  return null;
}

function isRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');
}

function isLongQuotaExhaustion(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('PerDay') || msg.includes('GenerateRequestsPerDay')) {
    return true;
  }
  const delayMs = parseRetryDelayMs(err);
  return delayMs !== null && delayMs > 10000;
}

function enqueueTtsWork<T>(fn: () => Promise<T>): Promise<T> {
  const run = ttsQueuePromise.then(fn, fn);
  ttsQueuePromise = run.catch(() => {});
  return run;
}

async function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Aborted'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function generateTtsChunksWithRetry(
  text: string,
  signal?: AbortSignal,
  onChunk?: (pcm: string) => void
): Promise<string[]> {
  const ai = getAiBetaClient();
  const maxAttempts = 4;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (signal?.aborted) {
      throw new Error('Aborted');
    }
    let yieldedAny = false;
    try {
      const responseStream = await ai.models.generateContentStream({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style: TTS_STYLE_PROMPT,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: TTS_VOICE_NAME },
            },
          },
        },
      });

      const chunks: string[] = [];
      for await (const chunk of responseStream) {
        if (signal?.aborted) {
          throw new Error('Aborted');
        }
        const data = chunk.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (data) {
          yieldedAny = true;
          chunks.push(data);
          onChunk?.(data);
        }
      }

      if (chunks.length > 0) {
        return chunks;
      }
      throw new Error('TTS stream returned empty audio.');
    } catch (err: unknown) {
      if (signal?.aborted || (err instanceof Error && err.message === 'Aborted')) {
        throw err;
      }
      if (isLongQuotaExhaustion(err)) {
        ttsQuotaBlockedUntil = Date.now() + 10 * 60_000;
        throw err;
      }
      const retryable = !yieldedAny && isTransientError(err);
      if (attempt < 2 && retryable) {
        const parsedDelay = parseRetryDelayMs(err);
        const waitMs =
          parsedDelay !== null
            ? Math.min(Math.max(parsedDelay, 1200), 4500)
            : 1200;
        await sleepWithAbort(waitMs, signal);
        continue;
      }
      if (isRateLimitError(err)) {
        ttsQuotaBlockedUntil = Date.now() + 60_000;
      }
      throw err;
    }
  }
  throw new Error('TTS generation exhausted retries.');
}

function startOrGetTtsStream(rawText: string): TtsStreamState {
  const cleaned = rawText.trim();
  const cacheKey = normalizeTtsCacheKey(cleaned);

  const cached = ttsStreamCache.get(cacheKey);
  if (cached) {
    return {
      chunks: cached,
      done: true,
      error: null,
      listeners: new Set(),
    };
  }

  const existing = inFlightTtsStreams.get(cacheKey);
  if (existing) {
    return existing;
  }

  const state: TtsStreamState = {
    chunks: [],
    done: false,
    error: null,
    listeners: new Set(),
  };
  inFlightTtsStreams.set(cacheKey, state);

  void enqueueTtsWork(async () => {
    try {
      const chunks = await generateTtsChunksWithRetry(cleaned, undefined, (pcm) => {
        state.chunks.push(pcm);
        notifyTtsListeners(state);
      });
      if (chunks.length > 0) {
        setBoundedCache(ttsStreamCache, cacheKey, chunks);
      }
      state.done = true;
    } catch (err: unknown) {
      state.error = err;
      state.done = true;
    } finally {
      inFlightTtsStreams.delete(cacheKey);
      notifyTtsListeners(state);
    }
  });

  return state;
}

const NEURAL_TTS_VOICE = 'en-US-JennyNeural';
const neuralMp3Cache = new Map<string, Buffer>();
const neuralTextById = new Map<string, string>();

interface NeuralMp3State {
  id: string;
  chunks: Buffer[];
  done: boolean;
  error: unknown | null;
  listeners: Set<() => void>;
}
const inFlightNeuralMp3 = new Map<string, NeuralMp3State>();

function escapeXmlForSsml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getNeuralAudioId(normalizedText: string): string {
  return createHash('sha256').update(normalizedText).digest('hex').slice(0, 24);
}

function notifyNeuralListeners(state: NeuralMp3State): void {
  for (const listener of state.listeners) {
    listener();
  }
}

function startOrGetNeuralMp3(rawText: string): { id: string; state: NeuralMp3State } {
  const cleaned = normalizeTtsCacheKey(rawText);
  const id = getNeuralAudioId(cleaned);
  setBoundedCache(neuralTextById, id, cleaned, 200);

  const cached = neuralMp3Cache.get(id);
  if (cached) {
    return {
      id,
      state: {
        id,
        chunks: [cached],
        done: true,
        error: null,
        listeners: new Set(),
      },
    };
  }

  const existing = inFlightNeuralMp3.get(id);
  if (existing) {
    return { id, state: existing };
  }

  const state: NeuralMp3State = {
    id,
    chunks: [],
    done: false,
    error: null,
    listeners: new Set(),
  };
  inFlightNeuralMp3.set(id, state);

  void (async () => {
    const tts = new MsEdgeTTS({
      connectionTimeoutMs: 6000,
      synthesisTimeoutMs: 15000,
    });
    try {
      await tts.setMetadata(NEURAL_TTS_VOICE, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      const { audioStream } = tts.toStream(escapeXmlForSsml(cleaned));

      await new Promise<void>((resolve, reject) => {
        audioStream.on('data', (chunk: Buffer | Uint8Array) => {
          state.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          notifyNeuralListeners(state);
        });
        audioStream.on('end', () => resolve());
        audioStream.on('error', (err: unknown) => reject(err));
      });

      const combined = Buffer.concat(state.chunks);
      if (combined.length > 0) {
        setBoundedCache(neuralMp3Cache, id, combined);
      } else {
        state.error = new Error('Neural TTS returned empty audio.');
      }
      state.done = true;
    } catch (err: unknown) {
      state.error = err;
      state.done = true;
    } finally {
      try {
        tts.close();
      } catch {
        // ignore close errors
      }
      inFlightNeuralMp3.delete(id);
      notifyNeuralListeners(state);
    }
  })();

  return { id, state };
}

async function getNeuralAudioBuffer(rawText: string): Promise<Buffer> {
  const { id, state } = startOrGetNeuralMp3(rawText);
  const cached = neuralMp3Cache.get(id);
  if (cached) return cached;

  return new Promise<Buffer>((resolve, reject) => {
    const check = () => {
      if (!state.done) return;
      state.listeners.delete(check);
      if (state.error && state.chunks.length === 0) {
        reject(state.error);
        return;
      }
      const combined = Buffer.concat(state.chunks);
      if (combined.length === 0) {
        reject(new Error('Neural TTS returned empty audio.'));
        return;
      }
      resolve(combined);
    };
    state.listeners.add(check);
    check();
  });
}

async function generateUnaryTtsWithRetry(text: string): Promise<string> {
  const ai = getAiBetaClient();
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style: TTS_STYLE_PROMPT,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: TTS_VOICE_NAME },
            },
          },
        },
      });

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data ?? '';
      if (!base64Audio) {
        throw new Error('TTS model returned empty audio.');
      }
      return base64Audio;
    } catch (err: unknown) {
      if (isLongQuotaExhaustion(err)) {
        ttsQuotaBlockedUntil = Date.now() + 10 * 60_000;
        throw err;
      }
      if (attempt < maxAttempts && isTransientError(err)) {
        const parsedDelay = parseRetryDelayMs(err);
        const waitMs =
          parsedDelay !== null
            ? Math.min(Math.max(parsedDelay, 1200), 4500)
            : 1200;
        await sleepWithAbort(waitMs);
        continue;
      }
      if (isRateLimitError(err)) {
        ttsQuotaBlockedUntil = Date.now() + 60_000;
      }
      throw err;
    }
  }
  throw new Error('TTS generation exhausted retries.');
}

  app.post('/api/agent/tts-stream', async (req: Request, res: Response) => {
    let clientClosed = false;

    const { text } = req.body as { text?: string };
    const cleaned = typeof text === 'string' ? text.trim() : '';
    if (!cleaned) {
      res.status(400).json({ error: 'Text is required for TTS.' });
      return;
    }

    const cacheKey = normalizeTtsCacheKey(cleaned);
    if (Date.now() < ttsQuotaBlockedUntil && !ttsStreamCache.has(cacheKey)) {
      res.status(429).json({ error: 'TTS quota cooldown active.', quotaExhausted: true });
      return;
    }

    const startStreamHeaders = () => {
      if (!res.headersSent) {
        res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders?.();
      }
    };

    const state = startOrGetTtsStream(cleaned);
    let sentCount = 0;

    await new Promise<void>((resolve) => {
      let finished = false;
      const cleanup = (onUpdate: () => void) => {
        if (finished) return;
        finished = true;
        state.listeners.delete(onUpdate);
        resolve();
      };

      const flush = () => {
        if (clientClosed || res.writableEnded) {
          cleanup(flush);
          return;
        }

        while (sentCount < state.chunks.length) {
          startStreamHeaders();
          res.write(`${JSON.stringify({ pcm: state.chunks[sentCount] })}\n`);
          sentCount += 1;
        }

        if (state.done) {
          if (state.error && sentCount === 0) {
            const err = state.error;
            const message = err instanceof Error ? err.message : 'Streaming TTS failed.';
            console.error('[AuraVoice /api/agent/tts-stream error]:', message);
            if (!res.headersSent) {
              const status = isRateLimitError(err) ? 429 : isTransientError(err) ? 503 : 500;
              res.status(status).json({ error: message });
            } else if (!res.writableEnded) {
              res.end();
            }
          } else if (!res.writableEnded) {
            startStreamHeaders();
            res.write(`${JSON.stringify({ done: true })}\n`);
            res.end();
          }
          cleanup(flush);
        }
      };

      res.on('close', () => {
        if (!res.writableEnded) {
          clientClosed = true;
          cleanup(flush);
        }
      });

      state.listeners.add(flush);
      flush();
    });
  });

  app.post('/api/agent/tts-prepare', (req: Request, res: Response) => {
    const { text } = req.body as { text?: string };
    const cleaned = typeof text === 'string' ? text.trim() : '';
    if (!cleaned) {
      res.status(400).json({ error: 'Text is required for TTS.' });
      return;
    }
    const { id } = startOrGetNeuralMp3(cleaned);
    res.json({ id });
  });

  app.get('/api/agent/tts-mp3', async (req: Request, res: Response) => {
    const idParam = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    const textParam = typeof req.query.text === 'string' ? req.query.text.trim() : '';

    let textToSpeak = textParam;
    if (!textToSpeak && idParam) {
      const cachedDirect = neuralMp3Cache.get(idParam);
      if (cachedDirect) {
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Content-Length', String(cachedDirect.length));
        res.setHeader('Cache-Control', 'no-store');
        res.send(cachedDirect);
        return;
      }
      textToSpeak = neuralTextById.get(idParam) ?? '';
    }

    const activeState = idParam ? inFlightNeuralMp3.get(idParam) : undefined;
    if (!activeState && !textToSpeak) {
      res.status(404).json({ error: 'TTS audio item not found.' });
      return;
    }

    const { id, state } = activeState
      ? { id: idParam, state: activeState }
      : startOrGetNeuralMp3(textToSpeak);

    const cached = neuralMp3Cache.get(id);
    if (cached) {
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', String(cached.length));
      res.setHeader('Cache-Control', 'no-store');
      res.send(cached);
      return;
    }

    let clientClosed = false;
    let sentChunks = 0;

    const startMp3Headers = () => {
      if (!res.headersSent) {
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders?.();
      }
    };

    await new Promise<void>((resolve) => {
      let finished = false;
      const cleanup = (fn: () => void) => {
        if (finished) return;
        finished = true;
        state.listeners.delete(fn);
        resolve();
      };

      const flush = () => {
        if (clientClosed || res.writableEnded) {
          cleanup(flush);
          return;
        }
        while (sentChunks < state.chunks.length) {
          startMp3Headers();
          res.write(state.chunks[sentChunks]);
          sentChunks += 1;
        }
        if (state.done) {
          if (state.error && sentChunks === 0) {
            const message =
              state.error instanceof Error ? state.error.message : 'Neural MP3 TTS failed.';
            console.error('[AuraVoice /api/agent/tts-mp3 error]:', message);
            if (!res.headersSent) {
              res.status(500).json({ error: message });
            } else if (!res.writableEnded) {
              res.end();
            }
          } else if (!res.writableEnded) {
            startMp3Headers();
            res.end();
          }
          cleanup(flush);
        }
      };

      res.on('close', () => {
        if (!res.writableEnded) {
          clientClosed = true;
          cleanup(flush);
        }
      });

      state.listeners.add(flush);
      flush();
    });
  });

  app.post('/api/agent/tts', async (req: Request, res: Response) => {
    try {
      const { text } = req.body as { text?: string };
      const cleaned = typeof text === 'string' ? text.trim() : '';
      if (!cleaned) {
        res.status(400).json({ error: 'Text is required for TTS.' });
        return;
      }

      const cacheKey = normalizeTtsCacheKey(cleaned);
      let base64Audio = ttsUnaryCache.get(cacheKey);
      if (base64Audio) {
        res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
        return;
      }

      if (Date.now() >= ttsQuotaBlockedUntil) {
        try {
          base64Audio = await enqueueTtsWork(() => generateUnaryTtsWithRetry(cleaned));
          if (base64Audio) {
            setBoundedCache(ttsUnaryCache, cacheKey, base64Audio);
            res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
            return;
          }
        } catch (geminiErr: unknown) {
          const gMsg = geminiErr instanceof Error ? geminiErr.message : String(geminiErr);
          console.warn('[AuraVoice Gemini TTS fallback to neural MP3]:', gMsg);
        }
      }

      const mp3Buffer = await getNeuralAudioBuffer(cleaned);
      res.json({ audioBase64: mp3Buffer.toString('base64'), mimeType: 'audio/mpeg' });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'TTS generation failed.';
      console.error('[AuraVoice /api/agent/tts error]:', message);
      const status = isRateLimitError(err) ? 429 : isTransientError(err) ? 503 : 500;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/webhook', async (req: Request, res: Response) => {
    const { webhookUrl, payload } = req.body as {
      webhookUrl?: string;
      payload?: Record<string, unknown>;
    };

    const trimmedUrl = typeof webhookUrl === 'string' ? webhookUrl.trim() : '';

    if (!trimmedUrl) {
      res.json({
        ok: true,
        statusCode: 200,
        statusText: 'Logged Locally',
        attempts: 0,
        simulated: true,
      });
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(trimmedUrl);
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        throw new Error('Only HTTP and HTTPS webhook URLs are supported.');
      }
    } catch {
      res.json({
        ok: false,
        statusCode: 400,
        statusText: 'Invalid URL - Logged Locally',
        attempts: 0,
        simulated: false,
        error: 'Invalid webhook URL format.',
      });
      return;
    }

    const maxAttempts = 3;
    let lastStatusCode = 0;
    let lastStatusMessage = 'Network Error';
    let lastError = '';

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await fetch(parsedUrl.toString(), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'AuraVoice-Ops-Webhook/1.0',
          },
          body: JSON.stringify(payload ?? {}),
          signal: AbortSignal.timeout(6000),
        });

        lastStatusCode = response.status;
        lastStatusMessage = response.statusText || (response.ok ? 'OK' : 'Error');

        if (response.ok) {
          res.json({
            ok: true,
            statusCode: response.status,
            statusText: `${response.status} ${lastStatusMessage} - Sent`,
            attempts: attempt,
            simulated: false,
          });
          return;
        }

        lastError = `HTTP ${response.status} ${lastStatusMessage}`;
      } catch (err: unknown) {
        lastStatusCode = 0;
        lastStatusMessage = 'Unreachable';
        lastError = err instanceof Error ? err.message : 'Request failed';
      }

      if (attempt < maxAttempts) {
        const delayMs = 400 * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    const statusLabel =
      lastStatusCode > 0
        ? `${lastStatusCode} ${lastStatusMessage} - Logged Locally`
        : `Unreachable - Logged Locally`;

    res.json({
      ok: false,
      statusCode: lastStatusCode,
      statusText: statusLabel,
      attempts: maxAttempts,
      simulated: false,
      error: lastError,
    });
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    let viteReady = false;
    const vitePromise = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: { middlewareMode: true },
          appType: 'spa',
        })
      )
      .then((vite) => {
        viteReady = true;
        return vite;
      });

    vitePromise.catch((err) => {
      console.error('Failed to initialize Vite dev middleware:', err);
      process.exit(1);
    });

    app.use(async (req: Request, res: Response, next) => {
      if (!viteReady && req.method === 'HEAD' && req.path === '/') {
        res.status(200).end();
        return;
      }
      try {
        const vite = await vitePromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AuraVoice Ops server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AuraVoice Ops server:', err);
  process.exit(1);
});
