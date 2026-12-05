import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Play, Volume2 } from 'lucide-react';
import { OFFICIAL_INTRO_VIDEO_URL } from '../services/appInitializer';

interface IntroVideoScreenProps {
  appActive: boolean;
  onPlaybackStarted?: () => void;
  onExitStart?: () => void;
  onComplete: () => void;
}

export const IntroVideoScreen: React.FC<IntroVideoScreenProps> = ({
  appActive,
  onPlaybackStarted,
  onExitStart,
  onComplete,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const startedPreloadRef = useRef(false);
  const completedRef = useRef(false);
  const pausedByBgRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);
  const appActiveRef = useRef(appActive);
  appActiveRef.current = appActive;

  const [hasFirstFrame, setHasFirstFrame] = useState(false);
  const [hasStartedPlayback, setHasStartedPlayback] = useState(false);
  const [mutedFallback, setMutedFallback] = useState(false);
  const [needsManualTap, setNeedsManualTap] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [exiting, setExiting] = useState(false);

  const triggerExit = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    setExiting(true);
    onExitStart?.();
    exitTimerRef.current = window.setTimeout(() => {
      onComplete();
    }, 520);
  }, [onComplete, onExitStart]);

  const notifyPlaybackStarted = useCallback(() => {
    setHasStartedPlayback(true);
    if (startedPreloadRef.current) return;
    startedPreloadRef.current = true;
    onPlaybackStarted?.();
  }, [onPlaybackStarted]);

  const attemptStartPlayback = useCallback(async () => {
    const video = videoRef.current;
    if (!video || completedRef.current || !appActiveRef.current || video.error) return;
    if (!video.paused && !video.ended) {
      notifyPlaybackStarted();
      return;
    }

    try {
      video.muted = false;
      await video.play();
      setMutedFallback(false);
      setNeedsManualTap(false);
      setMediaError(null);
      notifyPlaybackStarted();
    } catch (err) {
      if (completedRef.current || !appActiveRef.current) return;
      const errName = err instanceof DOMException ? err.name : '';

      // If video element reported a genuine codec/source error, do not treat as autoplay block
      if (video.error || errName === 'NotSupportedError') {
        setNeedsManualTap(false);
        setMediaError(
          'No se pudo reproducir el video de presentación en este dispositivo.',
        );
        return;
      }

      // Autoplay with audio was blocked: try muted playback + discrete unmute prompt
      if (errName === 'NotAllowedError') {
        try {
          video.muted = true;
          await video.play();
          setMutedFallback(true);
          setNeedsManualTap(false);
          setMediaError(null);
          notifyPlaybackStarted();
          return;
        } catch (mutedErr) {
          const mutedErrName = mutedErr instanceof DOMException ? mutedErr.name : '';
          if (video.error || mutedErrName === 'NotSupportedError') {
            setNeedsManualTap(false);
            setMediaError(
              'No se pudo reproducir el video de presentación en este dispositivo.',
            );
            return;
          }
          setNeedsManualTap(true);
          return;
        }
      }

      // AbortError or early readiness race: allow loadeddata/canplay to retry or show tap control
      if (video.readyState >= 2) {
        setNeedsManualTap(true);
      }
    }
  }, [notifyPlaybackStarted]);

  // Attempt playback once on mount when active
  useEffect(() => {
    if (appActive) {
      void attemptStartPlayback();
    }
    return () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, [appActive, attemptStartPlayback]);

  // Allow any tap/key while muted fallback is active to unmute smoothly
  useEffect(() => {
    if (!mutedFallback || needsManualTap || mediaError || exiting) return;

    const handleUnmute = () => {
      const video = videoRef.current;
      if (!video) return;
      video.muted = false;
      setMutedFallback(false);
    };

    window.addEventListener('pointerdown', handleUnmute, { passive: true, once: true });
    window.addEventListener('touchstart', handleUnmute, { passive: true, once: true });
    window.addEventListener('keydown', handleUnmute, { passive: true, once: true });

    return () => {
      window.removeEventListener('pointerdown', handleUnmute);
      window.removeEventListener('touchstart', handleUnmute);
      window.removeEventListener('keydown', handleUnmute);
    };
  }, [mutedFallback, needsManualTap, mediaError, exiting]);

  // Capacitor / browser minimize & resume lifecycle
  useEffect(() => {
    const video = videoRef.current;
    if (!video || completedRef.current || mediaError) return;

    if (!appActive) {
      if (!video.paused) {
        pausedByBgRef.current = true;
        video.pause();
      }
    } else if (pausedByBgRef.current && !exiting) {
      pausedByBgRef.current = false;
      void video.play().catch((err) => {
        const errName = err instanceof DOMException ? err.name : '';
        if (video.error || errName === 'NotSupportedError') {
          setMediaError('No se pudo reanudar el video de presentación.');
        } else {
          setNeedsManualTap(true);
        }
      });
    }
  }, [appActive, exiting, mediaError]);

  const handleManualStart = () => {
    const video = videoRef.current;
    if (!video || completedRef.current) return;
    video.muted = false;
    setMutedFallback(false);
    setNeedsManualTap(false);
    void video
      .play()
      .then(() => {
        setMediaError(null);
        notifyPlaybackStarted();
      })
      .catch((err) => {
        const errName = err instanceof DOMException ? err.name : '';
        if (video.error || errName === 'NotSupportedError') {
          setMediaError(
            'No se pudo reproducir el video de presentación en este dispositivo.',
          );
          return;
        }
        video.muted = true;
        setMutedFallback(true);
        void video.play().then(
          () => {
            setMediaError(null);
            notifyPlaybackStarted();
          },
          () => {
            if (video.error) {
              setMediaError(
                'No se pudo reproducir el video de presentación en este dispositivo.',
              );
            } else {
              setNeedsManualTap(true);
            }
          },
        );
      });
  };

  const handleContinueAfterError = () => {
    notifyPlaybackStarted();
    triggerExit();
  };

  return (
    <div
      className={`fixed inset-0 z-50 bg-black flex items-center justify-center overflow-hidden select-none transition-opacity duration-500 ease-out ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <video
        ref={videoRef}
        src={OFFICIAL_INTRO_VIDEO_URL}
        playsInline
        preload="auto"
        disablePictureInPicture
        controlsList="nodownload nofullscreen noremoteplayback"
        onLoadedData={() => {
          setHasFirstFrame(true);
          if (appActiveRef.current && !hasStartedPlayback && !needsManualTap && !mediaError) {
            void attemptStartPlayback();
          }
        }}
        onCanPlay={() => {
          setHasFirstFrame(true);
          if (appActiveRef.current && !hasStartedPlayback && !needsManualTap && !mediaError) {
            void attemptStartPlayback();
          }
        }}
        onPlaying={() => {
          setHasFirstFrame(true);
          setNeedsManualTap(false);
          setMediaError(null);
          notifyPlaybackStarted();
        }}
        onEnded={triggerExit}
        onError={() => {
          if (completedRef.current) return;
          setNeedsManualTap(false);
          setMediaError(
            'No se pudo reproducir el video de presentación en este dispositivo.',
          );
        }}
        className="w-full h-full object-contain bg-black pointer-events-none"
      />

      {/* Subtle loading state while first video frame decodes (prevents indefinite black screen) */}
      {!hasFirstFrame && !hasStartedPlayback && !needsManualTap && !mediaError && !exiting && (
        <div className="pointer-events-none fixed inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[#03050d]">
          <div className="w-9 h-9 rounded-full border-2 border-cyan-400/25 border-t-cyan-400 animate-spin" />
          <span className="text-[11px] font-medium tracking-[0.22em] uppercase text-cyan-200/80">
            XanderAI Games
          </span>
        </div>
      )}

      {/* Discrete unmute prompt if autoplay succeeded only while muted */}
      {mutedFallback && !needsManualTap && !mediaError && !exiting && (
        <button
          type="button"
          onClick={() => {
            const video = videoRef.current;
            if (!video) return;
            video.muted = false;
            setMutedFallback(false);
          }}
          className="fixed z-20 flex items-center gap-2 px-3.5 py-2 rounded-xl bg-black/75 border border-cyan-400/40 text-cyan-200 text-xs font-medium backdrop-blur-sm hover:border-cyan-300 transition-colors cursor-pointer"
          style={{
            bottom: 'calc(1.25rem + var(--sab))',
            right: 'calc(1.25rem + var(--sar))',
          }}
          aria-label="Activar sonido de presentación"
        >
          <Volume2 className="w-3.5 h-3.5 text-cyan-300" />
          <span>Toca para activar audio</span>
        </button>
      )}

      {/* Discrete control when Android WebView blocks autoplay */}
      {needsManualTap && !mediaError && !exiting && (
        <div className="safe-area-all fixed inset-0 z-20 flex flex-col items-center justify-end pb-10 sm:pb-14 px-6 bg-black/35 pointer-events-auto">
          <button
            type="button"
            onClick={handleManualStart}
            className="flex items-center gap-2.5 px-5 py-3 rounded-2xl bg-[#060b1d]/90 border border-cyan-400/55 text-cyan-100 font-display font-semibold text-xs sm:text-sm tracking-wider shadow-[0_0_24px_rgba(34,211,238,0.28)] backdrop-blur-md cursor-pointer hover:border-cyan-300 hover:bg-[#0a1230] active:scale-[0.98] transition-all"
          >
            <Play className="w-4 h-4 fill-cyan-300 text-cyan-300" />
            <span>Tocar para reproducir presentación</span>
          </button>
        </div>
      )}

      {/* Real playback failure fallback (never confused with autoplay rejection) */}
      {mediaError && !exiting && (
        <div className="safe-area-all fixed inset-0 z-20 flex items-center justify-center bg-[#040714]/95 p-6 pointer-events-auto">
          <div className="w-full max-w-sm rounded-2xl bg-[#080f26] border border-cyan-400/35 p-5 text-center space-y-4 shadow-2xl">
            <div className="w-11 h-11 mx-auto rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center">
              <AlertCircle className="w-5 h-5 text-amber-300" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display font-bold text-base text-white">
                Presentación no disponible
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed">{mediaError}</p>
            </div>
            <button
              type="button"
              onClick={handleContinueAfterError}
              className="w-full min-h-[46px] px-5 rounded-xl bg-gradient-to-r from-cyan-500 to-fuchsia-600 text-white font-display font-bold text-sm tracking-wide hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer"
            >
              Continuar al juego
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
