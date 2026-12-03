import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Volume2 } from 'lucide-react';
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

  const [mutedFallback, setMutedFallback] = useState(false);
  const [needsManualTap, setNeedsManualTap] = useState(false);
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
    if (startedPreloadRef.current) return;
    startedPreloadRef.current = true;
    onPlaybackStarted?.();
  }, [onPlaybackStarted]);

  const attemptStartPlayback = useCallback(async () => {
    const video = videoRef.current;
    if (!video || completedRef.current) return;

    try {
      video.muted = false;
      await video.play();
      setMutedFallback(false);
      setNeedsManualTap(false);
      notifyPlaybackStarted();
    } catch {
      try {
        video.muted = true;
        await video.play();
        setMutedFallback(true);
        setNeedsManualTap(false);
        notifyPlaybackStarted();
      } catch {
        setNeedsManualTap(true);
      }
    }
  }, [notifyPlaybackStarted]);

  // Start full intro video once on mount
  useEffect(() => {
    void attemptStartPlayback();
    return () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, [attemptStartPlayback]);

  // Allow any tap/key while muted fallback is active to unmute smoothly
  useEffect(() => {
    if (!mutedFallback || needsManualTap || exiting) return;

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
  }, [mutedFallback, needsManualTap, exiting]);

  // Capacitor / browser minimize & resume lifecycle
  useEffect(() => {
    const video = videoRef.current;
    if (!video || completedRef.current) return;

    if (!appActive) {
      if (!video.paused) {
        pausedByBgRef.current = true;
        video.pause();
      }
    } else if (pausedByBgRef.current && !exiting) {
      pausedByBgRef.current = false;
      void video.play().catch(() => {
        setNeedsManualTap(true);
      });
    }
  }, [appActive, exiting]);

  const handleManualStart = () => {
    const video = videoRef.current;
    if (!video || completedRef.current) return;
    video.muted = false;
    setMutedFallback(false);
    setNeedsManualTap(false);
    void video
      .play()
      .then(() => {
        notifyPlaybackStarted();
      })
      .catch(() => {
        video.muted = true;
        setMutedFallback(true);
        void video.play().then(notifyPlaybackStarted, () => {
          triggerExit();
        });
      });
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
        onPlaying={notifyPlaybackStarted}
        onEnded={triggerExit}
        onError={() => {
          // Graceful recovery if codec/media fails so app never stalls on black screen
          notifyPlaybackStarted();
          triggerExit();
        }}
        className="w-full h-full object-contain bg-black pointer-events-none"
      />

      {mutedFallback && !needsManualTap && !exiting && (
        <button
          type="button"
          onClick={() => {
            const video = videoRef.current;
            if (!video) return;
            video.muted = false;
            setMutedFallback(false);
          }}
          className="fixed bottom-5 right-5 z-20 flex items-center gap-2 px-3.5 py-2 rounded-xl bg-black/75 border border-cyan-400/40 text-cyan-200 text-xs font-medium backdrop-blur-sm hover:border-cyan-300 transition-colors cursor-pointer"
          aria-label="Activar sonido de presentación"
        >
          <Volume2 className="w-3.5 h-3.5 text-cyan-300" />
          <span>Toca para activar audio</span>
        </button>
      )}

      {needsManualTap && !exiting && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/90 p-6">
          <button
            type="button"
            onClick={handleManualStart}
            className="flex items-center gap-3 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-cyan-500/90 to-fuchsia-600/90 border border-cyan-300/60 text-white font-display font-bold text-sm sm:text-base tracking-wider shadow-[0_0_28px_rgba(34,211,238,0.35)] cursor-pointer hover:brightness-110 transition-all"
          >
            <Play className="w-5 h-5 fill-current" />
            <span>TOCAR PARA INICIAR PRESENTACIÓN</span>
          </button>
        </div>
      )}
    </div>
  );
};
