import React, { useEffect, useRef, useState } from 'react';
import { audioEngine } from '../services/audioEngine';

interface CountdownOverlayProps {
  active: boolean;
  title?: string;
  subtitle?: string;
  onComplete: () => void;
}

const STEP_DURATION_MS = 820;

export const CountdownOverlay: React.FC<CountdownOverlayProps> = ({
  active,
  title,
  subtitle,
  onComplete,
}) => {
  const [step, setStep] = useState<number>(3);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (!active) return;
    setStep(3);
    audioEngine.playUiTick();

    const t1 = window.setTimeout(() => {
      setStep(2);
      audioEngine.playUiTick();
    }, STEP_DURATION_MS);

    const t2 = window.setTimeout(() => {
      setStep(1);
      audioEngine.playUiTick();
    }, STEP_DURATION_MS * 2);

    const t3 = window.setTimeout(() => {
      onCompleteRef.current();
    }, STEP_DURATION_MS * 3);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [active]);

  if (!active) return null;

  const ringColor =
    step === 3
      ? 'border-cyan-400/80 shadow-[0_0_46px_rgba(34,211,238,0.52)] text-cyan-200'
      : step === 2
        ? 'border-fuchsia-400/80 shadow-[0_0_46px_rgba(232,121,249,0.52)] text-fuchsia-200'
        : 'border-amber-300/85 shadow-[0_0_52px_rgba(251,191,36,0.58)] text-amber-200';

  return (
    <div
      className="fixed inset-0 z-45 flex items-center justify-center bg-[#040714]/25 pointer-events-auto select-none"
      role="status"
      aria-live="assertive"
      aria-label={`Iniciando en ${step}`}
    >
      <div className="flex flex-col items-center gap-3 px-6 text-center">
        {subtitle && (
          <span className="px-3 py-1 rounded-full bg-[#060b20]/88 border border-cyan-400/35 text-[11px] font-bold tracking-[0.18em] text-cyan-200 uppercase">
            {subtitle}
          </span>
        )}

        <div
          key={step}
          className={`bf-countdown-pop w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-[#05091d]/88 border-2 flex items-center justify-center ${ringColor}`}
        >
          <span className="font-display italic font-bold text-6xl sm:text-7xl leading-none tabular-nums drop-shadow-[0_0_18px_currentColor]">
            {step}
          </span>
        </div>

        {title && (
          <div className="max-w-xs sm:max-w-sm px-3.5 py-1.5 rounded-xl bg-[#05091d]/85 border border-white/10 text-xs sm:text-sm font-semibold text-white truncate">
            {title}
          </div>
        )}
      </div>
    </div>
  );
};
