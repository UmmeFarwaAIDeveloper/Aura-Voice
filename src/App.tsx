import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarDays, Clock, FileJson2, Settings2 } from 'lucide-react';
import { AppointmentsTab } from './components/AppointmentsTab';
import { CallerMemoryTab } from './components/CallerMemoryTab';
import { CallLogsTab } from './components/CallLogsTab';
import { Header } from './components/Header';
import { KpiStrip } from './components/KpiStrip';
import { PriorityAlertBanner } from './components/PriorityAlertBanner';
import { VoiceConsole } from './components/VoiceConsole';
import { WaitlistTab } from './components/WaitlistTab';
import type {
  AgentToolName,
  Appointment,
  CallLog,
  Caller,
  ChatMessage,
  PriorityAlert,
  ToolExecutionEvent,
  TranscriptLine,
  UrgencyLevel,
  WaitlistEntry,
} from './types';
import {
  executeBookAppointment,
  executeCancelAppointment,
  executeCheckAvailableSlots,
  executeEscalateToHuman,
  executeJoinWaitlist,
  executeLookupCaller,
  executeRecordSymptomIntake,
  executeRescheduleAppointment,
  formatTimeClock,
  getTodayIsoDate,
  loadAppointments,
  loadCallLogs,
  loadCallers,
  loadWaitlist,
  loadWebhookUrl,
  logFaqSession,
  promoteWaitlistEntry,
  saveAppointments,
  saveCallLogs,
  saveWaitlist,
  saveWebhookUrl,
} from './utils/storage';

type DashboardTab = 'logs' | 'appointments' | 'waitlist' | 'memory';

interface AgentPart {
  text?: string;
  functionCall?: {
    id?: string;
    name: string;
    args?: Record<string, unknown>;
  };
  functionResponse?: {
    id?: string;
    name: string;
    response: Record<string, unknown>;
  };
  [key: string]: unknown;
}

interface AgentContent {
  role: 'user' | 'model';
  parts: AgentPart[];
}

interface AgentTurnResponse {
  content: AgentContent | null;
  functionCalls: Array<{
    id?: string;
    name: string;
    args?: Record<string, unknown>;
  }>;
  text: string;
  ttsAvailable?: boolean;
  ttsAudioId?: string;
  error?: string;
}

