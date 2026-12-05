import React, { useEffect, useRef, useState } from 'react';
import { BeatflowLogo } from './BeatflowLogo';
import { appInitializer, OFFICIAL_LOADING_BG_URL, type AppInitSnapshot } from '../services/appInitializer';

const LOADING_TIPS = [
  'Sigue el ritmo y domina cada canción.',
  'Crea tus propios niveles con Beatflow Creator.',
  'Importa tus canciones favoritas para jugar.',
  'Explora los diferentes mundos.',
  'Comparte tus creaciones con la comunidad.',
];

interface LoadingScreenProps {
  onExitStart?: (snapshot: AppInitSnapshot) => void;
  onReadyComplete: (snapshot: AppInitSnapshot) => void;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ onExitStart, onReadyComplete }) => {
  const [snapshot, setSnapshot] = useState<AppInitSnapshot>(() => appInitializer.getSnapshot());
  const [displayProgress, setDisplayProgress] = useState<number>(() =>
    Math.min(100, Math.max(0, appInitializer.getSnapshot().progress)),
  );
  const [tipIndex, setTipIndex] = useState(0);
  const [tipVisible, setTipVisible] = useState(true);
  const [entered, setEntered] = useState(false);
  const [exiting, setExiting] = useState(false);
  const minDisplayMetRef = useRef(false);
  const finishTriggeredRef = useRef(false);

  // Trigger smooth fade-in immediately after mount (smooth crossfade from black intro exit)
  useEffect(() => {
    const raf = requestAnimationFrame(() => setEntered(true));
    const minTimer = window.setTimeout(() => {
      minDisplayMetRef.current = true;
    }, 650);

    // Ensure initialization is active even if intro skipped via error
    void appInitializer.startPreload();
    const unsubscribe = appInitializer.subscribe((next) => {
      setSnapshot(next);
    });

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(minTimer);
      unsubscribe();
    };
  }, []);

  // Rotate commercial game tips smoothly
  useEffect(() => {
    let switchTimer: number | null = null;
    const interval = window.setInterval(() => {
      setTipVisible(false);
      switchTimer = window.setTimeout(() => {
        setTipIndex((prev) => (prev + 1) % LOADING_TIPS.length);
        setTipVisible(true);
      }, 240);
    }, 3200);

    return () => {
      window.clearInterval(interval);
      if (switchTimer !== null) window.clearTimeout(switchTimer);
    };
  }, []);

  // Smoothly animate displayed percentage toward real initialization percentage (never fake stalling)
  useEffect(() => {
    const target = snapshot.ready ? 100 : snapshot.progress;
    let frame = 0;

    const tick = () => {
      setDisplayProgress((prev) => {
        if (prev >= target) return target;
        const delta = target - prev;
        const step = delta > 20 ? Math.ceil(delta * 0.25) : Math.max(1, Math.ceil(delta * 0.18));
        return Math.min(target, prev + step);
      });
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [snapshot.progress, snapshot.ready]);

  // Exit seamlessly into Main Menu once real initialization is 100% complete
  useEffect(() => {
    if (!snapshot.ready || displayProgress < 100 || finishTriggeredRef.current) return;

    const completeExit = () => {
      if (finishTriggeredRef.current) return;
      finishTriggeredRef.current = true;
      setExiting(true);
      onExitStart?.(snapshot);
      window.setTimeout(() => {
        onReadyComplete(snapshot);
      }, 520);
    };

    if (minDisplayMetRef.current) {
      const settle = window.setTimeout(completeExit, 180);
      return () => window.clearTimeout(settle);
    }

    const waitTimer = window.setTimeout(completeExit, 550);
    return () => window.clearTimeout(waitTimer);
  }, [snapshot, displayProgress, onExitStart, onReadyComplete]);

  return (
    <div
      className={`fixed inset-0 z-40 bg-[#040714] overflow-hidden select-none transition-opacity duration-500 ease-out ${
        exiting ? 'opacity-0 pointer-events-none' : entered ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Official Panoramic Artwork Background (preserved full-bleed without baking UI into it) */}
      <img
        src={OFFICIAL_LOADING_BG_URL}
        alt="BEATFLOW HOP"
        draggable={false}
        className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
      />

      {/* Subtle luminous depth veil centered for UI contrast while keeping panoramic perimeter open */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 75% 65% at 50% 48%, rgba(4, 7, 22, 0.42) 0%, rgba(4, 7, 22, 0.28) 55%, rgba(2, 4, 14, 0.72) 100%)',
        }}
      />

      {/* Independent Interactive Loading Overlay */}
      <div
        className="relative z-10 flex flex-col items-center justify-between w-full h-full px-5 pt-6 pb-12 sm:px-8 sm:pt-10 sm:pb-14"
        style={{
          paddingTop: 'calc(1.5rem + var(--sat))',
          paddingBottom: 'calc(2.5rem + var(--sab))',
          paddingLeft: 'calc(1.25rem + var(--sal))',
          paddingRight: 'calc(1.25rem + var(--sar))',
        }}
      >
        {/* Top Discrete Studio Lockup */}
        <div className="flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#05091d]/65 border border-cyan-400/25 backdrop-blur-sm">
          <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_8px_#22d3ee]" />
          <span className="text-[10px] sm:text-[11px] font-semibold tracking-[0.26em] uppercase text-cyan-100/90">
            XanderAI Games
          </span>
        </div>

        {/* Center Official Game Logo */}
        <div className="my-auto flex flex-col items-center">
          <BeatflowLogo hero animate showTagline energy={0.35 + (displayProgress / 100) * 0.35} />
        </div>

        {/* Bottom-Center Progress HUD & Rotating Commercial Tips */}
        <div className="w-full max-w-md space-y-3 bg-[#05091d]/78 border border-cyan-400/35 rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4 backdrop-blur-md shadow-[0_0_32px_rgba(14,165,233,0.22)]">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="text-cyan-100/90 font-medium truncate">{snapshot.statusText}</span>
            <span className="font-mono-num font-bold text-sm text-cyan-300 tabular-nums shrink-0">
              {displayProgress}%
            </span>
          </div>

          {/* Animated Luminous Progress Bar */}
          <div className="relative w-full h-2.5 rounded-full bg-slate-950/90 border border-cyan-500/30 overflow-hidden">
            <div
              className="relative h-full rounded-full bg-gradient-to-r from-cyan-400 via-indigo-400 to-fuchsia-500 transition-[width] duration-150 ease-out shadow-[0_0_16px_rgba(34,211,238,0.65)]"
              style={{ width: `${displayProgress}%` }}
            >
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/45 to-transparent bf-scan-sheen" />
            </div>
          </div>

          {/* Rotating Commercial Tips */}
          <div className="min-h-[20px] flex items-center justify-center text-center pt-0.5">
            <p
              className={`text-[11px] sm:text-xs text-slate-200/95 tracking-wide transition-opacity duration-300 ${
                tipVisible ? 'opacity-100' : 'opacity-0'
              }`}
            >
              {LOADING_TIPS[tipIndex]}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
