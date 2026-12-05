import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  BookOpen,
  Crown,
  Disc3,
  Globe,
  Layers,
  Music,
  Play,
  Settings,
  Sliders,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { BeatflowLogo } from './BeatflowLogo';
import { AuroraAmbientBackdrop, LiquidGlassSurface, type AuroraAccent } from './ui/LiquidGlass';
import { menuAmbientAudio } from '../services/menuAmbientAudio';
import type { MenuAmbientConfig, SongMetadata } from '../types/game';

interface MainMenuProps {
  bestScore: number;
  selectedSong: SongMetadata | null;
  songCount: number;
  menuAmbientConfig?: MenuAmbientConfig;
  reducedMotion?: boolean;
  appActive?: boolean;
  isActiveScreen?: boolean;
  onPlayClick: () => void;
  onOpenTutorial?: () => void;
  onToggleMenuMusic?: () => void;
  onParallaxChange?: (nx: number, ny: number) => void;
  onNavigate: (screen: 'music' | 'records' | 'settings' | 'creator' | 'community') => void;
}

type MenuItemId =
  | 'play'
  | 'music'
  | 'creator'
  | 'community'
  | 'records'
  | 'settings'
  | 'tutorial';

interface MenuItemDef {
  id: MenuItemId;
  label: string;
  tag: string;
  subtitle: string;
  accent: AuroraAccent;
  icon: React.ComponentType<{ className?: string }>;
  ctaLabel: string;
}

const ACCENT_STYLES: Record<
  AuroraAccent,
  {
    selectedCard: string;
    hoverCard: string;
    iconBox: string;
    iconBoxSelected: string;
    tag: string;
    previewBorder: string;
  }
> = {
  cyan: {
    selectedCard:
      'border-cyan-300/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_0_26px_-6px_rgba(34,211,238,0.45)]',
    hoverCard: 'hover:border-cyan-300/45',
    iconBox: 'bg-cyan-500/12 border-cyan-400/25 text-cyan-200',
    iconBoxSelected: 'bg-cyan-400/24 border-cyan-300/65 text-white',
    tag: 'text-cyan-300',
    previewBorder: 'border-cyan-400/35',
  },
  blue: {
    selectedCard:
      'border-sky-300/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_0_26px_-6px_rgba(56,189,248,0.45)]',
    hoverCard: 'hover:border-sky-300/45',
    iconBox: 'bg-sky-500/12 border-sky-400/25 text-sky-200',
    iconBoxSelected: 'bg-sky-400/24 border-sky-300/65 text-white',
    tag: 'text-sky-300',
    previewBorder: 'border-sky-400/35',
  },
  violet: {
    selectedCard:
      'border-indigo-300/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_0_26px_-6px_rgba(129,140,248,0.45)]',
    hoverCard: 'hover:border-indigo-300/45',
    iconBox: 'bg-indigo-500/14 border-indigo-400/28 text-indigo-200',
    iconBoxSelected: 'bg-indigo-400/26 border-indigo-300/65 text-white',
    tag: 'text-indigo-300',
    previewBorder: 'border-indigo-400/35',
  },
  magenta: {
    selectedCard:
      'border-fuchsia-300/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_0_26px_-6px_rgba(232,121,249,0.45)]',
    hoverCard: 'hover:border-fuchsia-300/45',
    iconBox: 'bg-fuchsia-500/14 border-fuchsia-400/28 text-fuchsia-200',
    iconBoxSelected: 'bg-fuchsia-400/26 border-fuchsia-300/65 text-white',
    tag: 'text-fuchsia-300',
    previewBorder: 'border-fuchsia-400/35',
  },
  amber: {
    selectedCard:
      'border-amber-300/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_0_24px_-6px_rgba(251,191,36,0.36)]',
    hoverCard: 'hover:border-amber-300/45',
    iconBox: 'bg-amber-500/12 border-amber-400/25 text-amber-200',
    iconBoxSelected: 'bg-amber-400/22 border-amber-300/60 text-amber-100',
    tag: 'text-amber-300',
    previewBorder: 'border-amber-400/35',
  },
};

