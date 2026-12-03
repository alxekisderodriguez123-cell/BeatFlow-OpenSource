import React from 'react';
import { OFFICIAL_LOGO_URL } from '../services/appInitializer';

interface BeatflowLogoProps {
  compact?: boolean;
  hero?: boolean;
  showTagline?: boolean;
  energy?: number;
  animate?: boolean;
  reducedMotion?: boolean;
}

export const BeatflowLogo: React.FC<BeatflowLogoProps> = ({
  compact = false,
  hero = false,
  showTagline = !compact,
  energy = 0.25,
  animate = true,
  reducedMotion = false,
}) => {
  const pulse = animate && !reducedMotion ? Math.max(0, Math.min(1, energy)) : 0.22;
  const glowIntensity = Math.round(14 + pulse * 18);
  const scale = animate && !reducedMotion && !compact ? 1 + pulse * 0.024 : 1;

  const sizeClass = compact
    ? 'w-44 sm:w-48'
    : hero
      ? 'w-64 sm:w-80 md:w-96'
      : 'w-52 sm:w-60 md:w-64';

  return (
    <div
      className={`flex flex-col items-center select-none ${
        animate && !reducedMotion && !compact ? 'bf-fade-up bf-float-slow' : ''
      }`}
    >
      <div
        className={`relative ${sizeClass} aspect-[16/10] overflow-hidden flex items-center justify-center transition-transform duration-150`}
        style={{
          transform: `scale(${scale.toFixed(3)})`,
          filter: `drop-shadow(0 0 ${glowIntensity}px rgba(34,211,238,${(0.32 + pulse * 0.34).toFixed(2)})) drop-shadow(0 0 ${Math.round(glowIntensity * 0.7)}px rgba(217,70,239,0.28))`,
        }}
      >
        <img
          src={OFFICIAL_LOGO_URL}
          alt="BEATFLOW HOP"
          draggable={false}
          className="w-full h-full object-cover object-center mix-blend-screen pointer-events-none"
        />
      </div>

      {showTagline && (
        <p className="mt-1 text-xs sm:text-sm font-medium tracking-wide text-slate-100/95 text-center drop-shadow-[0_2px_10px_rgba(0,0,0,0.92)]">
          Feel the <span className="text-cyan-300 font-semibold">music</span>. Play the{' '}
          <span className="text-fuchsia-300 font-semibold">rhythm</span>.
        </p>
      )}
    </div>
  );
};
