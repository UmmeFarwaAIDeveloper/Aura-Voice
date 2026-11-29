import { useEffect, useState } from 'react';
import { motion } from 'motion/react';

export type OrbState =
  | 'idle'
  | 'listening'
  | 'recording'
  | 'transcribing'
  | 'thinking'
  | 'speaking';

interface WaveformOrbProps {
  state: OrbState;
  isMuted: boolean;
  audioLevel?: number; // 0..1
  callDurationSec?: number;
  isCallActive?: boolean;
}

const BAR_WEIGHTS = [0.38, 0.64, 0.9, 0.75, 1.0, 0.82, 0.94, 0.66, 0.44];

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function WaveformOrb({
  state,
  isMuted,
  audioLevel = 0,
  callDurationSec = 0,
  isCallActive = false,
}: WaveformOrbProps) {
  const [tick, setTick] = useState(0);

  // Continuous gentle tick even in idle so the waveform gently breathes, faster when active
  useEffect(() => {
    const intervalMs = state === 'idle' ? 130 : 75;
    const interval = window.setInterval(() => {
      setTick((t) => (t + 1) % 3600);
    }, intervalMs);
    return () => window.clearInterval(interval);
  }, [state]);

  const isListeningOrRecording =
    (state === 'listening' || state === 'recording') && !isMuted;

  const statusLabel =
    state === 'recording' && !isMuted
      ? 'Capturing Caller Voice'
      : state === 'listening'
      ? isMuted
        ? 'Microphone Muted'
        : 'Listening Hands-Free'
      : state === 'transcribing'
      ? 'Transcribing Speech'
      : state === 'thinking'
      ? 'Executing Clinic Actions'
      : state === 'speaking'
      ? 'AuraVoice Speaking'
      : 'Clinic Concierge Ready';

  const reactiveScale = isListeningOrRecording
    ? 1 + Math.min(audioLevel * 0.24, 0.24)
    : state === 'speaking'
    ? 1.08 + Math.sin(tick * 0.28) * 0.04
    : 1;

  // Dynamic color palette shift while voice call is open vs idle
  const auraGradient =
    state === 'thinking' || state === 'transcribing'
      ? 'conic-gradient(from 0deg, rgba(245, 158, 11, 0.65), rgba(20, 184, 166, 0.55), rgba(56, 189, 248, 0.55), rgba(245, 158, 11, 0.65))'
      : isCallActive && !isMuted
      ? 'conic-gradient(from 0deg, rgba(20, 184, 166, 0.78), rgba(56, 189, 248, 0.72), rgba(99, 102, 241, 0.65), rgba(16, 185, 129, 0.78), rgba(20, 184, 166, 0.78))'
      : isMuted && isCallActive
      ? 'conic-gradient(from 0deg, rgba(245, 158, 11, 0.4), rgba(148, 163, 184, 0.3), rgba(245, 158, 11, 0.4))'
      : 'conic-gradient(from 0deg, rgba(20, 184, 166, 0.42), rgba(56, 189, 248, 0.35), rgba(45, 212, 191, 0.28), rgba(20, 184, 166, 0.42))';

  const coreBackground =
    state === 'thinking' || state === 'transcribing'
      ? 'radial-gradient(circle at 32% 28%, rgba(251, 191, 36, 0.42), rgba(15, 23, 42, 0.88) 72%)'
      : state === 'speaking'
      ? 'radial-gradient(circle at 32% 28%, rgba(45, 212, 191, 0.92), rgba(13, 148, 136, 0.94) 55%, rgba(15, 118, 110, 0.98) 100%)'
      : state === 'recording' && !isMuted
      ? 'radial-gradient(circle at 32% 28%, rgba(56, 189, 248, 0.85), rgba(13, 148, 136, 0.92) 55%, rgba(17, 94, 89, 0.98) 100%)'
      : isCallActive && !isMuted
      ? 'radial-gradient(circle at 32% 28%, rgba(20, 184, 166, 0.38), rgba(14, 116, 144, 0.32) 52%, rgba(9, 14, 26, 0.88) 100%)'
      : 'radial-gradient(circle at 32% 28%, rgba(45, 212, 191, 0.22), rgba(15, 23, 42, 0.86) 72%)';

  return (
    <div className="flex flex-col items-center justify-center py-3">
      <div className="relative flex h-40 w-40 items-center justify-center">
        {/* Slow breathing ambient aurora cloud (color-shifts smoothly when call is open) */}
        <div
          className={`pointer-events-none absolute inset-2 rounded-full blur-2xl transition-opacity duration-500 ${
            isCallActive && !isMuted ? 'animate-orb-aurora opacity-95' : 'animate-orb-breathe opacity-75'
          }`}
          style={{ background: auraGradient }}
          aria-hidden="true"
        />

        {/* Expanding sonar ripples when voice call is active & unmuted */}
        {isCallActive && !isMuted && (
          <>
            <div
              className="pointer-events-none absolute inset-6 rounded-full border border-teal-300/45 animate-orb-ripple"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute inset-6 rounded-full border border-sky-300/35 animate-orb-ripple-delayed"
              aria-hidden="true"
            />
          </>
        )}

        {/* Outer rotating orbital gradient arc */}
        <div
          className={`pointer-events-none absolute inset-2 rounded-full ${
            isCallActive && !isMuted ? 'animate-orb-orbit-fast' : 'animate-orb-orbit'
          }`}
          style={{
            background:
              'conic-gradient(from 0deg, transparent 0deg, rgba(45, 212, 191, 0.65) 65deg, rgba(56, 189, 248, 0.45) 120deg, transparent 190deg, transparent 360deg)',
            WebkitMask: 'radial-gradient(farthest-side, transparent calc(100% - 1.5px), #000 calc(100% - 1px))',
            mask: 'radial-gradient(farthest-side, transparent calc(100% - 1.5px), #000 calc(100% - 1px))',
          }}
          aria-hidden="true"
        />

        {/* Inner counter-rotating orbital arc */}
        <div
          className="pointer-events-none absolute inset-5 rounded-full animate-orb-orbit-reverse"
          style={{
            background:
              'conic-gradient(from 180deg, transparent 0deg, rgba(255, 255, 255, 0.35) 55deg, rgba(20, 184, 166, 0.4) 110deg, transparent 175deg, transparent 360deg)',
            WebkitMask: 'radial-gradient(farthest-side, transparent calc(100% - 1.5px), #000 calc(100% - 1px))',
            mask: 'radial-gradient(farthest-side, transparent calc(100% - 1.5px), #000 calc(100% - 1px))',
          }}
          aria-hidden="true"
        />

        {/* Core liquid-glass sphere (no awkward rectangular highlight bar) */}
        <motion.div
          animate={{ scale: reactiveScale }}
          transition={{ type: 'spring', stiffness: 260, damping: 20 }}
          className={`relative z-10 flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border backdrop-blur-xl shadow-2xl transition-colors duration-300 ${
            state === 'speaking'
              ? 'border-teal-200/70 text-white shadow-teal-500/40'
              : state === 'recording' && !isMuted
              ? 'border-sky-200/75 text-white shadow-teal-500/45'
              : state === 'thinking' || state === 'transcribing'
              ? 'border-amber-300/60 text-amber-100 shadow-amber-500/20'
              : isCallActive && !isMuted
              ? 'border-teal-300/50 text-teal-200 shadow-teal-500/25'
              : 'border-white/25 text-teal-100/90 shadow-black/50'
          }`}
          style={{
            background: coreBackground,
            boxShadow:
              'inset 0 1px 1px rgba(255, 255, 255, 0.35), inset 0 -10px 24px rgba(0, 0, 0, 0.35)',
          }}
        >
          {/* Living color-shifting inner gradient while voice call is open */}
          {isCallActive && !isMuted && (
            <div
              className="pointer-events-none absolute -inset-4 rounded-full opacity-55 mix-blend-screen animate-orb-aurora"
              style={{
                background:
                  'conic-gradient(from 45deg, rgba(20, 184, 166, 0.6), rgba(56, 189, 248, 0.55), rgba(129, 140, 248, 0.5), rgba(16, 185, 129, 0.6), rgba(20, 184, 166, 0.6))',
              }}
              aria-hidden="true"
            />
          )}

          {/* Smooth curved spherical glass sheen */}
          <div
            className="pointer-events-none absolute inset-0 rounded-full"
            style={{
              background:
                'radial-gradient(circle at 32% 22%, rgba(255, 255, 255, 0.26) 0%, rgba(255, 255, 255, 0.04) 38%, transparent 62%)',
            }}
            aria-hidden="true"
          />

          {/* Continuous animated voice bars */}
          <div className="relative z-10 flex h-9 items-center gap-[3.5px]" aria-hidden="true">
            {BAR_WEIGHTS.map((weight, i) => {
              let heightPct = 24;
              if (isMuted && isCallActive) {
                heightPct = 18 + (i % 3) * 6;
              } else if (state === 'idle') {
                // Slow, serene liquid breathing wave even before call starts
                const gentleWave = (Math.sin(tick * 0.22 + i * 0.65) + 1) * 0.5;
                heightPct = 22 + gentleWave * weight * 34;
              } else if (state === 'thinking' || state === 'transcribing') {
                const wave = Math.abs(Math.sin(tick * 0.48 + i * 0.72));
                heightPct = 24 + wave * 58;
              } else if (state === 'speaking') {
                const wave = Math.abs(Math.sin(tick * 0.65 + i * 0.85));
                heightPct = 28 + wave * weight * 72;
              } else if (state === 'recording') {
                const boost = Math.max(0.36, audioLevel * 1.65);
                const wave = Math.abs(Math.sin(tick * 0.62 + i * 0.65));
                heightPct = 24 + Math.min(1, wave * weight * boost) * 76;
              } else if (state === 'listening') {
                const boost = Math.max(0.28, audioLevel * 1.45);
                const wave = (Math.sin(tick * 0.36 + i * 0.6) + 1) * 0.5;
                heightPct = 22 + Math.min(1, wave * weight * boost * 1.25) * 68;
              }

              return (
                <span
                  key={i}
                  className="w-[3.5px] rounded-full bg-current transition-[height] duration-100"
                  style={{ height: `${Math.min(100, Math.round(heightPct))}%` }}
                />
              );
            })}
          </div>
        </motion.div>
      </div>

      <div className="mt-4 flex items-center gap-2.5 text-sm font-semibold tracking-normal text-white/95">
        <span>{statusLabel}</span>
        {isCallActive && (
          <>
            <span className="text-slate-500" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-xs tabular-nums text-teal-300">
              {formatTimer(callDurationSec)}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
