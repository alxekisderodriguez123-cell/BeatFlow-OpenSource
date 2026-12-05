import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { menuAmbientAudio } from '../services/menuAmbientAudio';
import type { MenuAmbientConfig, SongMetadata } from '../types/game';

interface MainMenuProps {
  bestScore: number;
  selectedSong: SongMetadata | null;
  songCount: number;
  menuAmbientConfig?: MenuAmbientConfig;
  reducedMotion?: boolean;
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
  accent: string;
  icon: React.ComponentType<{ className?: string }>;
  ctaLabel: string;
}

const SPARKS = [
  { left: '12%', bottom: '16%', delay: '0s', dur: '5.5s', color: 'bg-cyan-300' },
  { left: '24%', bottom: '28%', delay: '1.2s', dur: '6.2s', color: 'bg-fuchsia-400' },
  { left: '78%', bottom: '22%', delay: '0.7s', dur: '5.8s', color: 'bg-cyan-400' },
  { left: '86%', bottom: '36%', delay: '2.1s', dur: '6.4s', color: 'bg-pink-400' },
  { left: '42%', bottom: '12%', delay: '1.7s', dur: '5.1s', color: 'bg-indigo-300' },
  { left: '64%', bottom: '18%', delay: '0.4s', dur: '6.6s', color: 'bg-amber-300' },
];

