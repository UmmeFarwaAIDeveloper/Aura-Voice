# AuraVoice Ops

**Real-Time Voice AI Reception & Clinic Operations Platform** built for **AuraWell Telehealth & Wellness Clinic**.

AuraVoice Ops pairs a natural-sounding, bidirectional voice and chat concierge with a live clinic operations dashboard—handling caller lookup, 30-minute appointment scheduling, rescheduling, smart waitlist backfill, pre-visit symptom intake, priority safety escalations, and webhook event delivery in real time.


## Key Features

- **Live Voice Call & Chat Console**
  - Start an interactive microphone voice call (`Start Voice Call`) with voice activity detection and an animated acoustic waveform orb, or test instantly via text chat.
  - Streams natural spoken audio replies directly through browser media playback (`<audio>` / Web Audio) so both microphone input and agent voice output stay synchronized and screen-recordable.
- **Returning Caller Recognition**
  - Looks up stored patient profiles by full name, phone number, or email (`lookup_caller`) and recalls past visit context.
- **Live Schedule & Booking Workflows**
  - Inspects live 30-minute clinic slots between **9:00 AM and 5:00 PM** (`check_available_slots`) and executes bookings (`book_appointment`), reschedules (`reschedule_appointment`), and cancellations (`cancel_appointment`).
- **Smart Waitlist Backfill**
  - Adds patients to the waitlist (`join_waitlist`) and automatically flags matching waitlisted candidates whenever an appointment is cancelled or rescheduled.
- **Pre-Visit Symptom Intake & Prep Guidance**
  - Captures structured clinical intake (`record_symptom_intake`: chief complaint, duration, severity, medications, allergies) and returns service-specific prep instructions.
- **Priority Safety Escalation**
  - Immediately detects urgent red-flag symptoms (such as chest pain or breathing trouble), billing disputes, or manager requests (`escalate_to_human`), triggers a live priority alert banner, and advises emergency callers to dial 911.
- **Clinic Operations Dashboard & Webhooks**
  - Real-time KPI strip (`Total Calls`, `Appointments Booked`, `Human Escalations`, `Webhook Success Rate`).
  - Tabbed workspace for **Call Logs & JSON Inspector**, **Appointments & Intake**, **Smart Waitlist**, and **Caller Memory & Webhook Config** (supports external webhook URLs such as n8n with automatic retry and restricted-host validation).

---

## Clinic Services Supported

| Service | Fee | Notes |
|---|---|---|
| Telehealth Primary Care | $125 | 30-minute video visit |
| Integrative Nutrition Consult | $140 | 30-minute video visit |
| Behavioral Therapy Session | $160 | 30-minute video visit |
| Hormone & Longevity Panel | $240 | Includes baseline lab requisition |
| Urgent Triage Follow-up | $95 | 30-minute video visit |

- **Hours:** Daily, 9:00 AM – 5:00 PM (last appointment slot at 4:30 PM)
- **Accepted Insurance & Payment:** Aetna, BlueCross PPO, Cigna, UnitedHealthcare PPO, HSA, and FSA
- **Visit Logistics:** Video visit links are emailed 15 minutes before the appointment

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons
- **Backend:** Node.js, Express 4 (`server.ts`), `@google/genai` (server-side only), `msedge-tts` (neural audio streaming)

---

## Getting Started Locally

### 1. Clone the repository

```bash
git clone https://github.com/YOUR_USERNAME/auravoice-ops.git
cd auravoice-ops
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Copy `.env.example` to `.env` and add your server-side API key:

```bash
cp .env.example .env
```

```env
GEMINI_API_KEY="YOUR_API_KEY"
```

> Never commit `.env` or expose API keys in client-side code. `.gitignore` already excludes `.env*` files.

### 4. Start the development server

```bash
npm run dev
```

Open **http://localhost:3000** in your browser.

---

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Starts Express + Vite middleware dev server on port `3000` |
| `npm run build` | Builds the production frontend bundle into `dist/` |
| `npm run start` | Runs the production server (`node server.ts`) |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`) |

---

## API Endpoints

- `POST /api/agent/turn` — Runs conversational turn and returns assistant text, tool calls, and prefetched audio metadata
- `POST /api/agent/transcribe` — Transcribes recorded caller microphone audio
- `POST /api/agent/tts-stream` / `POST /api/agent/tts` — Server-side text-to-speech synthesis
- `POST /api/agent/tts-prepare` & `GET /api/agent/tts-mp3` — Streaming neural MP3 voice playback
- `POST /api/webhook` — Dispatches clinic appointment/escalation webhook events with host validation and retries
- `GET /api/health` — Server health check

---

## Security Practices

- API keys remain strictly on the server via `process.env.GEMINI_API_KEY` and are never bundled into browser code.
- `.gitignore` excludes `.env*`, `node_modules/`, and build outputs.
- Outbound `/api/webhook` requests validate public HTTP/HTTPS targets, block loopback/private/metadata IP ranges, and disable automatic redirects.
- 
Here you can check quick Demo: https://drive.google.com/file/d/101TSygZttBzViOhR6L_LpGe6NlBeA3XX/view?usp=drive_link



