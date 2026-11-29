import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RotateCcw,
  Send,
  Square,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { ChatMessage, ToolExecutionEvent } from '../types';
import { WaveformOrb, type OrbState } from './WaveformOrb';

interface VoiceConsoleProps {
  messages: ChatMessage[];
  isProcessing: boolean;
  errorMessage: string | null;
  isCallActive: boolean;
  voiceReplyEnabled: boolean;
  isSpeaking: boolean;
  onToggleVoiceReply: () => void;
  onStartCall: () => void;
  onEndCall: () => void;
  onSendMessage: (text: string) => void;
  onResetChat: () => void;
  onStopSpeaking: () => void;
  onPrepareAudio?: () => void;
}

const SAMPLE_PROMPTS = [
  'Hi, this is Maya Lin. Please move my 10:00 AM visit today to 3:30 PM.',
  'Record pre-visit intake for Marcus Vance: morning migraines for 4 days, moderate severity, taking Ibuprofen, no allergies.',
  'Add Claire Bennett (claire@example.com) to the Primary Care waitlist for tomorrow morning.',
  'I am having severe chest pain and shortness of breath right now.',
];

function summarizeToolExecution(tool: ToolExecutionEvent): string {
  const args = tool.args ?? {};
  const result = tool.result ?? {};
  if (tool.name === 'lookup_caller') {
    const caller = result.caller as { name?: string } | undefined;
    return result.found && caller?.name
      ? `Matched ${caller.name}`
      : `Checked (${String(args.identifier ?? '')})`;
  }
  if (tool.name === 'check_available_slots') {
    const slots = result.availableSlots as string[] | undefined;
    return `${String(args.date ?? '')} · ${slots?.length ?? 0} open`;
  }
  if (tool.name === 'book_appointment') {
    return `${String(args.service_type ?? 'Visit')} · ${String(args.date ?? '')} ${String(
      args.time ?? ''
    )}`;
  }
  if (tool.name === 'reschedule_appointment') {
    return `Moved to ${String(args.new_date ?? '')} ${String(args.new_time ?? '')}`;
  }
  if (tool.name === 'cancel_appointment') {
    return `Cancelled (${String(args.patient_identifier ?? 'Visit')})`;
  }
  if (tool.name === 'join_waitlist') {
    return `${String(args.full_name ?? 'Caller')} · ${String(args.preferred_date ?? '')}`;
  }
  if (tool.name === 'record_symptom_intake') {
    return `${String(args.severity ?? 'moderate').toUpperCase()} · ${String(
      args.duration ?? ''
    )}`;
  }
  if (tool.name === 'escalate_to_human') {
    return `${String(args.urgency_level ?? 'high').toUpperCase()} · ${String(
      args.caller_name ?? 'Caller'
    )}`;
  }
  return '';
}

function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const base64 = res.includes(',') ? res.split(',')[1] : res;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