const SPECTRUM_BAR_COUNT = 12;

export const MainMenu: React.FC<MainMenuProps> = ({
  bestScore,
  selectedSong,
  songCount,
  menuAmbientConfig,
  reducedMotion = false,
  appActive = true,
  isActiveScreen = true,
  onPlayClick,
  onOpenTutorial,
  onToggleMenuMusic,
  onParallaxChange,
  onNavigate,
}) => {
  const animationsOn = (menuAmbientConfig?.menuAnimationsEnabled ?? true) && !reducedMotion;
  const ambientMusicOn = menuAmbientConfig?.musicEnabled ?? true;
  const loopShouldRun = animationsOn && appActive && isActiveScreen;

  const [activePreviewId, setActivePreviewId] = useState<MenuItemId>('play');
  const [pressedNavId, setPressedNavId] = useState<MenuItemId | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const reactiveLayerRef = useRef<HTMLDivElement>(null);
  const parallaxBackdropRef = useRef<HTMLDivElement>(null);
  const parallaxStageRef = useRef<HTMLDivElement>(null);
  const spectrumBarRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const miniBarRefs = useRef<Array<HTMLSpanElement | null>>([]);

  const rafRef = useRef(0);
  const lastSampleRef = useRef(0);
  const pointerLockUntilRef = useRef(0);
  const pressResetTimerRef = useRef<number | null>(null);

  // Zero-React-rerender audio-reactive Aurora glow & equalizer bars
  useEffect(() => {
    const applyBands = (levels: number[], energyVal: number) => {
      rootRef.current?.style.setProperty('--bf-energy', energyVal.toFixed(3));
      const bars = spectrumBarRefs.current;
      for (let i = 0; i < SPECTRUM_BAR_COUNT; i++) {
        const el = bars[i];
        if (!el) continue;
        // Symmetrical mirror across center for balanced rhythm identity
        const bandIdx = i < 6 ? 5 - i : i - 6;
        const val = levels[bandIdx] ?? 0.25;
        const scaleY = 0.24 + Math.min(1, Math.max(0, val)) * 0.76;
        el.style.transform = `scaleY(${scaleY.toFixed(3)})`;
      }
      const miniBars = miniBarRefs.current;
      for (let i = 0; i < 3; i++) {
        const el = miniBars[i];
        if (!el) continue;
        const val = levels[i * 2] ?? 0.25;
        const scaleY = ambientMusicOn ? 0.28 + Math.min(1, Math.max(0, val)) * 0.72 : 0.22;
        el.style.transform = `scaleY(${scaleY.toFixed(3)})`;
      }
    };

    if (!loopShouldRun) {
      applyBands([0.2, 0.28, 0.36, 0.32, 0.26, 0.2], 0.2);
      return;
    }

    const step = (now: number) => {
      if (now - lastSampleRef.current >= 48) {
        lastSampleRef.current = now;
        const bands = menuAmbientAudio.getAmbientBands(now * 0.001);
        applyBands(
          [
            bands.subBass,
            bands.bass,
            bands.lowMid,
            bands.mid,
            bands.highMid,
            bands.treble,
          ],
          bands.energy,
        );
      }
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [loopShouldRun, ambientMusicOn]);

  // Lightweight GPU parallax helper (ref-based = no React re-renders)
  const applyParallaxTransforms = useMemo(() => {
    return (nx: number, ny: number) => {
      onParallaxChange?.(nx, ny);
      if (parallaxBackdropRef.current) {
        parallaxBackdropRef.current.style.transform = `translate3d(${(nx * -8).toFixed(1)}px, ${(ny * -6).toFixed(1)}px, 0)`;
      }
      if (parallaxStageRef.current) {
        parallaxStageRef.current.style.transform = `translate3d(${(nx * -2.6).toFixed(1)}px, ${(ny * -2.0).toFixed(1)}px, 0)`;
      }
    };
  }, [onParallaxChange]);

  // Subtle mobile tilt parallax when supported by Android WebView without extra polling
  useEffect(() => {
    if (!loopShouldRun || typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      return;
    }

    let smoothX = 0;
    let smoothY = 0;

    const handleOrientation = (ev: DeviceOrientationEvent) => {
      if (performance.now() < pointerLockUntilRef.current) return;
      if (ev.gamma === null || ev.beta === null) return;
      const targetX = Math.max(-1, Math.min(1, ev.gamma / 28));
      const targetY = Math.max(-1, Math.min(1, (ev.beta - 42) / 28));
      smoothX = smoothX * 0.8 + targetX * 0.2;
      smoothY = smoothY * 0.8 + targetY * 0.2;
      applyParallaxTransforms(smoothX, smoothY);
    };

    window.addEventListener('deviceorientation', handleOrientation, { passive: true });
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation);
    };
  }, [loopShouldRun, applyParallaxTransforms]);

  useEffect(() => {
    return () => {
      if (pressResetTimerRef.current !== null) {
        window.clearTimeout(pressResetTimerRef.current);
      }
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!loopShouldRun) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    pointerLockUntilRef.current = performance.now() + 1800;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    applyParallaxTransforms(nx, ny);
  };

  const handlePointerLeave = () => {
    applyParallaxTransforms(0, 0);
  };

  const menuItems = useMemo<MenuItemDef[]>(
    () => [
      {
        id: 'play',
        label: 'Jugar',
        tag: selectedSong ? `${Math.round(selectedSong.profile?.bpm ?? 120)} BPM` : 'Listo',
        subtitle: selectedSong
          ? `${selectedSong.title} · ${selectedSong.artist}`
          : 'Elige una pista MP3 para comenzar',
        accent: 'cyan',
        icon: Play,
        ctaLabel: selectedSong ? 'CONFIGURAR Y JUGAR' : 'SELECCIONAR CANCIÓN',
      },
      {
        id: 'music',
        label: 'Mi Música',
        tag: `${songCount}`,
        subtitle:
          songCount > 0
            ? `${songCount} canciones locales analizadas`
            : 'Importa tus archivos MP3 al dispositivo',
        accent: 'blue',
        icon: Music,
        ctaLabel: 'ABRIR MI MÚSICA',
      },
      {
        id: 'creator',
        label: 'BeatFlow Creator',
        tag: 'v3',
        subtitle: 'Editor manual con casillas TAP, HOLD, SLIDE y triggers FX',
        accent: 'magenta',
        icon: Wrench,
        ctaLabel: 'ABRIR CREATOR',
      },
      {
        id: 'community',
        label: 'Comunidad',
        tag: 'Hub',
        subtitle: 'Explora mapas personalizados y música con licencia',
        accent: 'magenta',
        icon: Globe,
        ctaLabel: 'IR A COMUNIDAD',
      },
      {
        id: 'records',
        label: 'Récords',
        tag: bestScore > 0 ? bestScore.toLocaleString('es-ES') : '0',
        subtitle: 'Puntuaciones máximas, combos y precisión histórica',
        accent: 'amber',
        icon: Trophy,
        ctaLabel: 'VER RÉCORDS',
      },
      {
        id: 'settings',
        label: 'Configuración',
        tag: 'Ajustes',
        subtitle: 'Carriles, sensibilidad táctil, cámara 2.5D y audio',
        accent: 'violet',
        icon: Settings,
        ctaLabel: 'ABRIR CONFIGURACIÓN',
      },
      {
        id: 'tutorial',
        label: 'Tutorial',
        tag: 'Práctica',
        subtitle: 'Domina Tap, Hold y Slide continuo sin límite de fallos',
        accent: 'cyan',
        icon: BookOpen,
        ctaLabel: 'ABRIR TUTORIAL',
      },
    ],
    [bestScore, selectedSong, songCount],
  );

  const playItem = menuItems[0];
  const secondaryItems = menuItems.slice(1);
  const activeItem = menuItems.find((m) => m.id === activePreviewId) ?? playItem;

  const triggerDestination = (id: MenuItemId) => {
    setActivePreviewId(id);
    setPressedNavId(id);
    if (pressResetTimerRef.current !== null) {
      window.clearTimeout(pressResetTimerRef.current);
    }
    pressResetTimerRef.current = window.setTimeout(() => {
      setPressedNavId(null);
    }, 260);

    switch (id) {
      case 'play':
        onPlayClick();
        break;
      case 'music':
        onNavigate('music');
        break;
      case 'creator':
        onNavigate('creator');
        break;
      case 'community':
        onNavigate('community');
        break;
      case 'records':
        onNavigate('records');
        break;
      case 'settings':
        onNavigate('settings');
        break;
      case 'tutorial':
        onOpenTutorial?.();
        break;
    }
  };

  const motionStateAttr = !appActive || !isActiveScreen
    ? 'paused'
    : !animationsOn
      ? 'reduced'
      : undefined;

  return (
    <div
      ref={rootRef}
      data-motion={motionStateAttr}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="safe-area-all relative z-10 flex flex-col w-full h-full overflow-hidden"
    >
      {/* Layered Aurora + Rhythm Energy Ambient Backdrop */}
      <AuroraAmbientBackdrop
        animationsEnabled={animationsOn}
        reactiveLayerRef={reactiveLayerRef}
        parallaxLayerRef={parallaxBackdropRef}
      />

      <div className="relative z-10 flex flex-col w-full h-full px-3.5 py-2.5 sm:px-7 sm:py-4 lg:px-10 lg:py-4 overflow-hidden">
        {/* TOP GLASS HEADER */}
        <header className="relative z-10 flex items-center justify-between gap-2.5 w-full max-w-6xl mx-auto pb-2 sm:pb-3 shrink-0">
          {/* Personal Record Glass Card */}
          <motion.button
            type="button"
            whileTap={animationsOn ? { scale: 0.97 } : undefined}
            onClick={() => triggerDestination('records')}
            className="bf-btn-press bf-liquid-glass group relative flex items-center gap-2.5 min-h-[44px] px-3.5 sm:px-4 py-1.5 rounded-2xl hover:border-cyan-300/60 text-left cursor-pointer overflow-hidden"
            aria-label="Récord personal"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-amber-200/45 to-transparent"
            />
            <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-amber-400/20 to-cyan-400/15 border border-amber-300/35 flex items-center justify-center shrink-0">
              <Crown className="w-4 h-4 text-amber-300" />
            </span>
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="text-[10px] sm:text-[11px] font-semibold tracking-[0.14em] text-cyan-200/90 uppercase whitespace-nowrap">
                Récord
              </span>
              <span className="font-mono-num text-sm sm:text-base font-bold text-white tabular-nums">
                {bestScore.toLocaleString('es-ES')}
              </span>
            </div>
          </motion.button>

          {/* Header Right Cluster: Ambient Music + Settings */}
          <div className="flex items-center gap-2 shrink-0">
            {onToggleMenuMusic && (
              <motion.button
                type="button"
                whileTap={animationsOn ? { scale: 0.97 } : undefined}
                onClick={onToggleMenuMusic}
                className="bf-btn-press bf-liquid-glass relative flex items-center gap-2 min-h-[44px] px-3 sm:px-3.5 rounded-2xl hover:border-cyan-300/60 text-slate-100 cursor-pointer overflow-hidden"
                aria-label={
                  ambientMusicOn
                    ? 'Silenciar música oficial del menú'
                    : 'Activar música oficial del menú'
                }
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-2.5 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
                />
                {ambientMusicOn ? (
                  <Volume2 className="w-4 h-4 text-cyan-300 shrink-0" />
                ) : (
                  <VolumeX className="w-4 h-4 text-slate-400 shrink-0" />
                )}
                <span className="hidden sm:inline text-[11px] font-semibold tracking-wide text-slate-100 whitespace-nowrap">
                  {ambientMusicOn ? 'Tema Oficial' : 'Silencio'}
                </span>
                {/* Live 3-bar mini rhythm equalizer */}
                <span className="flex items-end gap-[2px] h-3.5" aria-hidden="true">
                  {[0, 1, 2].map((idx) => (
                    <span
                      key={idx}
                      ref={(el) => {
                        miniBarRefs.current[idx] = el;
                      }}
                      className={`w-[3px] h-full rounded-full origin-bottom transition-opacity duration-200 ${
                        idx === 0
                          ? 'bg-cyan-300'
                          : idx === 1
                            ? 'bg-indigo-300'
                            : 'bg-fuchsia-400'
                      }`}
                      style={{
                        opacity: ambientMusicOn ? 0.92 : 0.3,
                        transform: 'scaleY(0.32)',
                      }}
                    />
                  ))}
                </span>
              </motion.button>
            )}

            <motion.button
              type="button"
              whileTap={animationsOn ? { scale: 0.96 } : undefined}
              onClick={() => triggerDestination('settings')}
              className="bf-btn-press bf-liquid-glass group relative flex items-center justify-center min-h-[44px] min-w-[44px] rounded-2xl hover:border-cyan-300/60 text-slate-100 hover:text-cyan-200 cursor-pointer overflow-hidden"
              aria-label="Configuración"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-2 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
              />
              <Settings className="w-5 h-5 transition-transform duration-300 group-hover:rotate-45" />
            </motion.button>
          </div>
        </header>

        {/* MAIN CENTERED STAGE (scroll-safe on compact viewports & landscape phones) */}
        <div
          ref={parallaxStageRef}
          className="relative z-10 flex-1 min-h-0 w-full max-w-6xl mx-auto overflow-y-auto beatflow-scroll transition-transform duration-150 ease-out"
          style={{ willChange: 'transform' }}
        >
          <div className="min-h-full flex flex-col justify-center gap-3 sm:gap-4 py-1 sm:py-2">
            {/* CENTRAL BEATFLOW IDENTITY SHOWCASE */}
            <section
              aria-label="Identidad BeatFlow Hop"
              className="relative flex flex-col items-center justify-center text-center shrink-0 pt-0.5 pb-1"
            >
              <BeatflowLogo
                centerpiece
                liveEnergyCssVar
                animate={menuAmbientConfig?.menuAnimationsEnabled ?? true}
                reducedMotion={reducedMotion}
              />

              {/* Symmetrical Neon Aurora Audio Energy Spectrum */}
              <div
                className="mt-2 flex items-end justify-center gap-1 h-4"
                aria-hidden="true"
              >
                {Array.from({ length: SPECTRUM_BAR_COUNT }).map((_, idx) => {
                  const gradientCol =
                    idx < 3 || idx >= 9
                      ? 'bg-cyan-400'
                      : idx < 5 || idx >= 7
                        ? 'bg-sky-400'
                        : 'bg-fuchsia-400';
                  return (
                    <span
                      key={idx}
                      ref={(el) => {
                        spectrumBarRefs.current[idx] = el;
                      }}
                      className={`w-1.5 sm:w-2 h-full rounded-full origin-bottom ${gradientCol}`}
                      style={{
                        opacity: ambientMusicOn ? 0.88 : 0.28,
                        transform: 'scaleY(0.28)',
                        willChange: 'transform',
                      }}
                    />
                  );
                })}
              </div>

              {/* Quiet Unboxed Active Track Metadata Strip */}
              <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs text-slate-300/90 max-w-full px-2">
                {selectedSong ? (
                  <>
                    <span className="font-semibold text-cyan-300">Pista activa</span>
                    <span aria-hidden="true" className="text-slate-500">
                      ·
                    </span>
                    <span className="font-medium text-white truncate max-w-[200px] sm:max-w-[320px]">
                      {selectedSong.title}
                    </span>
                    <span aria-hidden="true" className="text-slate-500">
                      ·
                    </span>
                    <span className="font-mono-num text-fuchsia-300 tabular-nums whitespace-nowrap">
                      {Math.round(selectedSong.profile?.bpm ?? 120)} BPM
                    </span>
                  </>
                ) : (
                  <span className="text-slate-300/85">
                    Importa tu música MP3 para generar niveles al ritmo
                  </span>
                )}
              </div>
            </section>

            {/* MAIN LIQUID GLASS HUB GRID */}
            <div className="w-full grid grid-cols-1 md:grid-cols-12 gap-3 sm:gap-4 items-stretch">
              {/* LEFT / HERO COLUMN: Prominent Play Card + Contextual Preview Panel (md+) */}
              <div className="md:col-span-5 flex flex-col gap-3">
                {/* 1. HERO PLAY CARD (Dominant Primary CTA) */}
                <motion.button
                  type="button"
                  initial={animationsOn ? { opacity: 0, y: 14 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  whileTap={animationsOn ? { scale: 0.98 } : undefined}
                  whileHover={animationsOn ? { y: -2 } : undefined}
                  onMouseEnter={() => setActivePreviewId('play')}
                  onFocus={() => setActivePreviewId('play')}
                  onClick={() => triggerDestination('play')}
                  className={`bf-btn-press bf-liquid-glass-hero group relative w-full rounded-2xl p-3.5 sm:p-4 text-left cursor-pointer overflow-hidden transition-shadow ${
                    activePreviewId === 'play' || pressedNavId === 'play'
                      ? 'border-cyan-200/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.34),0_0_34px_-6px_rgba(34,211,238,0.58)]'
                      : 'hover:border-cyan-200/70'
                  }`}
                >
                  {/* Specular rim & occasional glass reflection sweep */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/55 to-transparent"
                  />
                  {animationsOn && (
                    <span
                      aria-hidden="true"
                      className="bf-glass-sheen pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/18 to-transparent"
                    />
                  )}

                  <div className="relative flex items-center gap-3.5">
                    {/* Artwork / Luminous Disc Jewel */}
                    {selectedSong?.coverArtDataUrl ? (
                      <img
                        src={selectedSong.coverArtDataUrl}
                        alt={selectedSong.title}
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-cover shrink-0 border border-cyan-200/50 shadow-lg"
                      />
                    ) : (
                      <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-white/12 border border-white/30 flex items-center justify-center shrink-0 shadow-inner">
                        <Disc3 className="w-7 h-7 sm:w-8 sm:h-8 text-cyan-200" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-bold text-lg sm:text-xl text-white tracking-wide">
                          {playItem.label}
                        </span>
                        <span className="font-mono-num text-[11px] font-bold text-cyan-100 tabular-nums whitespace-nowrap shrink-0">
                          {playItem.tag}
                        </span>
                      </div>
                      <p className="text-xs text-cyan-50/90 truncate mt-0.5">
                        {playItem.subtitle}
                      </p>

                      <div className="mt-2.5 flex items-center justify-between gap-2 pt-2 border-t border-white/18">
                        <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-display font-bold tracking-[0.12em] text-white whitespace-nowrap">
                          <Play className="w-3.5 h-3.5 fill-current text-cyan-200" />
                          <span>{playItem.ctaLabel}</span>
                        </span>
                        <ArrowRight className="w-4 h-4 text-cyan-100 shrink-0 transition-transform duration-150 group-hover:translate-x-1" />
                      </div>
                    </div>
                  </div>
                </motion.button>

                {/* Dynamic Contextual Liquid Glass Preview Panel (Tablet / Desktop) */}
                <LiquidGlassSurface
                  variant="panel"
                  accent={activeItem.accent}
                  className={`hidden md:flex flex-1 min-h-0 flex-col justify-between rounded-2xl p-4 transition-colors duration-200 ${
                    ACCENT_STYLES[activeItem.accent].previewBorder
                  }`}
                >
                  <div key={activeItem.id} className="bf-panel-enter space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[11px] font-bold tracking-[0.16em] text-cyan-300 uppercase">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Vista Previa · {activeItem.label}</span>
                      </div>
                      <span
                        className={`font-mono-num text-xs font-bold tabular-nums ${
                          ACCENT_STYLES[activeItem.accent].tag
                        }`}
                      >
                        {activeItem.tag}
                      </span>
                    </div>

                    {activeItem.id === 'play' && (
                      <div className="space-y-3">
                        <p className="text-xs text-slate-200/90 leading-relaxed">
                          {selectedSong
                            ? `Sincroniza ${selectedSong.title} con generación rítmica 2.5D y elige carriles de 4K a 8K.`
                            : 'Importa tus canciones MP3 para generar niveles automáticos sincronizados al ritmo.'}
                        </p>
                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="rounded-xl bg-slate-950/60 border border-cyan-400/25 p-2.5">
                            <div className="text-[10px] font-bold text-cyan-300 tracking-wider">
                              TAP
                            </div>
                            <div className="text-[11px] text-slate-200 mt-0.5">
                              Golpe rítmico
                            </div>
                          </div>
                          <div className="rounded-xl bg-slate-950/60 border border-indigo-400/25 p-2.5">
                            <div className="text-[10px] font-bold text-indigo-300 tracking-wider">
                              HOLD
                            </div>
                            <div className="text-[11px] text-slate-200 mt-0.5">
                              Cinta continua
                            </div>
                          </div>
                          <div className="rounded-xl bg-slate-950/60 border border-fuchsia-400/25 p-2.5">
                            <div className="text-[10px] font-bold text-fuchsia-300 tracking-wider">
                              SLIDE
                            </div>
                            <div className="text-[11px] text-slate-200 mt-0.5">
                              Ruta multi-giro
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {activeItem.id === 'music' && (
                      <div className="space-y-2.5">
                        <div className="font-display font-bold text-base text-white">
                          Biblioteca Musical Local
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          Gestiona tus archivos MP3 importados, analiza BPM, transientes, drops y paletas cromáticas directamente en el dispositivo.
                        </p>
                        <div className="flex items-center gap-3 text-[11px] font-mono-num text-cyan-300">
                          <span>{songCount} canciones almacenadas</span>
                          <span aria-hidden="true">·</span>
                          <span>Audio offline IndexedDB</span>
                        </div>
                      </div>
                    )}

                    {activeItem.id === 'creator' && (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 font-display font-bold text-base text-white">
                          <Layers className="w-4 h-4 text-fuchsia-300" />
                          <span>BeatFlow Creator</span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          Crea niveles manuales cuadro a cuadro sobre la línea de tiempo musical con casillas TAP, HOLD, SLIDE con múltiples giros, triggers de cámara 2.5D y exportación completa en .zip.
                        </p>
                      </div>
                    )}

                    {activeItem.id === 'community' && (
                      <div className="space-y-2">
                        <div className="font-display font-bold text-base text-white">
                          Comunidad BeatFlow
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          Descubre niveles creados por la comunidad, prueba pistas con licencia verificada, guarda favoritos o ábrelos en Creator para estudiarlos y hacer remix.
                        </p>
                      </div>
                    )}

                    {activeItem.id === 'records' && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-bold tracking-wider text-amber-300 uppercase">
                          Mejor Puntuación Global
                        </div>
                        <div className="font-mono-num font-bold text-3xl text-white tabular-nums">
                          {bestScore.toLocaleString('es-ES')}
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          Consulta estadísticas por canción, precisión, combos máximos, Perfect Chain y variantes de carriles.
                        </p>
                      </div>
                    )}

                    {activeItem.id === 'settings' && (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 font-display font-bold text-base text-white">
                          <Sliders className="w-4 h-4 text-indigo-300" />
                          <span>Calibración y Motor 2.5D</span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          Personaliza carriles (4K a 8K), cámara cinematográfica, intensidad de efectos de bordes, sensibilidad táctil, latencia de audio y calidad gráfica adaptativa.
                        </p>
                      </div>
                    )}

                    {activeItem.id === 'tutorial' && (
                      <div className="space-y-2">
                        <div className="font-display font-bold text-base text-white">
                          Práctica Interactiva
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          Aprende a golpear casillas TAP, sostener notas HOLD y seguir trayectorias SLIDE continuas en una partida sin derrota.
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="pt-3 mt-3 border-t border-white/10 flex items-center justify-between gap-2.5">
                    <span className="text-[11px] text-slate-400 truncate">
                      {selectedSong ? `${selectedSong.title}` : 'Sin pista activa'}
                    </span>
                    <motion.button
                      type="button"
                      whileTap={animationsOn ? { scale: 0.96 } : undefined}
                      onClick={() => triggerDestination(activeItem.id)}
                      className="bf-btn-press min-h-[40px] px-4 rounded-xl bg-gradient-to-r from-cyan-500 via-indigo-600 to-fuchsia-600 hover:brightness-110 text-white font-display font-bold text-xs tracking-wider flex items-center gap-1.5 shadow-[0_0_20px_rgba(34,211,238,0.3)] cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      <span>{activeItem.ctaLabel}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </motion.button>
                  </div>
                </LiquidGlassSurface>
              </div>

              {/* RIGHT COLUMN: 6 Liquid Glass Destination Cards (2x3 Grid) */}
              <nav
                aria-label="Navegación principal"
                className="md:col-span-7 grid grid-cols-1 min-[350px]:grid-cols-2 gap-2.5 sm:gap-3 content-stretch"
              >
                {secondaryItems.map((item, idx) => {
                  const Icon = item.icon;
                  const isSelected = activePreviewId === item.id;
                  const isNavigating = pressedNavId === item.id;
                  const accentCfg = ACCENT_STYLES[item.accent];

                  return (
                    <motion.button
                      key={item.id}
                      type="button"
                      initial={animationsOn ? { opacity: 0, y: 14 } : false}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.28,
                        delay: animationsOn ? 0.04 + idx * 0.045 : 0,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      whileTap={animationsOn ? { scale: 0.97 } : undefined}
                      whileHover={animationsOn ? { y: -2 } : undefined}
                      onMouseEnter={() => setActivePreviewId(item.id)}
                      onFocus={() => setActivePreviewId(item.id)}
                      onClick={() => triggerDestination(item.id)}
                      className={`bf-btn-press bf-liquid-glass group relative w-full min-h-[82px] sm:min-h-[96px] p-3 sm:p-4 rounded-2xl flex flex-col justify-between gap-2 text-left cursor-pointer overflow-hidden ${
                        isSelected || isNavigating ? accentCfg.selectedCard : accentCfg.hoverCard
                      }`}
                    >
                      {/* Top glass specular highlight */}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
                      />

                      {/* Subtle aurora glow overlay when selected or tapped */}
                      {(isSelected || isNavigating) && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-cyan-400/10 via-transparent to-fuchsia-500/12"
                        />
                      )}

                      <div className="relative flex items-start justify-between gap-2 w-full">
                        <div
                          className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 transition-colors duration-150 ${
                            isSelected || isNavigating
                              ? accentCfg.iconBoxSelected
                              : accentCfg.iconBox
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`text-[11px] font-mono-num font-bold tabular-nums whitespace-nowrap ${
                              isSelected || isNavigating ? accentCfg.tag : 'text-slate-300/80'
                            }`}
                          >
                            {item.tag}
                          </span>
                          <ArrowRight
                            className={`w-3.5 h-3.5 transition-transform duration-150 ${
                              isSelected || isNavigating
                                ? 'translate-x-0.5 text-white'
                                : 'text-slate-400 group-hover:translate-x-0.5 group-hover:text-slate-200'
                            }`}
                          />
                        </div>
                      </div>

                      <div className="relative min-w-0 w-full">
                        <div className="font-display font-bold text-sm sm:text-base text-white tracking-wide truncate">
                          {item.label}
                        </div>
                        <p className="text-[11px] text-slate-300/85 line-clamp-2 mt-0.5 leading-snug">
                          {item.subtitle}
                        </p>
                      </div>
                    </motion.button>
                  );
                })}
              </nav>
            </div>
          </div>
        </div>

        {/* BOTTOM STUDIO CREDIT & CONTROLS HINT */}
        <footer className="relative z-10 pt-2 text-center text-[11px] sm:text-xs font-medium text-cyan-100/75 tracking-wide drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] shrink-0">
          XanderAI Games · Toca directamente los carriles · Teclado D · F · J · K · Esc Pausa
        </footer>
      </div>
    </div>
  );
};
