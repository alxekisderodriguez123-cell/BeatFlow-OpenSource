import React from 'react';

export type LiquidGlassVariant = 'subtle' | 'panel' | 'hero';
export type AuroraAccent = 'cyan' | 'blue' | 'violet' | 'magenta' | 'amber';

interface LiquidGlassSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: LiquidGlassVariant;
  selected?: boolean;
  sheen?: boolean;
  accent?: AuroraAccent;
}

const ACCENT_RING_MAP: Record<AuroraAccent, string> = {
  cyan: 'border-cyan-300/65 shadow-[0_0_26px_-6px_rgba(34,211,238,0.42)]',
  blue: 'border-sky-300/65 shadow-[0_0_26px_-6px_rgba(56,189,248,0.42)]',
  violet: 'border-indigo-300/65 shadow-[0_0_26px_-6px_rgba(129,140,248,0.42)]',
  magenta: 'border-fuchsia-300/65 shadow-[0_0_26px_-6px_rgba(232,121,249,0.42)]',
  amber: 'border-amber-300/65 shadow-[0_0_26px_-6px_rgba(251,191,36,0.34)]',
};

/**
 * Reusable Liquid Glass container for BeatFlow Hop screens (Visual Identity 2.0).
 * Combines obsidian translucent frosted fill, top specular highlight, and optional sheen.
 */
export const LiquidGlassSurface: React.FC<LiquidGlassSurfaceProps> = ({
  variant = 'panel',
  selected = false,
  sheen = false,
  accent = 'cyan',
  className = '',
  children,
  ...rest
}) => {
  const variantClass =
    variant === 'hero'
      ? 'bf-liquid-glass-hero'
      : variant === 'panel'
        ? 'bf-liquid-glass-elevated'
        : 'bf-liquid-glass';

  const selectedClass = selected ? ACCENT_RING_MAP[accent] : '';

  return (
    <div
      className={`relative overflow-hidden ${variantClass} ${selectedClass} ${className}`}
      {...rest}
    >
      {/* Subtle top-edge inner glass reflection */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent"
      />
      {sheen && (
        <span
          aria-hidden="true"
          className="bf-glass-sheen pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/14 to-transparent"
        />
      )}
      {children}
    </div>
  );
};

interface AuroraAmbientBackdropProps {
  animationsEnabled: boolean;
  reactiveLayerRef?: React.RefObject<HTMLDivElement | null>;
  parallaxLayerRef?: React.RefObject<HTMLDivElement | null>;
}

const AURORA_PARTICLES = [
  { left: '10%', bottom: '18%', delay: '0s', dur: '6.4s', color: 'bg-cyan-300' },
  { left: '22%', bottom: '30%', delay: '1.3s', dur: '7.1s', color: 'bg-fuchsia-400' },
  { left: '44%', bottom: '12%', delay: '2.2s', dur: '6.0s', color: 'bg-sky-300' },
  { left: '66%', bottom: '20%', delay: '0.8s', dur: '6.8s', color: 'bg-violet-300' },
  { left: '80%', bottom: '26%', delay: '1.7s', dur: '6.3s', color: 'bg-cyan-400' },
  { left: '90%', bottom: '38%', delay: '2.6s', dur: '7.4s', color: 'bg-pink-400' },
] as const;

/**
 * Lightweight, GPU-composited Aurora ambient layers that sit above the live 2.5D Canvas
 * without obscuring it or causing heavy GPU blur passes on mid-range Android devices.
 */
export const AuroraAmbientBackdrop: React.FC<AuroraAmbientBackdropProps> = ({
  animationsEnabled,
  reactiveLayerRef,
  parallaxLayerRef,
}) => {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {/* Atmospheric depth veil preserving Canvas 2.5D readability */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 90% 75% at 50% 24%, rgba(6, 12, 34, 0.22) 0%, rgba(5, 8, 24, 0.56) 62%, rgba(3, 5, 16, 0.78) 100%)',
        }}
      />

      {/* Parallaxable Aurora light fields (radial gradients = 0 blur filter cost on Android) */}
      <div
        ref={parallaxLayerRef}
        className="absolute -inset-10 transition-transform duration-200 ease-out"
        style={{ willChange: 'transform' }}
      >
        <div
          className={`absolute -top-24 -left-20 w-[62vw] max-w-[680px] h-[52vh] rounded-full ${
            animationsEnabled ? 'bf-aurora-drift' : ''
          }`}
          style={{
            background:
              'radial-gradient(circle at center, rgba(34, 211, 238, 0.22) 0%, rgba(56, 189, 248, 0.09) 45%, transparent 72%)',
          }}
        />
        <div
          className={`absolute -bottom-24 -right-16 w-[66vw] max-w-[740px] h-[56vh] rounded-full ${
            animationsEnabled ? 'bf-aurora-drift-alt' : ''
          }`}
          style={{
            background:
              'radial-gradient(circle at center, rgba(217, 70, 239, 0.20) 0%, rgba(129, 140, 248, 0.11) 46%, transparent 74%)',
          }}
        />
        <div
          className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[58vw] max-w-[640px] h-[42vh] rounded-full"
          style={{
            background:
              'radial-gradient(circle at center, rgba(59, 130, 246, 0.16) 0%, rgba(139, 92, 246, 0.08) 50%, transparent 75%)',
          }}
        />
      </div>

      {/* Music-energy reactive core halo driven via CSS custom property / ref without React re-renders */}
      <div
        ref={reactiveLayerRef}
        className="absolute left-1/2 top-[16%] w-[72vw] max-w-[620px] h-[34vh] rounded-full transition-opacity duration-150"
        style={{
          opacity: 'calc(0.24 + var(--bf-energy, 0.22) * 0.56)',
          transform: 'translate3d(-50%, 0, 0) scale(calc(0.95 + var(--bf-energy, 0.22) * 0.14))',
          background:
            'radial-gradient(ellipse at center, rgba(34, 211, 238, 0.26) 0%, rgba(168, 85, 247, 0.16) 44%, transparent 72%)',
        }}
      />

      {/* Subtle floating aurora particles */}
      {animationsEnabled &&
        AURORA_PARTICLES.map((sp, i) => (
          <span
            key={i}
            className={`bf-ambient-spark absolute w-1.5 h-1.5 rounded-full ${sp.color} opacity-50`}
            style={{
              left: sp.left,
              bottom: sp.bottom,
              animation: `bf-spark-rise ${sp.dur} ease-out ${sp.delay} infinite`,
            }}
          />
        ))}
    </div>
  );
};