export default function App() {
  const [callers, setCallers] = useState<Caller[]>(() => loadCallers());
  const [appointments, setAppointments] = useState<Appointment[]>(() => loadAppointments());
  const [waitlist, setWaitlist] = useState<WaitlistEntry[]>(() => loadWaitlist());
  const [callLogs, setCallLogs] = useState<CallLog[]>(() => loadCallLogs());
  const [webhookUrl, setWebhookUrl] = useState<string>(() => loadWebhookUrl());

  const [activeTab, setActiveTab] = useState<DashboardTab>('logs');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isCallActive, setIsCallActive] = useState(false);
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [priorityAlerts, setPriorityAlerts] = useState<PriorityAlert[]>([]);


  const historyRef = useRef<AgentContent[]>([]);
  const transcriptRef = useRef<TranscriptLine[]>([]);
  const sessionStartRef = useRef<number>(Date.now());
  const sessionOutcomeLoggedRef = useRef<boolean>(false);
  const activeCallerNameRef = useRef<string>('Clinic Caller');
  const lastCreatedLogIdRef = useRef<string | null>(null);
  const processingLockRef = useRef<boolean>(false);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsAudioElRef = useRef<HTMLAudioElement | null>(null);
  const activeBlobUrlRef = useRef<string | null>(null);
  const playbackGenRef = useRef<number>(0);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsAudioCtxRef = useRef<AudioContext | null>(null);
  const scheduledSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const ttsVoiceModeRef = useRef<
    'uninitialized' | 'server_kore' | 'server_neural' | 'browser_fallback'
  >('uninitialized');
  const browserVoiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const speakDelayTimerRef = useRef<number | null>(null);
  const voiceReplyEnabledRef = useRef(voiceReplyEnabled);
  voiceReplyEnabledRef.current = voiceReplyEnabled;

  const ensureAudioContextReady = useCallback(() => {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ttsAudioCtxRef.current || ttsAudioCtxRef.current.state === 'closed') {
      ttsAudioCtxRef.current = new AudioCtx();
    }
    const ctx = ttsAudioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    return ctx;
  }, []);

  const stopSpeaking = useCallback(() => {
    playbackGenRef.current += 1;
    if (speakDelayTimerRef.current !== null) {
      window.clearTimeout(speakDelayTimerRef.current);
      speakDelayTimerRef.current = null;
    }
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (scheduledSourcesRef.current.length > 0) {
      for (const src of scheduledSourcesRef.current) {
        try {
          src.onended = null;
          src.stop();
          src.disconnect();
        } catch {
          // ignore
        }
      }
      scheduledSourcesRef.current = [];
    }
    if (ttsAudioElRef.current) {
      const el = ttsAudioElRef.current;
      el.onplay = null;
      el.onended = null;
      el.onerror = null;
      try {
        el.pause();
        el.removeAttribute('src');
        el.load();
      } catch {
        // ignore
      }
    }
    if (activeAudioRef.current) {
      const audio = activeAudioRef.current;
      audio.onplay = null;
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute('src');
      activeAudioRef.current = null;
    }
    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
      activeBlobUrlRef.current = null;
    }
    activeUtteranceRef.current = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const pickConsistentBrowserVoice = useCallback((): SpeechSynthesisVoice | null => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    if (browserVoiceRef.current) return browserVoiceRef.current;

    const voices = window.speechSynthesis.getVoices();
    if (voices.length === 0) return null;

    const englishVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
    const pool = englishVoices.length > 0 ? englishVoices : voices;

    const scoreVoice = (v: SpeechSynthesisVoice): number => {
      const n = v.name.toLowerCase();
      if (/david|mark|george|ryan|guy|daniel|alex|fred|albert|zarvox|trinoids|whisper|espeak|bahh|bells|boing|bubbles|cellos|deranged|hysterical|junior|pipe organ/i.test(n)) {
        return -50;
      }
      let score = 0;
      if (n.includes('google uk english female')) score += 120;
      if (n.includes('aria') && n.includes('natural')) score += 115;
      if (n.includes('jenny') && n.includes('natural')) score += 112;
      if (n.includes('ava') && n.includes('natural')) score += 110;
      if (n.includes('sonia') && n.includes('natural')) score += 108;
      if (n.includes('emma') && n.includes('natural')) score += 105;
      if (n.includes('google us english')) score += 98;
      if (/natural|neural|online/i.test(n)) score += 60;
      if (/female|samantha|victoria|karen|moira|tessa|fiona|aria|jenny|ava|allison|serena|kate|libby|clara/i.test(n)) {
        score += 45;
      }
      if (n.includes('zira')) score += 10;
      if (v.lang.toLowerCase() === 'en-us') score += 8;
      else if (v.lang.toLowerCase() === 'en-gb') score += 6;
      return score;
    };

    const sorted = [...pool].sort((a, b) => scoreVoice(b) - scoreVoice(a));
    const chosen = sorted[0] ?? null;
    if (chosen) {
      browserVoiceRef.current = chosen;
    }
    return chosen;
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    pickConsistentBrowserVoice();
    const onVoicesChanged = () => {
      browserVoiceRef.current = null;
      pickConsistentBrowserVoice();
    };
    window.speechSynthesis.addEventListener?.('voiceschanged', onVoicesChanged);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', onVoicesChanged);
    };
  }, [pickConsistentBrowserVoice]);

  const speakWithBrowserFallback = useCallback(
    (text: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setIsSpeaking(false);
        return;
      }
      const synth = window.speechSynthesis;
      const wasBusy = synth.speaking || synth.pending;
      if (wasBusy) {
        synth.cancel();
      }
      if (synth.paused) {
        synth.resume();
      }

      const startUtterance = () => {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 1.0;
        utterance.pitch = 1.0;

        const voice = pickConsistentBrowserVoice();
        if (voice) {
          utterance.voice = voice;
        }

        activeUtteranceRef.current = utterance;
        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => {
          if (activeUtteranceRef.current === utterance) {
            activeUtteranceRef.current = null;
          }
          setIsSpeaking(false);
        };
        utterance.onerror = () => {
          if (activeUtteranceRef.current === utterance) {
            activeUtteranceRef.current = null;
          }
          setIsSpeaking(false);
        };
        setIsSpeaking(true);
        synth.speak(utterance);
      };

      if (wasBusy) {
        speakDelayTimerRef.current = window.setTimeout(() => {
          speakDelayTimerRef.current = null;
          startUtterance();
        }, 35);
      } else {
        startUtterance();
      }
    },
    [pickConsistentBrowserVoice]
  );

  const playBufferViaAudioContext = useCallback(
    async (arrayBuffer: ArrayBuffer, gen: number): Promise<boolean> => {
      const ctx = ensureAudioContextReady();
      if (!ctx) return false;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
      if (playbackGenRef.current !== gen) return true;

      const src = ctx.createBufferSource();
      src.buffer = audioBuffer;
      src.connect(ctx.destination);
      scheduledSourcesRef.current.push(src);
      src.onended = () => {
        scheduledSourcesRef.current = scheduledSourcesRef.current.filter((s) => s !== src);
        if (playbackGenRef.current === gen && scheduledSourcesRef.current.length === 0) {
          setIsSpeaking(false);
        }
      };
      setIsSpeaking(true);
      src.start(0);
      return true;
    },
    [ensureAudioContextReady]
  );

  const speakUnaryFallback = useCallback(
    async (text: string, signal: AbortSignal, gen: number) => {
      try {
        const res = await fetch('/api/agent/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
          signal,
        });

        if (!res.ok) {
          throw new Error('TTS service unavailable');
        }

        const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
        if (!data.audioBase64) {
          throw new Error('Empty TTS audio');
        }
        if (signal.aborted || playbackGenRef.current !== gen) return;

        const binary = atob(data.audioBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const mimeType = data.mimeType || 'audio/mpeg';
        const blob = new Blob([bytes], { type: mimeType });
        const blobUrl = URL.createObjectURL(blob);
        if (activeBlobUrlRef.current) {
          URL.revokeObjectURL(activeBlobUrlRef.current);
        }
        activeBlobUrlRef.current = blobUrl;

        const el = ttsAudioElRef.current ?? new Audio();
        if (!ttsAudioElRef.current) {
          activeAudioRef.current = el;
        }

        el.muted = false;
        el.volume = 1;
        el.onplay = () => {
          if (playbackGenRef.current === gen) setIsSpeaking(true);
        };
        el.onended = () => {
          if (playbackGenRef.current === gen) setIsSpeaking(false);
        };
        el.onerror = () => {
          if (playbackGenRef.current !== gen || signal.aborted) return;
          void playBufferViaAudioContext(bytes.buffer, gen).catch(() => {
            if (playbackGenRef.current === gen && !signal.aborted) {
              ttsVoiceModeRef.current = 'browser_fallback';
              speakWithBrowserFallback(text);
            }
          });
        };

        el.src = blobUrl;
        try {
          await el.play();
        } catch (playErr: unknown) {
          if (signal.aborted || playbackGenRef.current !== gen) return;
          if (playErr instanceof DOMException && playErr.name === 'AbortError') return;
          const played = await playBufferViaAudioContext(bytes.buffer, gen);
          if (!played) {
            throw playErr;
          }
        }
      } catch (err: unknown) {
        if (signal.aborted || playbackGenRef.current !== gen) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        ttsVoiceModeRef.current = 'browser_fallback';
        speakWithBrowserFallback(text);
      }
    },
    [playBufferViaAudioContext, speakWithBrowserFallback]
  );

  const playNeuralAudio = useCallback(
    async (text: string, signal: AbortSignal, gen: number, ttsAudioId?: string) => {
      let audioUrl = '';
      if (ttsAudioId) {
        audioUrl = `/api/agent/tts-mp3?id=${encodeURIComponent(ttsAudioId)}`;
      } else if (text.length <= 450) {
        audioUrl = `/api/agent/tts-mp3?text=${encodeURIComponent(text)}`;
      } else {
        const prepRes = await fetch('/api/agent/tts-prepare', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
          signal,
        });
        if (!prepRes.ok) {
          await speakUnaryFallback(text, signal, gen);
          return;
        }
        const prepData = (await prepRes.json()) as { id?: string };
        if (!prepData.id || signal.aborted || playbackGenRef.current !== gen) return;
        audioUrl = `/api/agent/tts-mp3?id=${encodeURIComponent(prepData.id)}`;
      }

      if (signal.aborted || playbackGenRef.current !== gen) return;

      const el = ttsAudioElRef.current ?? new Audio();
      if (!ttsAudioElRef.current) {
        activeAudioRef.current = el;
      }

      el.muted = false;
      el.volume = 1;
      el.onplay = () => {
        if (playbackGenRef.current === gen) setIsSpeaking(true);
      };
      el.onended = () => {
        if (playbackGenRef.current === gen) setIsSpeaking(false);
      };
      el.onerror = () => {
        if (playbackGenRef.current !== gen || signal.aborted) return;
        void speakUnaryFallback(text, signal, gen);
      };

      el.src = audioUrl;
      try {
        await el.play();
      } catch (playErr: unknown) {
        if (signal.aborted || playbackGenRef.current !== gen) return;
        if (playErr instanceof DOMException && playErr.name === 'AbortError') return;
        await speakUnaryFallback(text, signal, gen);
      }
    },
    [speakUnaryFallback]
  );

  const speakText = useCallback(
    async (text: string, options?: { skipServerTts?: boolean; ttsAudioId?: string }) => {
      if (!voiceReplyEnabled || !text.trim()) return;
      stopSpeaking();

      const gen = playbackGenRef.current;
      const controller = new AbortController();
      ttsAbortRef.current = controller;
      setIsSpeaking(true);

      try {
        if (
          options?.skipServerTts ||
          ttsVoiceModeRef.current === 'server_neural' ||
          ttsVoiceModeRef.current === 'browser_fallback'
        ) {
          ttsVoiceModeRef.current = 'server_neural';
          await playNeuralAudio(text, controller.signal, gen, options?.ttsAudioId);
          return;
        }

        const ctx = ensureAudioContextReady();
        if (!ctx) {
          await speakUnaryFallback(text, controller.signal, gen);
          ttsVoiceModeRef.current = 'server_kore';
          return;
        }

        if (ctx.state === 'suspended') {
          await ctx.resume();
        }

        const res = await fetch('/api/agent/tts-stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          if (res.status === 429 || res.status === 503 || res.status === 400 || res.status === 403) {
            ttsVoiceModeRef.current = 'server_neural';
            await playNeuralAudio(text, controller.signal, gen, options?.ttsAudioId);
            return;
          }
          await speakUnaryFallback(text, controller.signal, gen);
          return;
        }

        ttsVoiceModeRef.current = 'server_kore';

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let lineBuffer = '';
        let nextStartTime = ctx.currentTime + 0.02;
        let receivedAnyChunk = false;
        let streamEnded = false;

        const schedulePcmBase64 = (b64: string) => {
          if (playbackGenRef.current !== gen) return;
          const binary = atob(b64);
          const byteLen = binary.length - (binary.length % 2);
          if (byteLen <= 0) return;
          const bytes = new Uint8Array(byteLen);
          for (let i = 0; i < byteLen; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          const int16 = new Int16Array(bytes.buffer);
          const float32 = new Float32Array(int16.length);
          for (let i = 0; i < int16.length; i++) {
            float32[i] = int16[i] / 32768;
          }

          const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
          audioBuffer.getChannelData(0).set(float32);

          const src = ctx.createBufferSource();
          src.buffer = audioBuffer;
          src.connect(ctx.destination);

          const startAt = Math.max(ctx.currentTime + 0.01, nextStartTime);
          src.start(startAt);
          nextStartTime = startAt + audioBuffer.duration;
          scheduledSourcesRef.current.push(src);
          receivedAnyChunk = true;

          src.onended = () => {
            scheduledSourcesRef.current = scheduledSourcesRef.current.filter((s) => s !== src);
            if (
              streamEnded &&
              scheduledSourcesRef.current.length === 0 &&
              !controller.signal.aborted &&
              playbackGenRef.current === gen
            ) {
              setIsSpeaking(false);
            }
          };
        };

        while (true) {
          const { done, value } = await reader.read();
          if (controller.signal.aborted || playbackGenRef.current !== gen) {
            await reader.cancel().catch(() => {});
            return;
          }
          if (done) break;

          lineBuffer += decoder.decode(value, { stream: true });
          let nlIdx = lineBuffer.indexOf('\n');
          while (nlIdx >= 0) {
            const line = lineBuffer.slice(0, nlIdx).trim();
            lineBuffer = lineBuffer.slice(nlIdx + 1);
            if (line) {
              try {
                const parsed = JSON.parse(line) as { pcm?: string };
                if (parsed.pcm) {
                  schedulePcmBase64(parsed.pcm);
                }
              } catch {
                // ignore malformed chunk line
              }
            }
            nlIdx = lineBuffer.indexOf('\n');
          }
        }

        if (lineBuffer.trim()) {
          try {
            const parsed = JSON.parse(lineBuffer.trim()) as { pcm?: string };
            if (parsed.pcm) schedulePcmBase64(parsed.pcm);
          } catch {
            // ignore
          }
        }

        if (!receivedAnyChunk) {
          ttsVoiceModeRef.current = 'server_neural';
          await playNeuralAudio(text, controller.signal, gen, options?.ttsAudioId);
          return;
        }

        streamEnded = true;
        if (
          scheduledSourcesRef.current.length === 0 &&
          !controller.signal.aborted &&
          playbackGenRef.current === gen
        ) {
          setIsSpeaking(false);
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          if (playbackGenRef.current === gen) setIsSpeaking(false);
          return;
        }
        if (!controller.signal.aborted && playbackGenRef.current === gen) {
          ttsVoiceModeRef.current = 'server_neural';
          await playNeuralAudio(text, controller.signal, gen, options?.ttsAudioId).catch(() => {
            if (!controller.signal.aborted && playbackGenRef.current === gen) {
              ttsVoiceModeRef.current = 'browser_fallback';
              speakWithBrowserFallback(text);
            }
          });
        }
      }
    },
    [
      ensureAudioContextReady,
      playNeuralAudio,
      speakUnaryFallback,
      speakWithBrowserFallback,
      stopSpeaking,
      voiceReplyEnabled,
    ]
  );

  useEffect(() => {
    return () => {
      stopSpeaking();
      if (ttsAudioCtxRef.current && ttsAudioCtxRef.current.state !== 'closed') {
        ttsAudioCtxRef.current.close().catch(() => {});
      }
    };
  }, [stopSpeaking]);

  const handleResetChat = useCallback(() => {
    stopSpeaking();
    if (
      !sessionOutcomeLoggedRef.current &&
      transcriptRef.current.some((t) => t.speaker === 'caller')
    ) {
      const durationSec = Math.round((Date.now() - sessionStartRef.current) / 1000);
      const updated = logFaqSession(
        activeCallerNameRef.current,
        transcriptRef.current,
        durationSec
      );
      setCallLogs(updated);
    }

    setMessages([]);
    setErrorMessage(null);
    historyRef.current = [];
    transcriptRef.current = [];
    sessionStartRef.current = Date.now();
    sessionOutcomeLoggedRef.current = false;
    activeCallerNameRef.current = 'Clinic Caller';
    lastCreatedLogIdRef.current = null;
  }, [stopSpeaking]);

  const handleStartCall = useCallback(() => {
    ensureAudioContextReady();
    setErrorMessage(null);
    setIsCallActive(true);
    sessionStartRef.current = Date.now();

    if (messages.length === 0) {
      const greeting =
        'Hi, thanks for calling AuraWell Telehealth Clinic. This is AuraVoice. How can I help you today?';
      const now = formatTimeClock();
      setMessages([
        {
          id: `msg-${Date.now()}`,
          role: 'assistant',
          text: greeting,
          timestamp: now,
        },
      ]);
      transcriptRef.current = [{ speaker: 'agent', text: greeting, timestamp: now }];
      historyRef.current = [{ role: 'model', parts: [{ text: greeting }] }];
      void speakText(greeting);
    }
  }, [ensureAudioContextReady, messages.length, speakText]);

  const handleEndCall = useCallback(() => {
    stopSpeaking();
    setIsCallActive(false);

    if (
      !sessionOutcomeLoggedRef.current &&
      transcriptRef.current.some((t) => t.speaker === 'caller')
    ) {
      const durationSec = Math.round((Date.now() - sessionStartRef.current) / 1000);
      const updated = logFaqSession(
        activeCallerNameRef.current,
        transcriptRef.current,
        durationSec
      );
      setCallLogs(updated);
      sessionOutcomeLoggedRef.current = true;
    }
  }, [stopSpeaking]);

  const handleSendMessage = useCallback(
    async (userText: string) => {
      if (!userText.trim() || processingLockRef.current) return;

      ensureAudioContextReady();
      processingLockRef.current = true;
      setIsProcessing(true);
      setErrorMessage(null);

      const now = formatTimeClock();
      const userMsg: ChatMessage = {
        id: `msg-${Date.now()}-u`,
        role: 'user',
        text: userText,
        timestamp: now,
      };
      setMessages((prev) => [...prev, userMsg]);

      transcriptRef.current = [
        ...transcriptRef.current,
        { speaker: 'caller', text: userText, timestamp: now },
      ];

      historyRef.current = [
        ...historyRef.current,
        { role: 'user', parts: [{ text: userText }] },
      ];

      const executedThisTurn: ToolExecutionEvent[] = [];

      try {
        const currentDate = getTodayIsoDate();
        let maxToolIterations = 8;
        let finalReplyText = '';
        let ttsAvailableOnServer = true;
        let ttsAudioIdFromServer: string | undefined;

        while (maxToolIterations > 0) {
          maxToolIterations -= 1;

          const res = await fetch('/api/agent/turn', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: historyRef.current,
              currentDate,
              prefetchTts: voiceReplyEnabledRef.current,
            }),
          });

          const data = (await res.json()) as AgentTurnResponse;
          if (!res.ok) {
            throw new Error(data.error || `Server returned HTTP ${res.status}`);
          }

          if (data.ttsAvailable === false) {
            ttsAvailableOnServer = false;
          }
          if (data.ttsAudioId) {
            ttsAudioIdFromServer = data.ttsAudioId;
          }

          if (data.content) {
            historyRef.current = [...historyRef.current, data.content];
          }

          const calls = data.functionCalls ?? [];
          if (calls.length === 0) {
            finalReplyText = (data.text ?? '').trim();
            break;
          }

          const responseParts: AgentPart[] = [];
          const durationSec = Math.round((Date.now() - sessionStartRef.current) / 1000);

          for (const call of calls) {
            const args = call.args ?? {};
            const toolTime = formatTimeClock();
            let toolOutput: Record<string, unknown> = {};

            if (call.name === 'lookup_caller') {
              const identifier = String(args.identifier ?? '');
              const lookup = executeLookupCaller(identifier);
              if (lookup.found && lookup.caller) {
                activeCallerNameRef.current = lookup.caller.name;
              }
              toolOutput = lookup;
              transcriptRef.current = [
                ...transcriptRef.current,
                {
                  speaker: 'tool',
                  text: `lookup_caller("${identifier}") -> ${
                    lookup.found && lookup.caller
                      ? `Matched ${lookup.caller.name}`
                      : lookup.upcomingAppointments.length > 0
                      ? 'Matched appointment record'
                      : 'No prior record'
                  }`,
                  timestamp: toolTime,
                },
              ];
            } else if (call.name === 'check_available_slots') {
              const date = String(args.date ?? currentDate);
              const slots = executeCheckAvailableSlots(date);
              toolOutput = slots;
              transcriptRef.current = [
                ...transcriptRef.current,
                {
                  speaker: 'tool',
                  text: `check_available_slots("${date}") -> ${slots.availableSlots.length} open slots`,
                  timestamp: toolTime,
                },
              ];
            } else if (call.name === 'book_appointment') {
              const bookingArgs = {
                full_name: String(args.full_name ?? ''),
                identifier: String(args.identifier ?? ''),
                service_type: String(args.service_type ?? 'Telehealth Primary Care'),
                date: String(args.date ?? currentDate),
                time: String(args.time ?? '10:00 AM'),
              };
              activeCallerNameRef.current = bookingArgs.full_name || activeCallerNameRef.current;

              const bookingResult = await executeBookAppointment(
                bookingArgs,
                transcriptRef.current,
                durationSec
              );

              setCallers(bookingResult.callers);
              setAppointments(bookingResult.appointments);
              setCallLogs(bookingResult.callLogs);

              if (bookingResult.success) {
                sessionOutcomeLoggedRef.current = true;
                lastCreatedLogIdRef.current = bookingResult.callLog.id;
                transcriptRef.current = bookingResult.callLog.transcript;
              }

              toolOutput = {
                success: bookingResult.success,
                message: bookingResult.message,
                appointment: bookingResult.appointment,
              };
            } else if (call.name === 'reschedule_appointment') {
              const reschedArgs = {
                patient_identifier: String(args.patient_identifier ?? ''),
                current_date: args.current_date ? String(args.current_date) : undefined,
                new_date: String(args.new_date ?? currentDate),
                new_time: String(args.new_time ?? '10:00 AM'),
              };

              const reschedResult = await executeRescheduleAppointment(
                reschedArgs,
                transcriptRef.current,
                durationSec
              );

              setAppointments(reschedResult.appointments);
              setWaitlist(reschedResult.waitlist);
              setCallLogs(reschedResult.callLogs);

              if (reschedResult.success && reschedResult.callLog) {
                activeCallerNameRef.current = reschedResult.callLog.callerName;
                sessionOutcomeLoggedRef.current = true;
                lastCreatedLogIdRef.current = reschedResult.callLog.id;
                transcriptRef.current = reschedResult.callLog.transcript;
              }

              toolOutput = {
                success: reschedResult.success,
                message: reschedResult.message,
                appointment: reschedResult.appointment,
                waitlistMatch: reschedResult.waitlistMatch,
              };
            } else if (call.name === 'cancel_appointment') {
              const cancelArgs = {
                patient_identifier: String(args.patient_identifier ?? ''),
                date: args.date ? String(args.date) : undefined,
                reason: args.reason ? String(args.reason) : undefined,
              };

              const cancelResult = await executeCancelAppointment(
                cancelArgs,
                transcriptRef.current,
                durationSec
              );

              setAppointments(cancelResult.appointments);
              setWaitlist(cancelResult.waitlist);
              setCallLogs(cancelResult.callLogs);

              if (cancelResult.success && cancelResult.callLog) {
                activeCallerNameRef.current = cancelResult.callLog.callerName;
                sessionOutcomeLoggedRef.current = true;
                lastCreatedLogIdRef.current = cancelResult.callLog.id;
                transcriptRef.current = cancelResult.callLog.transcript;
              }

              toolOutput = {
                success: cancelResult.success,
                message: cancelResult.message,
                waitlistMatch: cancelResult.waitlistMatch,
              };
            } else if (call.name === 'join_waitlist') {
              const wlArgs = {
                full_name: String(args.full_name ?? ''),
                identifier: String(args.identifier ?? ''),
                service_type: String(args.service_type ?? 'Telehealth Primary Care'),
                preferred_date: String(args.preferred_date ?? currentDate),
                preferred_window: String(args.preferred_window ?? 'Anytime'),
                notes: args.notes ? String(args.notes) : undefined,
              };
              activeCallerNameRef.current = wlArgs.full_name || activeCallerNameRef.current;

              const wlResult = await executeJoinWaitlist(
                wlArgs,
                transcriptRef.current,
                durationSec
              );

              setWaitlist(wlResult.waitlist);
              setCallLogs(wlResult.callLogs);
              sessionOutcomeLoggedRef.current = true;
              lastCreatedLogIdRef.current = wlResult.callLog.id;
              transcriptRef.current = wlResult.callLog.transcript;

              toolOutput = {
                success: true,
                entry: wlResult.entry,
                message: wlResult.message,
              };
            } else if (call.name === 'record_symptom_intake') {
              const sevRaw = String(args.severity ?? 'moderate').toLowerCase();
              const severity: 'mild' | 'moderate' | 'severe' =
                sevRaw === 'mild' || sevRaw === 'moderate' || sevRaw === 'severe'
                  ? sevRaw
                  : 'moderate';

              const intakeArgs = {
                patient_identifier: String(args.patient_identifier ?? activeCallerNameRef.current),
                chief_complaint: String(args.chief_complaint ?? ''),
                duration: String(args.duration ?? 'Not specified'),
                severity,
                medications: args.medications ? String(args.medications) : undefined,
                allergies: args.allergies ? String(args.allergies) : undefined,
              };

              const intakeResult = await executeRecordSymptomIntake(
                intakeArgs,
                transcriptRef.current,
                durationSec
              );

              setAppointments(intakeResult.appointments);
              setCallLogs(intakeResult.callLogs);
              activeCallerNameRef.current = intakeResult.callLog.callerName;
              sessionOutcomeLoggedRef.current = true;
              lastCreatedLogIdRef.current = intakeResult.callLog.id;
              transcriptRef.current = intakeResult.callLog.transcript;

              toolOutput = {
                success: true,
                intake: intakeResult.intake,
                attachedAppointment: intakeResult.attachedAppointment?.id ?? null,
                message: intakeResult.message,
              };
            } else if (call.name === 'escalate_to_human') {
              const escArgs = {
                caller_name: String(
                  args.caller_name ?? activeCallerNameRef.current ?? 'Unknown Caller'
                ),
                reason: String(args.reason ?? 'Caller requested human supervisor'),
                urgency_level: (String(args.urgency_level ?? 'high').toLowerCase() as UrgencyLevel),
              };
              activeCallerNameRef.current = escArgs.caller_name;

              const escResult = await executeEscalateToHuman(
                escArgs,
                transcriptRef.current,
                durationSec
              );

              setCallLogs(escResult.callLogs);
              setPriorityAlerts((prev) => [escResult.alert, ...prev]);
              sessionOutcomeLoggedRef.current = true;
              lastCreatedLogIdRef.current = escResult.callLog.id;
              transcriptRef.current = escResult.callLog.transcript;

              toolOutput = {
                escalated: true,
                message: escResult.message,
              };
            }

            executedThisTurn.push({
              id: `tool-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: call.name as AgentToolName,
              args,
              result: toolOutput,
              timestamp: toolTime,
            });

            responseParts.push({
              functionResponse: {
                ...(call.id ? { id: call.id } : {}),
                name: call.name,
                response: toolOutput,
              },
            });
          }

          historyRef.current = [
            ...historyRef.current,
            { role: 'user', parts: responseParts },
          ];
        }

        if (!finalReplyText) {
          finalReplyText =
            "I've taken care of that for you. Is there anything else I can help you with?";
        }

        const replyTime = formatTimeClock();
        const assistantMsg: ChatMessage = {
          id: `msg-${Date.now()}-a`,
          role: 'assistant',
          text: finalReplyText,
          timestamp: replyTime,
          toolsExecuted: executedThisTurn.length > 0 ? executedThisTurn : undefined,
        };

        const agentTranscriptLine: TranscriptLine = {
          speaker: 'agent',
          text: finalReplyText,
          timestamp: replyTime,
        };
        transcriptRef.current = [...transcriptRef.current, agentTranscriptLine];

        if (lastCreatedLogIdRef.current) {
          const targetLogId = lastCreatedLogIdRef.current;
          setCallLogs((prevLogs) => {
            const updated = prevLogs.map((log) =>
              log.id === targetLogId
                ? { ...log, transcript: [...log.transcript, agentTranscriptLine] }
                : log
            );
            saveCallLogs(updated);
            return updated;
          });
        }

        setMessages((prev) => [...prev, assistantMsg]);
        processingLockRef.current = false;
        setIsProcessing(false);

        if (voiceReplyEnabledRef.current) {
          void speakText(finalReplyText, {
            skipServerTts: !ttsAvailableOnServer,
            ttsAudioId: ttsAudioIdFromServer,
          });
        }
      } catch (err: unknown) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to reach AuraVoice backend. Please try again.';
        setErrorMessage(message);
        processingLockRef.current = false;
        setIsProcessing(false);
      }
    },
    [ensureAudioContextReady, speakText]
  );

  const handleToggleAppointmentStatus = (id: string) => {
    const target = appointments.find((a) => a.id === id);
    setAppointments((prev) => {
      const updated = prev.map((apt) => {
        if (apt.id !== id) return apt;
        const nextStatus: Appointment['status'] =
          apt.status === 'Cancelled' ? 'Confirmed' : 'Cancelled';
        return { ...apt, status: nextStatus };
      });
      saveAppointments(updated);
      return updated;
    });

    // If cancelled in UI, automatically flag matching Waiting entry on Smart Waitlist
    if (target && target.status !== 'Cancelled') {
      setWaitlist((prevWl) => {
        const idx = prevWl.findIndex(
          (w) => w.status === 'Waiting' && w.preferredDate === target.date
        );
        if (idx < 0) return prevWl;
        const updatedWl = prevWl.map((w, i) =>
          i === idx ? { ...w, status: 'Matched' as const } : w
        );
        saveWaitlist(updatedWl);
        return updatedWl;
      });
    }
  };

  const handlePromoteWaitlist = (waitlistId: string, date: string, time: string) => {
    const promoted = promoteWaitlistEntry(waitlistId, date, time);
    if (!promoted) return;
    setAppointments(promoted.appointments);
    setWaitlist(promoted.waitlist);
  };

  const handleSaveWebhookUrl = (url: string) => {
    saveWebhookUrl(url);
    setWebhookUrl(url);
  };

  const handleToggleVoiceReply = () => {
    setVoiceReplyEnabled((prev) => {
      if (prev) stopSpeaking();
      return !prev;
    });
  };

  const activeWaitlistCount = waitlist.filter((w) => w.status !== 'Promoted').length;

  return (
    <div className="min-h-screen text-[#090E1A] flex flex-col">
      <audio
        ref={ttsAudioElRef}
        playsInline
        preload="auto"
        className="hidden"
        aria-hidden="true"
      />
      <Header />

      <PriorityAlertBanner
        alerts={priorityAlerts}
        onDismiss={(id) =>
          setPriorityAlerts((prev) => prev.filter((alert) => alert.id !== id))
        }
      />

      <main className="no-scroll-anchor mx-auto w-full max-w-[1380px] flex-1 px-6 py-9 sm:px-8 space-y-12">
        {/* TOP SECTION: Hero Live Voice & Chat Console */}
        <VoiceConsole
          messages={messages}
          isProcessing={isProcessing}
          errorMessage={errorMessage}
          isCallActive={isCallActive}
          voiceReplyEnabled={voiceReplyEnabled}
          isSpeaking={isSpeaking}
          onToggleVoiceReply={handleToggleVoiceReply}
          onStartCall={handleStartCall}
          onEndCall={handleEndCall}
          onSendMessage={handleSendMessage}
          onResetChat={handleResetChat}
          onStopSpeaking={stopSpeaking}
          onPrepareAudio={ensureAudioContextReady}
        />

        {/* BOTTOM SECTION: Clinic Operations Dashboard */}
        <section aria-label="Clinic Operations Dashboard" className="space-y-6 pb-8">
          <div className="flex flex-wrap items-end justify-between gap-3 px-1">
            <div className="space-y-1.5">
              <h2 className="font-display text-2xl sm:text-[26px] leading-tight font-bold tracking-[-0.015em] text-[#090E1A]">
                Clinic Operations Dashboard
              </h2>
              <p className="text-sm leading-relaxed font-medium text-slate-600">
                Track incoming patient calls, upcoming appointments, symptom check-ins, and waitlist openings in real time.
              </p>
            </div>
          </div>

          <KpiStrip callLogs={callLogs} appointments={appointments} waitlist={waitlist} />

          <div className="glass-panel rounded-3xl overflow-hidden">
            {/* Segmented Glass Tab Switcher */}
            <div className="border-b border-slate-900/[0.08] px-6 py-4.5 sm:px-8">
              <nav
                aria-label="Dashboard sections"
                className="inline-flex w-full items-center gap-1.5 overflow-x-auto rounded-2xl border border-slate-900/[0.08] bg-slate-900/[0.05] p-1.5"
              >
                {(
                  [
                    {
                      id: 'logs',
                      label: 'Call Logs & JSON Inspector',
                      icon: FileJson2,
                      count: callLogs.length,
                    },
                    {
                      id: 'appointments',
                      label: 'Appointments & Intake',
                      icon: CalendarDays,
                      count: appointments.filter((a) => a.status !== 'Cancelled').length,
                    },
                    {
                      id: 'waitlist',
                      label: 'Smart Waitlist',
                      icon: Clock,
                      count: activeWaitlistCount,
                    },
                    {
                      id: 'memory',
                      label: 'Caller Memory & Webhook Config',
                      icon: Settings2,
                      count: callers.length,
                    },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`inline-flex flex-1 items-center justify-center gap-2.5 rounded-xl px-4 py-3 text-[13px] font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-white text-[#090E1A] shadow-xs ring-1 ring-slate-900/[0.07]'
                          : 'text-slate-600 hover:bg-white/60 hover:text-[#090E1A]'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 ${
                          isActive ? 'text-[#0F766E]' : 'text-slate-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{tab.label}</span>
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          isActive ? 'text-[#0F766E]' : 'text-slate-400'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="min-h-[420px] p-6 sm:p-8">
              {activeTab === 'logs' && <CallLogsTab callLogs={callLogs} />}
              {activeTab === 'appointments' && (
                <AppointmentsTab
                  appointments={appointments}
                  onToggleStatus={handleToggleAppointmentStatus}
                />
              )}
              {activeTab === 'waitlist' && (
                <WaitlistTab
                  waitlist={waitlist}
                  appointments={appointments}
                  onPromote={handlePromoteWaitlist}
                />
              )}
              {activeTab === 'memory' && (
                <CallerMemoryTab
                  callers={callers}
                  webhookUrl={webhookUrl}
                  onSaveWebhookUrl={handleSaveWebhookUrl}
                />
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