export const MainMenu: React.FC<MainMenuProps> = ({
  bestScore,
  selectedSong,
  songCount,
  menuAmbientConfig,
  reducedMotion = false,
  onPlayClick,
  onOpenTutorial,
  onToggleMenuMusic,
  onParallaxChange,
  onNavigate,
}) => {
  const animationsOn = (menuAmbientConfig?.menuAnimationsEnabled ?? true) && !reducedMotion;
  const ambientMusicOn = menuAmbientConfig?.musicEnabled ?? true;

  const [activePreviewId, setActivePreviewId] = useState<MenuItemId>('play');
  const [bars, setBars] = useState<number[]>([0.22, 0.35, 0.45, 0.38, 0.3, 0.24]);
  const [energy, setEnergy] = useState(0.24);
  const [hudOffset, setHudOffset] = useState({ x: 0, y: 0 });
  const rafRef = useRef(0);
  const lastSampleRef = useRef(0);

  useEffect(() => {
    if (!animationsOn) {
      setBars([0.2, 0.28, 0.35, 0.3, 0.25, 0.18]);
      setEnergy(0.2);
      return;
    }

    const step = (now: number) => {
      if (now - lastSampleRef.current >= 55) {
        lastSampleRef.current = now;
        const bands = menuAmbientAudio.getAmbientBands(now * 0.001);
        setBars([
          bands.subBass,
          bands.bass,
          bands.lowMid,
          bands.mid,
          bands.highMid,
          bands.treble,
        ]);
        setEnergy(bands.energy);
      }
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [animationsOn]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!animationsOn) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    onParallaxChange?.(nx, ny);
    setHudOffset({ x: nx * -3.0, y: ny * -2.2 });
  };

  const handlePointerLeave = () => {
    onParallaxChange?.(0, 0);
    setHudOffset({ x: 0, y: 0 });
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
        accent: 'sky',
        icon: Music,
        ctaLabel: 'ABRIR MI MÚSICA',
      },
      {
        id: 'creator',
        label: 'Beatflow Creator',
        tag: 'v3',
        subtitle: 'Editor manual con casillas TAP, HOLD, SLIDE y triggers FX',
        accent: 'fuchsia',
        icon: Wrench,
        ctaLabel: 'ABRIR CREATOR',
      },
      {
        id: 'community',
        label: 'Comunidad',
        tag: 'Hub',
        subtitle: 'Explora mapas personalizados y música con licencia',
        accent: 'pink',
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
        accent: 'indigo',
        icon: Settings,
        ctaLabel: 'ABRIR CONFIGURACIÓN',
      },
      {
        id: 'tutorial',
        label: 'Tutorial',
        tag: 'Práctica',
        subtitle: 'Domina Tap, Hold y Slide continuo sin límite de fallos',
        accent: 'emerald',
        icon: BookOpen,
        ctaLabel: 'ABRIR TUTORIAL',
      },
    ],
    [bestScore, selectedSong, songCount],
  );

  const activeItem = menuItems.find((m) => m.id === activePreviewId) ?? menuItems[0];

  const triggerDestination = (id: MenuItemId) => {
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

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="safe-area-all relative z-10 flex flex-col w-full h-full overflow-hidden"
    >
      <div className="flex flex-col w-full h-full px-4 py-3 sm:px-8 sm:py-4 lg:px-12 lg:py-5 overflow-hidden">
      {/* Lightweight ambient HUD sparks */}
      {animationsOn && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {SPARKS.map((sp, i) => (
            <span
              key={i}
              className={`absolute w-1.5 h-1.5 rounded-full ${sp.color} opacity-55`}
              style={{
                left: sp.left,
                bottom: sp.bottom,
                animation: `bf-spark-rise ${sp.dur} ease-out ${sp.delay} infinite`,
              }}
            />
          ))}
        </div>
      )}

      {/* Top Header Strip */}
      <header className="relative z-10 flex items-center justify-between w-full max-w-5xl mx-auto pb-2 sm:pb-3 shrink-0">
        <button
          type="button"
          onClick={() => onNavigate('records')}
          className="bf-btn-press relative flex items-center gap-2 min-h-[42px] px-3.5 py-1.5 rounded-xl bg-[#050818]/92 border border-cyan-400/45 hover:border-cyan-300 shadow-[0_0_18px_rgba(34,211,238,0.18)] cursor-pointer overflow-hidden"
          aria-label="Récord personal"
        >
          <span className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-amber-300 to-cyan-400" />
          <Crown className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="text-[11px] text-cyan-200/90 font-semibold tracking-wider">RÉCORD</span>
          <span className="font-mono-num text-sm font-bold text-white tabular-nums">
            {bestScore.toLocaleString('es-ES')}
          </span>
        </button>

        <div className="flex items-center gap-2">
          {onToggleMenuMusic && (
            <button
              type="button"
              onClick={onToggleMenuMusic}
              className="bf-btn-press flex items-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-[#050818]/92 border border-cyan-400/35 hover:border-cyan-300/80 text-slate-200 hover:text-cyan-300 cursor-pointer"
              aria-label={ambientMusicOn ? 'Silenciar música oficial del menú' : 'Activar música oficial del menú'}
            >
              {ambientMusicOn ? (
                <Volume2 className="w-4 h-4 text-cyan-300" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-400" />
              )}
              <span className="hidden sm:inline text-[11px] font-semibold tracking-wide">
                {ambientMusicOn ? 'Tema Oficial' : 'Silencio'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="bf-btn-press flex items-center justify-center min-h-[42px] min-w-[42px] rounded-xl bg-[#050818]/92 border border-indigo-400/40 hover:border-cyan-400/80 text-slate-200 hover:text-cyan-300 cursor-pointer"
            aria-label="Configuración"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Horizontal Split Container (scroll strictly isolated inside left list column) */}
      <div
        className="relative z-10 flex-1 min-h-0 w-full max-w-5xl mx-auto md:my-auto md:max-h-[530px] lg:max-h-[560px] grid grid-cols-1 md:grid-cols-[minmax(250px,320px)_1fr] gap-3 sm:gap-5 overflow-hidden transition-transform duration-150 ease-out"
        style={{
          transform: animationsOn
            ? `translate3d(${hudOffset.x.toFixed(1)}px, ${hudOffset.y.toFixed(1)}px, 0)`
            : undefined,
        }}
      >
        {/* LEFT COLUMN: Compact Brand Lockup + Vertically Scrollable Menu List */}
        <div className="min-h-0 flex flex-col gap-2.5 overflow-hidden">
          <div className="shrink-0 flex flex-col items-center md:items-start gap-1.5 px-1">
            <BeatflowLogo
              energy={energy}
              animate={menuAmbientConfig?.menuAnimationsEnabled ?? true}
              reducedMotion={reducedMotion}
            />
            <div className="flex items-end gap-1 h-3.5 px-1" aria-hidden="true">
              {bars.map((val, idx) => {
                const hPct = Math.round(25 + Math.min(1, Math.max(0, val)) * 75);
                const barCol =
                  idx < 2 ? 'bg-cyan-400' : idx < 4 ? 'bg-indigo-400' : 'bg-fuchsia-400';
                return (
                  <span
                    key={idx}
                    className={`w-1.5 rounded-full ${barCol} transition-[height] duration-75`}
                    style={{ height: `${hPct}%`, opacity: ambientMusicOn ? 0.88 : 0.3 }}
                  />
                );
              })}
            </div>
          </div>

          {/* Strictly Isolated Scrollable Menu List */}
          <nav
            aria-label="Navegación principal"
            className="flex-1 min-h-0 overflow-y-auto beatflow-scroll pr-1.5 space-y-2 pb-1"
          >
            {menuItems.map((item) => {
              const Icon = item.icon;
              const isSelected = activePreviewId === item.id;
              const isPrimaryPlay = item.id === 'play';

              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActivePreviewId(item.id)}
                  onFocus={() => setActivePreviewId(item.id)}
                  onClick={() => {
                    setActivePreviewId(item.id);
                    triggerDestination(item.id);
                  }}
                  className={`bf-btn-press group relative w-full min-h-[48px] px-3 py-2 rounded-xl border flex items-center gap-3 text-left cursor-pointer overflow-hidden ${
                    isPrimaryPlay
                      ? isSelected
                        ? 'bg-gradient-to-r from-cyan-500/95 via-indigo-600/95 to-fuchsia-600/95 border-cyan-200/75 text-white shadow-[0_0_26px_rgba(34,211,238,0.42)]'
                        : 'bg-gradient-to-r from-cyan-600/85 via-indigo-700/85 to-fuchsia-700/85 border-cyan-300/45 text-white'
                      : isSelected
                        ? 'bg-[#091230]/95 border-cyan-400/75 text-white shadow-[0_0_18px_rgba(34,211,238,0.22)]'
                        : 'bg-[#050818]/90 border-white/12 hover:border-cyan-400/45 text-slate-100'
                  }`}
                >
                  {isSelected && !isPrimaryPlay && (
                    <span className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-cyan-400 to-fuchsia-400" />
                  )}

                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                      isPrimaryPlay
                        ? 'bg-white/15 border-white/30 text-white'
                        : isSelected
                          ? 'bg-cyan-500/20 border-cyan-300/50 text-cyan-200'
                          : 'bg-slate-900/90 border-white/10 text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-sm sm:text-base tracking-wide truncate">
                        {item.label}
                      </span>
                      <span
                        className={`text-[10px] font-mono-num font-bold shrink-0 ${
                          isPrimaryPlay
                            ? 'text-cyan-100'
                            : isSelected
                              ? 'text-cyan-300'
                              : 'text-slate-400'
                        }`}
                      >
                        {item.tag}
                      </span>
                    </div>
                    <div
                      className={`text-[11px] truncate ${
                        isPrimaryPlay ? 'text-cyan-50/85' : 'text-slate-400'
                      }`}
                    >
                      {item.subtitle}
                    </div>
                  </div>

                  <ArrowRight
                    className={`w-4 h-4 shrink-0 transition-transform ${
                      isSelected ? 'translate-x-0.5 text-white' : 'text-slate-500 group-hover:text-slate-300'
                    }`}
                  />
                </button>
              );
            })}
          </nav>
        </div>

        {/* RIGHT COLUMN: Dynamic Live Preview Panel */}
        <aside
          aria-live="polite"
          className="hidden md:flex min-h-0 flex-col justify-between rounded-2xl bg-[#05091b]/88 border border-cyan-400/35 p-4 sm:p-5 shadow-[0_0_36px_rgba(14,165,233,0.18)] overflow-y-auto beatflow-scroll"
        >
          <div key={activeItem.id} className="bf-panel-enter space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold tracking-[0.16em] text-cyan-300 uppercase">
                <Sparkles className="w-4 h-4" />
                <span>Vista Previa · {activeItem.label}</span>
              </div>
              <span className="font-mono-num text-xs font-bold text-fuchsia-300">
                {activeItem.tag}
              </span>
            </div>

            {/* Contextual Hero Preview Content */}
            {activeItem.id === 'play' && (
              <div className="space-y-4">
                {selectedSong ? (
                  <div className="flex items-center gap-4 p-4 rounded-2xl bg-[#081029]/90 border border-cyan-400/35">
                    {selectedSong.coverArtDataUrl ? (
                      <img
                        src={selectedSong.coverArtDataUrl}
                        alt={selectedSong.title}
                        referrerPolicy="no-referrer"
                        className="w-20 h-20 rounded-xl object-cover shrink-0 border border-cyan-300/40"
                      />
                    ) : (
                      <div className="w-20 h-20 rounded-xl bg-gradient-to-br from-cyan-500/30 to-fuchsia-500/30 border border-cyan-300/30 flex items-center justify-center shrink-0">
                        <Disc3 className="w-9 h-9 text-cyan-300" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-[11px] font-bold tracking-wider text-cyan-300">
                        PISTA SELECCIONADA
                      </div>
                      <h2 className="font-display font-bold text-xl text-white truncate">
                        {selectedSong.title}
                      </h2>
                      <p className="text-sm text-slate-300 truncate">{selectedSong.artist}</p>
                      <div className="flex items-center gap-3 pt-1 text-xs font-mono-num text-fuchsia-300">
                        {selectedSong.profile?.bpm ? (
                          <span>{Math.round(selectedSong.profile.bpm)} BPM</span>
                        ) : null}
                        <span>{selectedSong.profile?.timeSignature ?? '4/4'}</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-5 rounded-2xl bg-[#081029]/90 border border-dashed border-cyan-400/40 text-center space-y-2">
                    <Music className="w-8 h-8 text-cyan-300 mx-auto" />
                    <div className="font-display font-bold text-base text-white">
                      Aún no hay canción seleccionada
                    </div>
                    <p className="text-xs text-slate-300">
                      Importa tus pistas MP3 en Mi Música para generar niveles automáticos sincronizados al ritmo.
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="rounded-xl bg-[#070d24] border border-cyan-400/25 p-3">
                    <div className="text-[10px] font-bold text-cyan-300 tracking-wider">TAP</div>
                    <div className="text-xs text-slate-200 mt-1">Golpe rítmico preciso</div>
                  </div>
                  <div className="rounded-xl bg-[#070d24] border border-fuchsia-400/25 p-3">
                    <div className="text-[10px] font-bold text-fuchsia-300 tracking-wider">HOLD</div>
                    <div className="text-xs text-slate-200 mt-1">Cinta luminosa continua</div>
                  </div>
                  <div className="rounded-xl bg-[#070d24] border border-emerald-400/25 p-3">
                    <div className="text-[10px] font-bold text-emerald-300 tracking-wider">SLIDE</div>
                    <div className="text-xs text-slate-200 mt-1">Trayectoria multi-giro</div>
                  </div>
                </div>
              </div>
            )}

            {activeItem.id === 'music' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-[#081029]/90 border border-sky-400/35 space-y-2">
                  <div className="font-display font-bold text-xl text-white">
                    Biblioteca Musical Local
                  </div>
                  <p className="text-sm text-slate-300">
                    Gestiona tus archivos MP3 importados, analiza BPM, transientes, drops y paletas cromáticas directamente en el dispositivo.
                  </p>
                  <div className="pt-2 flex items-center gap-4 text-xs font-mono-num text-cyan-300">
                    <span>{songCount} canciones almacenadas</span>
                    <span>Audio offline IndexedDB</span>
                  </div>
                </div>
              </div>
            )}

            {activeItem.id === 'creator' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-[#081029]/90 border border-fuchsia-400/35 space-y-2.5">
                  <div className="flex items-center gap-2 font-display font-bold text-xl text-white">
                    <Layers className="w-5 h-5 text-fuchsia-300" />
                    <span>BeatFlow Creator</span>
                  </div>
                  <p className="text-sm text-slate-300">
                    Crea niveles manuales cuadro a cuadro sobre la línea de tiempo musical con casillas TAP, HOLD, SLIDE con múltiples giros, triggers de cámara 2.5D, pulsos de pantalla y exportación completa en .zip.
                  </p>
                </div>
              </div>
            )}

            {activeItem.id === 'community' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-[#081029]/90 border border-pink-400/35 space-y-2">
                  <div className="font-display font-bold text-xl text-white">
                    Comunidad BeatFlow
                  </div>
                  <p className="text-sm text-slate-300">
                    Descubre niveles creados por la comunidad, prueba pistas con licencia verificada, guarda favoritos o ábrelos en Creator para estudiarlos y hacer remix.
                  </p>
                </div>
              </div>
            )}

            {activeItem.id === 'records' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-[#081029]/90 border border-amber-400/35 space-y-2">
                  <div className="text-xs font-bold tracking-wider text-amber-300">
                    MEJOR PUNTUACIÓN GLOBAL
                  </div>
                  <div className="font-mono-num font-bold text-4xl text-white tabular-nums">
                    {bestScore.toLocaleString('es-ES')}
                  </div>
                  <p className="text-xs text-slate-300">
                    Consulta estadísticas por canción, precisión, combos máximos, Perfect Chain y variantes de carriles.
                  </p>
                </div>
              </div>
            )}

            {activeItem.id === 'settings' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-[#081029]/90 border border-indigo-400/35 space-y-2">
                  <div className="flex items-center gap-2 font-display font-bold text-xl text-white">
                    <Sliders className="w-5 h-5 text-indigo-300" />
                    <span>Calibración y Motor 2.5D</span>
                  </div>
                  <p className="text-sm text-slate-300">
                    Personaliza carriles (4K a 8K), cámara cinematográfica, intensidad de efectos de bordes, sensibilidad táctil, latencia de audio y calidad gráfica adaptativa.
                  </p>
                </div>
              </div>
            )}

            {activeItem.id === 'tutorial' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-[#081029]/90 border border-emerald-400/35 space-y-2">
                  <div className="font-display font-bold text-xl text-white">
                    Práctica Interactiva
                  </div>
                  <p className="text-sm text-slate-300">
                    Aprende a golpear casillas TAP, sostener notas HOLD y seguir trayectorias SLIDE continuas en una partida sin derrota.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Primary Preview Action CTA */}
          <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-3">
            <div className="text-xs text-slate-400 truncate">
              {selectedSong ? `Pista activa: ${selectedSong.title}` : 'Sin pista activa'}
            </div>
            <button
              type="button"
              onClick={() => triggerDestination(activeItem.id)}
              className="bf-btn-press min-h-[46px] px-5 rounded-xl bg-gradient-to-r from-cyan-500 via-indigo-600 to-fuchsia-600 hover:brightness-110 text-white font-display font-bold text-sm tracking-wider flex items-center gap-2 shadow-[0_0_24px_rgba(34,211,238,0.35)] cursor-pointer shrink-0"
            >
              <span>{activeItem.ctaLabel}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </aside>
      </div>

      {/* Bottom Control Hint & Studio Credit */}
      <div className="relative z-10 pt-2 text-center text-[11px] sm:text-xs font-medium text-cyan-100/80 tracking-wider drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)] shrink-0">
        XanderAI Games · Toca directamente los carriles · Teclado D · F · J · K · Esc Pausa
      </div>
      </div>
    </div>
  );
};
