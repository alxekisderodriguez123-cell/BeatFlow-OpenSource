import type { SongMetadata } from '../types/game';
import { getAllSongs } from './musicStorage';
import { getOverallBestScore, loadSelectedSongId, loadSettings } from './recordsStorage';
import { menuAmbientAudio } from './menuAmbientAudio';
import { communityPlatform } from './communityPlatform';
import { cleanupStaleAndroidCacheExports } from '../creator/LevelPackageZip';

export const OFFICIAL_LOGO_URL = '/assets/branding/logo/beatflow-hop-logo.jpg';
export const OFFICIAL_LOADING_BG_URL = '/assets/branding/images/loading-bg.jpg';
export const OFFICIAL_INTRO_VIDEO_URL = '/assets/branding/video/xanderai-intro.mp4';

export interface AppInitSnapshot {
  progress: number;
  statusText: string;
  ready: boolean;
  songs: SongMetadata[];
  bestScore: number;
  selectedSongId: string | null;
}

type SnapshotListener = (snapshot: AppInitSnapshot) => void;

function preloadImage(src: string): Promise<void> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve();
      return;
    }
    const img = new Image();
    img.decoding = 'async';
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    img.onload = () => {
      if (typeof img.decode === 'function') {
        void img.decode().then(finish, finish);
      } else {
        finish();
      }
    };
    img.onerror = finish;
    img.src = src;
  });
}

class AppInitializerService {
  private snapshot: AppInitSnapshot = {
    progress: 0,
    statusText: 'Iniciando sistema...',
    ready: false,
    songs: [],
    bestScore: 0,
    selectedSongId: null,
  };

  private listeners = new Set<SnapshotListener>();
  private runningPromise: Promise<AppInitSnapshot> | null = null;
  private weights = {
    logo: 0,
    loadingBg: 0,
    menuAudio: 0,
    library: 0,
    fontsAndStage: 0,
  };

  public getSnapshot(): AppInitSnapshot {
    return this.snapshot;
  }

  public subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(statusText?: string, ready?: boolean): void {
    const weighted =
      this.weights.logo * 15 +
      this.weights.loadingBg * 20 +
      this.weights.menuAudio * 45 +
      this.weights.library * 12 +
      this.weights.fontsAndStage * 8;

    const progress = ready ? 100 : Math.min(99, Math.max(this.snapshot.progress, Math.round(weighted)));
    this.snapshot = {
      ...this.snapshot,
      progress,
      statusText: statusText ?? this.snapshot.statusText,
      ready: ready ?? this.snapshot.ready,
    };

    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  /**
   * Executes real asynchronous initialization tasks once (idempotent).
   * Designed to begin quietly during intro video playback and report real progress in the loading screen.
   */
  public startPreload(): Promise<AppInitSnapshot> {
    if (this.snapshot.ready) {
      return Promise.resolve(this.snapshot);
    }
    if (this.runningPromise) {
      return this.runningPromise;
    }

    this.runningPromise = (async () => {
      this.emit('Cargando recursos visuales oficiales...');

      const logoTask = preloadImage(OFFICIAL_LOGO_URL).then(() => {
        this.weights.logo = 1;
        this.emit('Preparando identidad visual...');
      });

      const bgTask = preloadImage(OFFICIAL_LOADING_BG_URL).then(() => {
        this.weights.loadingBg = 1;
        this.emit('Cargando escenario panorámico...');
      });

      const libraryTask = (async () => {
        try {
          loadSettings();
          const best = getOverallBestScore();
          const savedSelectedId = loadSelectedSongId();
          const [songs] = await Promise.all([
            getAllSongs(),
            communityPlatform.hydrate(),
            cleanupStaleAndroidCacheExports({ maxAgeMs: 30_000, keepLatest: 0 }),
          ]);
          this.snapshot = {
            ...this.snapshot,
            songs,
            bestScore: best,
            selectedSongId: savedSelectedId,
          };
        } catch {
          // Safe fallback with empty library; App handles storage errors gracefully
        } finally {
          this.weights.library = 1;
          this.emit('Sincronizando biblioteca local...');
        }
      })();

      const audioTask = menuAmbientAudio
        .preloadOfficialTrack((fraction) => {
          this.weights.menuAudio = Math.max(this.weights.menuAudio, Math.min(1, fraction));
          if (fraction < 0.85) {
            this.emit('Cargando banda sonora oficial...');
          } else {
            this.emit('Decodificando tema del menú...');
          }
        })
        .catch(() => {
          this.weights.menuAudio = 1;
          this.emit('Preparando audio del menú...');
        });

      const fontsTask = (async () => {
        try {
          if (typeof document !== 'undefined' && document.fonts?.ready) {
            await Promise.race([
              document.fonts.ready,
              new Promise<void>((r) => window.setTimeout(r, 1200)),
            ]);
          }
        } catch {
          // Ignore font load timeouts offline
        } finally {
          this.weights.fontsAndStage = 1;
        }
      })();

      await Promise.all([logoTask, bgTask, libraryTask, audioTask, fontsTask]);

      this.weights.logo = 1;
      this.weights.loadingBg = 1;
      this.weights.menuAudio = 1;
      this.weights.library = 1;
      this.weights.fontsAndStage = 1;
      this.emit('¡Listo para jugar!', true);

      return this.snapshot;
    })();

    return this.runningPromise;
  }
}

export const appInitializer = new AppInitializerService();