export function VoiceConsole({
  messages,
  isProcessing,
  errorMessage,
  isCallActive,
  voiceReplyEnabled,
  isSpeaking,
  onToggleVoiceReply,
  onStartCall,
  onEndCall,
  onSendMessage,
  onResetChat,
  onStopSpeaking,
  onPrepareAudio,
}: VoiceConsoleProps) {
  const [inputText, setInputText] = useState('');
  const [isMuted, setIsMuted] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [callDurationSec, setCallDurationSec] = useState(0);

  const feedContainerRef = useRef<HTMLDivElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const vadIntervalRef = useRef<number | null>(null);
  const isRecordingRef = useRef(false);
  const isManualRecordingRef = useRef(false);
  const speechStartAtRef = useRef(0);
  const lastVoiceAtRef = useRef(0);
  const ignoreNextAudioRef = useRef(false);

  const callActiveRef = useRef(isCallActive);
  const mutedRef = useRef(isMuted);
  const speakingRef = useRef(isSpeaking);
  const processingRef = useRef(isProcessing);
  const transcribingRef = useRef(isTranscribing);
  const onSendMessageRef = useRef(onSendMessage);

  callActiveRef.current = isCallActive;
  mutedRef.current = isMuted;
  speakingRef.current = isSpeaking;
  processingRef.current = isProcessing;
  transcribingRef.current = isTranscribing;
  onSendMessageRef.current = onSendMessage;

  useEffect(() => {
    const container = feedContainerRef.current;
    if (!container) return;
    if (messages.length === 0 && !isProcessing && !isTranscribing) return;
    const raf = window.requestAnimationFrame(() => {
      container.scrollTop = container.scrollHeight;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [messages, isProcessing, isTranscribing]);

  useEffect(() => {
    if (!isCallActive) {
      setCallDurationSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setCallDurationSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isCallActive]);

  const stopActiveRecorder = useCallback((discard = false) => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      ignoreNextAudioRef.current = discard;
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
    isRecordingRef.current = false;
    isManualRecordingRef.current = false;
    setIsRecording(false);
  }, []);

  const beginRecordingClip = useCallback((manual: boolean) => {
    const stream = mediaStreamRef.current;
    if (!stream || isRecordingRef.current || mutedRef.current) return;
    if (typeof MediaRecorder === 'undefined') {
      setSpeechNotice('Audio recording is not supported in this browser. Use text input below.');
      return;
    }

    const mimeType = pickSupportedAudioMimeType();
    try {
      let recorder: MediaRecorder;
      try {
        recorder = mimeType
          ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 })
          : new MediaRecorder(stream, { audioBitsPerSecond: 32000 });
      } catch {
        recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      }

      chunksRef.current = [];
      ignoreNextAudioRef.current = false;
      isRecordingRef.current = true;
      isManualRecordingRef.current = manual;
      speechStartAtRef.current = Date.now();
      lastVoiceAtRef.current = Date.now();
      setIsRecording(true);
      setSpeechNotice(null);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        isRecordingRef.current = false;
        isManualRecordingRef.current = false;
        setIsRecording(false);

        if (ignoreNextAudioRef.current) {
          chunksRef.current = [];
          return;
        }

        const recordedType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: recordedType });
        chunksRef.current = [];

        if (blob.size < 900) {
          return;
        }

        setIsTranscribing(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const res = await fetch('/api/agent/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64,
              mimeType: recordedType,
            }),
          });
          const data = (await res.json()) as { transcript?: string; error?: string };
          if (!res.ok) {
            throw new Error(data.error || 'Voice transcription failed.');
          }
          const text = (data.transcript ?? '').trim();
          if (text) {
            onSendMessageRef.current(text);
          } else if (manual) {
            setSpeechNotice(
              'No speech detected in clip. Please speak closer to your mic or try again.'
            );
          }
        } catch (err: unknown) {
          const msg =
            err instanceof Error ? err.message : 'Unable to transcribe voice audio.';
          setSpeechNotice(msg);
        } finally {
          setIsTranscribing(false);
        }
      };

      recorderRef.current = recorder;
      recorder.start(120);
    } catch {
      isRecordingRef.current = false;
      setIsRecording(false);
      setSpeechNotice('Could not start microphone recorder. Please use text input below.');
    }
  }, []);

  const cleanupAudioPipeline = useCallback(() => {
    if (vadIntervalRef.current !== null) {
      window.clearInterval(vadIntervalRef.current);
      vadIntervalRef.current = null;
    }
    stopActiveRecorder(true);
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    analyserRef.current = null;
    setAudioLevel(0);
  }, [stopActiveRecorder]);

  useEffect(() => {
    return () => {
      cleanupAudioPipeline();
    };
  }, [cleanupAudioPipeline]);

  useEffect(() => {
    if (isMuted || isSpeaking || isProcessing) {
      if (isRecordingRef.current && !isManualRecordingRef.current) {
        stopActiveRecorder(true);
      }
    }
  }, [isMuted, isSpeaking, isProcessing, stopActiveRecorder]);

  const handleStartCallWithMic = async () => {
    setSpeechNotice(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setSpeechNotice(
          'Microphone capture is unavailable in this browser context. You can still test via text.'
        );
        onStartCall();
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      mediaStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.75;
      source.connect(analyser);

      audioContextRef.current = ctx;
      analyserRef.current = analyser;

      const buffer = new Float32Array(analyser.fftSize);

      vadIntervalRef.current = window.setInterval(() => {
        if (!analyserRef.current || !callActiveRef.current) return;

        if (
          mutedRef.current ||
          speakingRef.current ||
          processingRef.current ||
          transcribingRef.current
        ) {
          setAudioLevel(0);
          return;
        }

        analyserRef.current.getFloatTimeDomainData(buffer);
        let sumSq = 0;
        for (let i = 0; i < buffer.length; i++) {
          sumSq += buffer[i] * buffer[i];
        }
        const rms = Math.sqrt(sumSq / buffer.length);
        const normalized = Math.min(1, rms * 8.5);
        setAudioLevel(normalized);

        const now = Date.now();
        const SPEECH_START_RMS = 0.022;
        const SPEECH_KEEP_RMS = 0.015;
        const SILENCE_HANGOVER_MS = 600;
        const MIN_UTTERANCE_MS = 300;

        if (!isRecordingRef.current) {
          if (rms > SPEECH_START_RMS) {
            beginRecordingClip(false);
          }
        } else {
          if (rms > SPEECH_KEEP_RMS) {
            lastVoiceAtRef.current = now;
          } else if (
            !isManualRecordingRef.current &&
            now - lastVoiceAtRef.current > SILENCE_HANGOVER_MS &&
            now - speechStartAtRef.current > MIN_UTTERANCE_MS
          ) {
            stopActiveRecorder(false);
          }
        }
      }, 65);

      setIsMuted(false);
      onStartCall();
    } catch {
      setSpeechNotice(
        'Microphone permission was denied or no microphone was found. Allow access in browser settings or type in the chat.'
      );
      setIsMuted(true);
      onStartCall();
    }
  };

  const handleToggleCall = () => {
    onPrepareAudio?.();
    if (isCallActive) {
      cleanupAudioPipeline();
      setIsMuted(false);
      setSpeechNotice(null);
      onEndCall();
    } else {
      handleStartCallWithMic();
    }
  };

  const handleManualVoiceButton = () => {
    onPrepareAudio?.();
    if (!isCallActive || isMuted || isTranscribing || isProcessing) return;
    if (isSpeaking) {
      onStopSpeaking();
    }
    if (isRecording) {
      stopActiveRecorder(false);
    } else {
      beginRecordingClip(true);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onPrepareAudio?.();
    const trimmed = inputText.trim();
    if (!trimmed || isProcessing || isTranscribing) return;
    setInputText('');
    onStopSpeaking();
    onSendMessage(trimmed);
  };

  const orbState: OrbState = isTranscribing
    ? 'transcribing'
    : isProcessing
    ? 'thinking'
    : isSpeaking
    ? 'speaking'
    : isRecording
    ? 'recording'
    : isCallActive
    ? 'listening'
    : 'idle';

  return (
    <section
      aria-label="Live Voice and Chat Console"
      className="glass-panel rounded-3xl overflow-hidden"
    >
      {/* Bold Top Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-900/[0.08] px-7 py-5">
        <div className="min-w-0 space-y-1">
          <h1 className="font-display text-xl sm:text-[22px] leading-tight font-bold tracking-[-0.015em] text-[#0B1120]">
            AuraVoice Concierge Online
          </h1>
          <p className="text-[13px] leading-relaxed font-medium text-slate-600">
            AuraWell Telehealth & Wellness · Real-Time Voice & Appointment Reception
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleVoiceReply}
            aria-pressed={voiceReplyEnabled}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              voiceReplyEnabled
                ? 'border-[#0F766E]/30 bg-teal-500/12 text-[#0F766E] hover:bg-teal-500/18'
                : 'border-slate-900/12 bg-white/85 text-slate-600 hover:bg-white'
            }`}
          >
            {voiceReplyEnabled ? (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            )}
            <span>Voice Reply {voiceReplyEnabled ? 'On' : 'Off'}</span>
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={onResetChat}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-900/12 bg-white/85 px-3.5 py-2.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-white hover:text-[#0B1120] cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New Session</span>
            </button>
          )}
        </div>
      </div>

      {/* Wide Hero Two-Pane Body: Smoked-Glass Acoustic Stage (Left) + Live Conversation Feed (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 lg:min-h-[480px]">
        {/* Left Pane: Smoked-Obsidian Voice Theater */}
        <div className="p-6 sm:p-7 lg:col-span-5 flex flex-col">
          <div className="glass-stage-dark flex flex-1 flex-col items-center justify-between gap-6 rounded-2xl px-6 py-8">
            <div className="w-full text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-teal-300/90">
                Voice Channel
              </p>
            </div>

            <WaveformOrb
              state={orbState}
              isMuted={isMuted}
              audioLevel={audioLevel}
              callDurationSec={callDurationSec}
              isCallActive={isCallActive}
            />

            <div className="w-full space-y-3">
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleToggleCall}
                  className={`inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-bold tracking-tight transition-all focus-visible:outline-2 focus-visible:outline-offset-2 whitespace-nowrap cursor-pointer ${
                    isCallActive
                      ? 'bg-red-500 text-white shadow-lg shadow-red-600/30 hover:bg-red-600 focus-visible:outline-red-400'
                      : 'bg-white text-[#0B1120] shadow-xl shadow-black/30 hover:bg-teal-50 focus-visible:outline-white'
                  }`}
                >
                  {isCallActive ? (
                    <>
                      <PhoneOff className="h-4 w-4" aria-hidden="true" />
                      <span>End Voice Call</span>
                    </>
                  ) : (
                    <>
                      <Phone className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                      <span>Start Voice Call</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={!isCallActive}
                  onClick={() => setIsMuted((m) => !m)}
                  aria-pressed={isMuted}
                  className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                    !isCallActive
                      ? 'cursor-not-allowed border-white/10 bg-white/[0.04] text-slate-500'
                      : isMuted
                      ? 'cursor-pointer border-amber-400/50 bg-amber-400/20 text-amber-200 hover:bg-amber-400/30'
                      : 'cursor-pointer border-white/20 bg-white/10 text-slate-100 hover:bg-white/15'
                  }`}
                >
                  {isMuted ? (
                    <MicOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Mic className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{isMuted ? 'Unmute' : 'Mute'}</span>
                </button>
              </div>

              {isCallActive && !isMuted && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    disabled={isTranscribing || isProcessing}
                    onClick={handleManualVoiceButton}
                    className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                      isRecording
                        ? 'border-teal-300/60 bg-teal-500/25 text-teal-100 hover:bg-teal-500/35'
                        : 'border-white/20 bg-white/10 text-white hover:bg-white/15'
                    }`}
                  >
                    {isRecording ? (
                      <>
                        <Square className="h-3 w-3 fill-current text-teal-300" aria-hidden="true" />
                        <span>Finish & Send Voice</span>
                      </>
                    ) : (
                      <>
                        <Mic className="h-3.5 w-3.5 text-teal-300" aria-hidden="true" />
                        <span>Tap to Speak Manually</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {speechNotice && (
                <div className="rounded-xl border border-amber-400/30 bg-amber-400/15 px-3.5 py-2.5 text-center text-xs leading-relaxed text-amber-100">
                  {speechNotice}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Pane: Live Conversation Feed & Text Fallback */}
        <div className="flex flex-col border-t border-slate-900/[0.08] lg:col-span-7 lg:border-t-0 lg:border-l">
          <div
            ref={feedContainerRef}
            className="no-scroll-anchor h-[440px] overflow-y-auto px-6 py-6 sm:px-7 space-y-5"
          >
            {messages.length === 0 ? (
              <div className="flex min-h-full flex-col justify-center space-y-5 py-2">
                <div className="space-y-2">
                  <p className="font-display text-lg leading-snug font-semibold tracking-[-0.01em] text-[#0B1120]">
                    Speak on a live call or run a quick patient scenario
                  </p>
                  <p className="text-[13px] leading-relaxed text-slate-600">
                    AuraVoice verifies patient memory, inspects live 30-minute clinic slots, confirms bookings, and triggers priority escalations in real time.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3">
                  {SAMPLE_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={isProcessing || isTranscribing}
                      onClick={() => {
                        onPrepareAudio?.();
                        onSendMessage(prompt);
                      }}
                      className="glass-subtle block w-full rounded-xl px-4.5 py-3.5 text-left text-[13px] leading-relaxed font-medium text-slate-700 transition-all hover:border-[#0F766E]/40 hover:bg-white hover:text-[#0B1120] cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div key={msg.id} className="space-y-2.5">
                  {msg.toolsExecuted && msg.toolsExecuted.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {msg.toolsExecuted.map((tool) => {
                        const summary = summarizeToolExecution(tool);
                        return (
                          <div
                            key={tool.id}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#0F766E]/25 bg-teal-500/[0.09] px-3 py-1.5 text-xs font-medium text-[#0F766E] backdrop-blur-sm"
                          >
                            <Zap className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span className="font-mono text-[11px]">
                              Executed: {tool.name}
                            </span>
                            {summary && (
                              <span className="text-[11px] text-teal-800/80">· {summary}</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div
                    className={`flex flex-col ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4.5 py-3 text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-[#0B1120] text-white shadow-sm'
                          : 'glass-subtle text-slate-800'
                      }`}
                    >
                      {msg.text}
                    </div>
                    <span className="mt-1.5 px-1 font-mono text-[11px] tabular-nums text-slate-400">
                      {msg.role === 'user' ? 'Caller' : 'AuraVoice'} · {msg.timestamp}
                    </span>
                  </div>
                </div>
              ))
            )}

            {(isTranscribing || isProcessing) && (
              <div className="flex items-start">
                <div className="glass-subtle rounded-2xl px-4.5 py-3 text-[13px] font-medium text-slate-600">
                  {isTranscribing
                    ? 'Transcribing caller audio...'
                    : 'Checking clinic schedule & composing response...'}
                </div>
              </div>
            )}

            {errorMessage && (
              <div className="rounded-xl border border-red-200 bg-red-50/90 px-4 py-3 text-[13px] leading-relaxed text-red-800">
                {errorMessage}
              </div>
            )}
          </div>

          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-3 border-t border-slate-900/[0.08] bg-white/55 px-6 py-4.5 sm:px-7 backdrop-blur-md"
          >
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Type a message as a caller (silent test fallback)..."
              readOnly={isProcessing || isTranscribing}
              aria-busy={isProcessing || isTranscribing}
              className="flex-1 rounded-xl border border-slate-900/12 bg-white/90 px-4 py-3 text-sm text-[#0B1120] placeholder:text-slate-400 focus:border-[#0F766E] focus:bg-white focus:outline-none read-only:bg-slate-50/90 read-only:text-slate-500"
            />
            <button
              type="submit"
              disabled={!inputText.trim() || isProcessing || isTranscribing}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0B1120] px-5 py-3 text-xs font-bold text-white shadow-xs transition-all hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
