import React from 'react';
import { OFFICIAL_LOGO_URL } from '../services/appInitializer';

interface BeatflowLogoProps {
  compact?: boolean;
  hero?: boolean;
  centerpiece?: boolean;
  showTagline?: boolean;
  energy?: number;
  liveEnergyCssVar?: boolean;
  animate?: boolean;
  reducedMotion?: boolean;
}

export const BeatflowLogo: React.FC<BeatflowLogoProps> = ({
  compact = false,
  hero = false,
  centerpiece = false,
  showTagline = !compact,
  energy = 0.25,
  liveEnergyCssVar = false,
  animate = true,
  reducedMotion = false,
}) => {
  const activeMotion = animate && !reducedMotion;
  const pulse = activeMotion ? Math.max(0, Math.min(1, energy)) : 0.22;
  const glowIntensity = Math.round(14 + pulse * 14);
  const scale = activeMotion && !compact ? 1 + pulse * 0.022 : 1;

  const sizeClass = compact
    ? 'w-40 sm:w-44'
    : hero
      ? 'w-64 sm:w-80 md:w-96'
      : centerpiece
        ? 'w-48 sm:w-60 md:w-72'
        : 'w-52 sm:w-60 md:w-64';

  const haloOpacity = liveEnergyCssVar && activeMotion
    ? 'calc(0.32 + var(--bf-energy, 0.22) * 0.56)'
    : (0.34 + pulse * 0.36).toFixed(2);

  const logoTransform =
    liveEnergyCssVar && activeMotion && !compact
      ? 'scale(calc(1 + var(--bf-energy, 0.22) * 0.032))'
      : `scale(${scale.toFixed(3)})`;

  return (
    <div
      className={`relative flex flex-col items-center select-none ${
        activeMotion && !compact ? 'bf-fade-up bf-float-slow' : ''
      }`}
    >
      {/* Aurora layered glow behind official emblem (radial gradient = lightweight on Android GPU) */}
      {!compact && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-10 -inset-y-4 rounded-full transition-opacity duration-150"
          style={{
            opacity: haloOpacity,
            background:
              'radial-gradient(ellipse 68% 60% at 50% 48%, rgba(34, 211, 238, 0.28) 0%, rgba(99, 102, 241, 0.22) 44%, rgba(232, 121, 249, 0.14) 68%, transparent 80%)',
          }}
        />
      )}

      <div
        className={`relative ${sizeClass} aspect-[16/10] overflow-hidden flex items-center justify-center transition-transform duration-150`}
        style={{
          transform: logoTransform,
          filter: `drop-shadow(0 0 ${glowIntensity}px rgba(34,211,238,${(0.28 + pulse * 0.26).toFixed(2)}))`,
        }}
      >
        <img
          src={OFFICIAL_LOGO_URL}
          alt="BEATFLOW HOP"
          draggable={false}
          className="w-full h-full object-cover object-center mix-blend-screen pointer-events-none"
        />
      </div>

      {/* Luminous glass horizon line */}
      {!compact && (
        <div
          aria-hidden="true"
          className="relative w-44 sm:w-64 h-px mt-0.5 bg-gradient-to-r from-transparent via-cyan-300/75 to-transparent"
        >
          <span
            className="absolute left-1/2 -translate-x-1/2 -top-px w-20 h-[3px] rounded-full bg-gradient-to-r from-cyan-300 via-white to-fuchsia-400"
            style={{ opacity: haloOpacity }}
          />
        </div>
      )}

      {showTagline && (
        <p className="relative mt-1.5 text-[11px] sm:text-xs font-medium tracking-[0.06em] text-slate-100/95 text-center drop-shadow-[0_2px_10px_rgba(0,0,0,0.92)]">
          Feel the <span className="text-cyan-300 font-semibold">music</span>. Play the{' '}
          <span className="text-fuchsia-300 font-semibold">rhythm</span>.
        </p>
      )}
    </div>
  );
};
