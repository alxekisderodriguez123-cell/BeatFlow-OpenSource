import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { BeatflowScene } from './game/BeatflowScene';
import { VANILLA_ENVIRONMENT_THEMES } from './game/environments/environmentSelector';
import {
  getLaneKeyCodes,
  getPresetById,
  resolveEffectiveEnvironment,
} from './game/presets';
import { ANALYSIS_VERSION, analyzeAudioBuffer } from './services/audioAnalyzer';
import { audioEngine } from './services/audioEngine';
import { menuAmbientAudio } from './services/menuAmbientAudio';
import { communityPlatform } from './services/communityPlatform';
import { appInitializer } from './services/appInitializer';
import { subscribeAppLifecycle } from './utils/appLifecycle';
import { generateProceduralLevel } from './services/levelGenerator';
import {
  getAllSongs,
  getSongBlob,
  importMp3Files,
  removeSongFromLibrary,
  saveSongProfile,
  toggleSongFavorite,
  updateSongMetadata,
} from './services/musicStorage';
import {
  buildModifierLabel,
  generateRandomSeed,
  getOverallBestScore,
  getPresetGenerationConfig,
  loadSelectedSongId,
  loadSettings,
  loadTutorialCompleted,
  recordGameResult,
  saveSelectedSongId,
  saveSettings,
  saveTutorialCompleted,
} from './services/recordsStorage';
import type {
  AudiovisualPresetId,
  EnvironmentPreference,
  EnvironmentTheme,
  GameResult,
  GameSettings,
  GeneratedLevel,
  GenerationConfig,
  LaneCount,
  LiveGameplayStats,
  NoteShape,
  SceneTransitionType,
  ScreenRoute,
  SongMetadata,
  SongPalette,
} from './types/game';
import { MainMenu } from './components/MainMenu';
import { MusicLibrary } from './components/MusicLibrary';
import { RecordsView } from './components/RecordsView';
import { SettingsView } from './components/SettingsView';
import { LevelSetupModal } from './components/LevelSetupModal';
import { GameplayHud } from './components/GameplayHud';
import { PauseModal } from './components/PauseModal';
import { ResultsScreen } from './components/ResultsScreen';
import { OnboardingTutorialModal } from './components/OnboardingTutorialModal';
import { CountdownOverlay } from './components/CountdownOverlay';
import { IntroVideoScreen } from './components/IntroVideoScreen';
import { LoadingScreen } from './components/LoadingScreen';
import { SceneTransitionOverlay } from './components/SceneTransitionOverlay';
import {
  resolveTransitionPalette,
  type SceneTransitionRequest,
} from './game/transitions/SceneTransitionEngine';
import { BeatflowCreatorView } from './components/creator/BeatflowCreatorView';
import { CommunityHubView } from './components/creator/CommunityHubView';
import type { BeatflowLevelDocument } from './types/creator';
import { useGameplayControlMode } from './utils/deviceControls';

type BootPhase = 'intro' | 'loading' | 'ready';
type ScreenMotionMode = 'forward' | 'back' | 'zoom' | 'fade';

interface ActiveOverlayTransition extends SceneTransitionRequest {
  direction?: 'forward' | 'back';
}

function pickRandomEnvironmentTheme(exclude?: EnvironmentTheme): EnvironmentTheme {
  const pool = exclude
    ? VANILLA_ENVIRONMENT_THEMES.filter((t) => t !== exclude)
    : VANILLA_ENVIRONMENT_THEMES;
  return pool[Math.floor(Math.random() * pool.length)] ?? 'cyberpunk';
}

function getPresetForTheme(theme: EnvironmentTheme): AudiovisualPresetId {
  switch (theme) {
    case 'newyork':
      return 'neon_city';
    case 'cosmic':
      return 'cosmic';
    case 'ocean':
    case 'aurora_ice':
    case 'editor_jade_sanctuary':
      return 'ocean';
    case 'tropical':
    case 'floating_paradise':
    case 'editor_crimson_eclipse':
      return 'sunset';
    case 'mountain':
    case 'sakura':
      return 'dreamscape';
    case 'nightclub':
    case 'reactor':
      return 'electronic';
    case 'synthwave':
    case 'digital':
    case 'crystal':
    case 'editor_prism_matrix':
    case 'cyberpunk':
    default:
      return 'cyberpunk';
  }
}

const createInitialLiveStats = (laneCount: LaneCount, maxMisses: number): LiveGameplayStats => ({
  score: 0,
  combo: 0,
  maxCombo: 0,
  hits: 0,
  misses: 0,
  maxMisses,
  accuracy: 100,
  currentTime: 0,
  duration: 0,
  laneCount,
  perfectCount: 0,
  goodCount: 0,
  okCount: 0,
  perfectChain: 0,
  maxPerfectChain: 0,
  feverActive: false,
  feverCharge: 0,
  feverRemainingSec: 0,
  feverDurationSec: 8,
  feverMultiplier: 2,
  feverActivations: 0,
  currentMultiplier: 1,
  precisionChallengeActive: false,
  currentSection: 'groove',
  lastJudgment: null,
  screenPulse: {
    color: '#22d3ee',
    edgeAlpha: 0,
    feverAlpha: 0,
    dropRingPulse: 0,
  },
});

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<BeatflowScene | null>(null);

  const [bootPhase, setBootPhase] = useState<BootPhase>('intro');
  const [introMounted, setIntroMounted] = useState(true);
  const [loadingMounted, setLoadingMounted] = useState(false);
  const [appActive, setAppActive] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true,
  );

  const [screen, setScreen] = useState<ScreenRoute>('menu');
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [songs, setSongs] = useState<SongMetadata[]>([]);
  const [selectedSongId, setSelectedSongId] = useState<string | null>(() => loadSelectedSongId());
  const [bestScore, setBestScore] = useState<number>(() => getOverallBestScore());

  const [importing, setImporting] = useState(false);
  const [importProgressText, setImportProgressText] = useState('');

  const [setupSong, setSetupSong] = useState<SongMetadata | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorToast, setErrorToast] = useState<string | null>(null);

  const [activeSong, setActiveSong] = useState<SongMetadata | null>(null);
  const [activeConfig, setActiveConfig] = useState<GenerationConfig>(settings.generationConfig);
  const [activeLevel, setActiveLevel] = useState<GeneratedLevel | null>(null);
  const [liveStats, setLiveStats] = useState<LiveGameplayStats>(() =>
    createInitialLiveStats(
      settings.generationConfig.laneCount,
      settings.generationConfig.maxMisses,
    ),
  );
  const [keyboardPressedLanes, setKeyboardPressedLanes] = useState<boolean[]>(() =>
    new Array(8).fill(false),
  );
  const [paused, setPaused] = useState(false);
  const [countdownMode, setCountdownMode] = useState<'start' | 'resume' | null>(null);
  const [inGameSettingsOpen, setInGameSettingsOpen] = useState(false);
  const [gameResult, setGameResult] = useState<GameResult | null>(null);
  const [activeTransition, setActiveTransition] = useState<ActiveOverlayTransition | null>(null);
  const [screenMotionMode, setScreenMotionMode] = useState<ScreenMotionMode>('fade');
  const [tutorialOpen, setTutorialOpen] = useState<boolean>(() => !loadTutorialCompleted());
  const [tutorialTheme, setTutorialTheme] = useState<EnvironmentTheme>(() =>
    pickRandomEnvironmentTheme(),
  );
  const [creatorInitialLevel, setCreatorInitialLevel] = useState<BeatflowLevelDocument | null>(null);
  const [creatorAutoPlaytest, setCreatorAutoPlaytest] = useState(false);
  const [creatorPlaytestActive, setCreatorPlaytestActive] = useState(false);
  const controlMode = useGameplayControlMode();

  const activeSongRef = useRef<SongMetadata | null>(null);
  const activeConfigRef = useRef<GenerationConfig>(settings.generationConfig);
  const activeLevelRef = useRef<GeneratedLevel | null>(null);
  const gameEndedRef = useRef(false);
  const judgmentCounterRef = useRef(0);
  const appActiveRef = useRef(appActive);
  appActiveRef.current = appActive;
  const screenRef = useRef<ScreenRoute>(screen);
  screenRef.current = screen;
  const transitionSeqRef = useRef(0);
  const transitionTimerRef = useRef<number | null>(null);
  const navLockUntilRef = useRef(0);
  const previousScreenRef = useRef<ScreenRoute>('menu');

  useEffect(() => {
    activeSongRef.current = activeSong;
  }, [activeSong]);

  useEffect(() => {
    activeConfigRef.current = activeConfig;
  }, [activeConfig]);

  useEffect(() => {
    activeLevelRef.current = activeLevel;
  }, [activeLevel]);

  // Synchronize direct 2.5D touch mode on phones & portrait tablets during classic gameplay
  useEffect(() => {
    if (screen === 'playing') {
      const enableDirectTouch =
        !paused && !countdownMode && !gameResult && !controlMode.showVisualPanels;
      sceneRef.current?.setDirectTouchEnabled(enableDirectTouch);
      if (paused || countdownMode || gameResult) {
        setKeyboardPressedLanes(new Array(8).fill(false));
      }
    } else if (!creatorPlaytestActive) {
      sceneRef.current?.setDirectTouchEnabled(false);
    }
  }, [screen, paused, countdownMode, gameResult, controlMode.showVisualPanels, creatorPlaytestActive]);

  // Mount Canvas 2.5D Stage once
  useEffect(() => {
    if (!canvasMountRef.current) return;
    const stageScene = new BeatflowScene(canvasMountRef.current, settings);
    sceneRef.current = stageScene;
    if (tutorialOpen) {
      stageScene.setPalette(getPresetById(getPresetForTheme(tutorialTheme)).palette);
      stageScene.setEnvironment(tutorialTheme, `TUTORIAL-${tutorialTheme}`);
    }
    return () => {
      stageScene.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load persistent local library
  useEffect(() => {
    let alive = true;
    getAllSongs()
      .then((list) => {
        if (!alive) return;
        setSongs(list);
        if (list.length > 0) {
          const savedId = loadSelectedSongId();
          const valid = savedId && list.some((s) => s.id === savedId);
          const nextId = valid ? savedId : list[0].id;
          setSelectedSongId(nextId);
          saveSelectedSongId(nextId);
          const initialSong = list.find((s) => s.id === nextId);
          if (initialSong && !tutorialOpen) {
            sceneRef.current?.setPalette(initialSong.palette);
            const theme = resolveEffectiveEnvironment(
              settings.visualsConfig?.preset ?? 'auto',
              settings.environmentMode ?? 'auto',
              initialSong.profile,
              initialSong.id,
            );
            sceneRef.current?.setEnvironment(theme, initialSong.id);
          }
        }
      })
      .catch(() => {
        if (alive) setErrorToast('No se pudo cargar la biblioteca local.');
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cross-platform Capacitor Android / Browser foreground-background lifecycle
  useEffect(() => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      menuAmbientAudio.handleAppBackground();
      audioEngine.handleAppBackground();
      communityPlatform.handleAppBackground();
    }
    return subscribeAppLifecycle((isActive) => {
      setAppActive(isActive);
      if (!isActive) {
        menuAmbientAudio.handleAppBackground();
        audioEngine.handleAppBackground();
        communityPlatform.handleAppBackground();
      } else {
        audioEngine.handleAppForeground();
        communityPlatform.handleAppForeground();
        menuAmbientAudio.handleAppForeground();
      }
    });
  }, []);

  // Sync audio, official menu soundtrack & 2.5D settings
  useEffect(() => {
    audioEngine.setMusicVolume(settings.musicVolume);
    audioEngine.setAmbientVolume(settings.ambientVolume ?? 0.6);
    audioEngine.setImpactVolume(settings.impactVolume ?? 0.65);
    audioEngine.setUiVolume(settings.uiVolume ?? 0.45, settings.uiSoundsEnabled ?? true);
    audioEngine.setAudioOffsetMs(settings.audioOffsetMs ?? 0);
    if (settings.menuAmbientConfig) {
      menuAmbientAudio.setEnabled(settings.menuAmbientConfig.musicEnabled);
      menuAmbientAudio.setVolume(settings.menuAmbientConfig.musicVolume);
    }
    sceneRef.current?.updateSettings(settings);
    saveSettings(settings);
  }, [settings]);

  const sceneVisible =
    bootPhase === 'ready' &&
    appActive &&
    (screen === 'menu' ||
      screen === 'playing' ||
      (screen === 'creator' && creatorPlaytestActive));

  // Keep menu music & 2.5D scene lifecycle aligned with boot phase & active screen
  useEffect(() => {
    const sc = sceneRef.current;
    if (sc) {
      sc.setMenuMode(screen === 'menu');
      sc.setSuspended(!sceneVisible);
      if (sceneVisible) {
        if (screen === 'menu') {
          sc.setRenderContext('menu');
        } else if (screen === 'creator') {
          sc.setRenderContext('playtest');
        } else if (paused || Boolean(countdownMode) || Boolean(gameResult)) {
          sc.setRenderContext('paused');
        } else {
          sc.setRenderContext('gameplay');
        }
      }
    }

    if (bootPhase !== 'ready') {
      menuAmbientAudio.exitToGameplay(0.2);
      return;
    }

    if (screen === 'playing' || screen === 'creator' || screen === 'community') {
      menuAmbientAudio.exitToGameplay();
    } else {
      menuAmbientAudio.enterMenu();
    }
  }, [bootPhase, screen, sceneVisible, paused, countdownMode, gameResult]);

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
      menuAmbientAudio.dispose();
    };
  }, []);

  const showError = (msg: string) => {
    setErrorToast(msg);
    window.setTimeout(() => {
      setErrorToast((cur) => (cur === msg ? null : cur));
    }, 4500);
  };

  const selectedSong = songs.find((s) => s.id === selectedSongId) ?? songs[0] ?? null;

  const triggerVisualTransition = useCallback(
    (
      type: SceneTransitionType,
      options?: {
        durationMs?: number;
        direction?: 'forward' | 'back';
        theme?: EnvironmentTheme;
        palette?: SongPalette;
      },
    ) => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = null;
      }
      const reduced = settings.cameraConfig.reducedMotion;
      const durationMs = reduced
        ? Math.min(options?.durationMs ?? 240, 240)
        : (options?.durationMs ?? 360);
      const palette = resolveTransitionPalette(
        options?.theme,
        options?.palette ?? activeSongRef.current?.palette ?? selectedSong?.palette,
      );
      const id = ++transitionSeqRef.current;
      setActiveTransition({
        id,
        type,
        durationMs,
        primaryColor: palette.primaryColor,
        secondaryColor: palette.secondaryColor,
        accentColor: palette.accentColor,
        reducedFlash: Boolean(settings.visualsConfig?.reducedFlash),
        direction: options?.direction ?? 'forward',
      });
      transitionTimerRef.current = window.setTimeout(() => {
        setActiveTransition((cur) => (cur?.id === id ? null : cur));
        transitionTimerRef.current = null;
      }, durationMs + 40);
    },
    [
      settings.cameraConfig.reducedMotion,
      settings.visualsConfig?.reducedFlash,
      selectedSong?.palette,
    ],
  );

  const navigateToScreen = useCallback(
    (
      target: ScreenRoute,
      options?: {
        force?: boolean;
        silent?: boolean;
        customTransition?: SceneTransitionType;
        theme?: EnvironmentTheme;
        palette?: SongPalette;
      },
    ) => {
      const from = screenRef.current;
      const now = performance.now();
      if (!options?.force) {
        if (from === target || now < navLockUntilRef.current) {
          return;
        }
      }
      navLockUntilRef.current = now + 180;
      previousScreenRef.current = from;

      let trType: SceneTransitionType = 'fade';
      let durationMs = 320;
      let direction: 'forward' | 'back' = 'forward';
      let motionMode: ScreenMotionMode = 'fade';

      if (target === 'playing') {
        trType = 'portal';
        durationMs = 460;
        motionMode = 'zoom';
      } else if (from === 'playing' && target === 'menu') {
        trType = 'fade';
        durationMs = 360;
        motionMode = 'fade';
      } else if (target === 'creator') {
        trType = 'zoom';
        durationMs = 380;
        motionMode = 'zoom';
      } else if (from === 'creator' && target === 'menu') {
        trType = 'fade';
        durationMs = 320;
        direction = 'back';
        motionMode = 'back';
      } else if (from === 'menu' && target !== 'menu') {
        trType = 'slide';
        durationMs = 330;
        direction = 'forward';
        motionMode = 'forward';
      } else if (from !== 'menu' && target === 'menu') {
        trType = 'slide';
        durationMs = 300;
        direction = 'back';
        motionMode = 'back';
      } else {
        trType = 'color_shift';
        durationMs = 340;
        motionMode = 'fade';
      }

      if (options?.customTransition) {
        trType = options.customTransition;
      }

      if (!options?.silent) {
        audioEngine.playUiTick();
      }
      setScreenMotionMode(motionMode);
      triggerVisualTransition(trType, {
        durationMs,
        direction,
        theme: options?.theme,
        palette: options?.palette,
      });
      setScreen(target);
    },
    [triggerVisualTransition],
  );

  const handleUpdateSettings = useCallback((next: GameSettings) => {
    setSettings(next);
  }, []);

  const handleImportFiles = async (files: FileList | File[]) => {
    setImporting(true);
    setImportProgressText('Leyendo archivos MP3...');
    try {
      const { imported, skipped } = await importMp3Files(files, (done, total, name) => {
        if (name) setImportProgressText(`Importando ${done + 1}/${total}: ${name}`);
      });
      const updated = await getAllSongs();
      setSongs(updated);
      if (imported.length > 0) {
        const first = imported[0];
        setSelectedSongId(first.id);
        saveSelectedSongId(first.id);
        if (!tutorialOpen) {
          sceneRef.current?.setPalette(first.palette);
          const theme = resolveEffectiveEnvironment(
            settings.visualsConfig?.preset ?? 'auto',
            settings.environmentMode ?? 'auto',
            first.profile,
            first.id,
          );
          sceneRef.current?.setEnvironment(theme, first.id);
        }
      }
      if (skipped.length > 0) {
        showError(`Se omitieron ${skipped.length} archivo(s) no compatibles.`);
      }
    } catch {
      showError('Ocurrió un error al importar los archivos de audio.');
    } finally {
      setImporting(false);
      setImportProgressText('');
    }
  };

  const handleSelectSong = (song: SongMetadata) => {
    audioEngine.playUiTick();
    setSelectedSongId(song.id);
    saveSelectedSongId(song.id);
    if (!tutorialOpen) {
      sceneRef.current?.setPalette(song.palette);
      const theme = resolveEffectiveEnvironment(
        settings.visualsConfig?.preset ?? 'auto',
        settings.environmentMode ?? 'auto',
        song.profile,
        song.id,
      );
      sceneRef.current?.setEnvironment(theme, song.id);
    }
  };

  const handleToggleFavorite = async (songId: string) => {
    audioEngine.playUiTick();
    const nextFav = await toggleSongFavorite(songId);
    setSongs((prev) => prev.map((s) => (s.id === songId ? { ...s, isFavorite: nextFav } : s)));
  };

  const handleRemoveSong = async (songId: string) => {
    audioEngine.playUiTick();
    await removeSongFromLibrary(songId);
    const updated = await getAllSongs();
    setSongs(updated);
    if (selectedSongId === songId) {
      const next = updated[0]?.id ?? null;
      setSelectedSongId(next);
      saveSelectedSongId(next);
    }
  };

  const finalizeMatch = useCallback((completed: boolean) => {
    if (gameEndedRef.current) return;
    gameEndedRef.current = true;

    audioEngine.stopMusic();
    const song = activeSongRef.current;
    const level = activeLevelRef.current;
    const cfg = activeConfigRef.current;
    const final = sceneRef.current?.getFinalStats() ?? {
      score: 0,
      maxCombo: 0,
      hits: 0,
      misses: 0,
      breakdown: {
        perfectCount: 0,
        goodCount: 0,
        okCount: 0,
        holdsCompleted: 0,
        holdsBroken: 0,
        slidesCompleted: 0,
        maxPerfectChain: 0,
        feverActivations: 0,
        avgMultiplier: 1,
      },
    };

    if (!song || !level) return;

    const totalAttempted = final.hits + final.misses;
    const accuracy = totalAttempted > 0 ? (final.hits / totalAttempted) * 100 : 100;
    const durationPlayed = completed
      ? song.duration || audioEngine.getDuration()
      : audioEngine.getCurrentTime();

    if (completed) {
      sceneRef.current?.triggerVictoryEffect();
      audioEngine.playVictorySound();
    } else {
      audioEngine.playGameOverSound();
    }

    const { isNewRecord, isNewVariantRecord, previousBest } = recordGameResult({
      songId: song.id,
      title: song.title,
      artist: song.artist,
      coverArtDataUrl: song.coverArtDataUrl,
      score: final.score,
      maxCombo: final.maxCombo,
      accuracy,
      completed,
      seed: cfg.seed,
      config: cfg,
      breakdown: final.breakdown,
    });
    setBestScore(getOverallBestScore());

    let stars = 0;
    if (completed) {
      if (final.misses === 0 && accuracy >= 92) stars = 3;
      else if (final.misses <= 1 && accuracy >= 80) stars = 2;
      else stars = 1;
    }

    const res: GameResult = {
      song,
      score: final.score,
      maxCombo: final.maxCombo,
      hits: final.hits,
      misses: final.misses,
      totalNotesSpawned: totalAttempted,
      totalNotesInLevel: level.notes.length,
      accuracy,
      durationPlayed,
      completed,
      isNewRecord,
      isNewVariantRecord,
      previousBest,
      seed: cfg.seed,
      difficulty: cfg.difficulty,
      laneCount: level.laneCount,
      maxMisses: level.maxMisses,
      modifierLabel: buildModifierLabel(cfg),
      stars,
      breakdown: final.breakdown,
    };

    window.setTimeout(() => {
      setGameResult(res);
    }, completed ? 450 : 650);
  }, []);

  const launchSongSession = async (
    song: SongMetadata,
    config: GenerationConfig,
    noteShape: NoteShape,
    environmentMode: EnvironmentPreference = settings.environmentMode ?? 'auto',
    preset: AudiovisualPresetId = settings.visualsConfig?.preset ?? 'auto',
  ) => {
    setAnalyzing(true);
    try {
      const blob = await getSongBlob(song.id);
      if (!blob) {
        showError('No se encontró el archivo de audio en la biblioteca local.');
        setAnalyzing(false);
        return;
      }

      const audioBuffer = await audioEngine.decodeBlob(blob);
      let profile = song.profile;
      if (!profile || (profile.analysisVersion ?? 1) < ANALYSIS_VERSION) {
        profile = await analyzeAudioBuffer(audioBuffer);
        await saveSongProfile(song.id, profile);
      }

      const updatedMeta = await updateSongMetadata(song.id, {
        lastPlayedAt: Date.now(),
        duration: song.duration || audioBuffer.duration,
      });
      const resolvedSong = updatedMeta ? { ...updatedMeta, profile } : { ...song, profile };

      setSongs((prev) => prev.map((s) => (s.id === resolvedSong.id ? resolvedSong : s)));

      const nextSettings: GameSettings = {
        ...settings,
        noteShape,
        environmentMode,
        generationConfig: config,
        visualsConfig: {
          ...settings.visualsConfig,
          preset,
        },
      };
      setSettings(nextSettings);

      const level = generateProceduralLevel(profile, config);
      const resolvedEnv = resolveEffectiveEnvironment(preset, environmentMode, profile, config.seed);

      audioEngine.setBuffer(audioBuffer);
      gameEndedRef.current = false;
      setActiveSong(resolvedSong);
      setActiveConfig(config);
      setActiveLevel(level);
      setGameResult(null);
      setCountdownMode(null);
      setPaused(false);
      setInGameSettingsOpen(false);
      setKeyboardPressedLanes(new Array(8).fill(false));
      setLiveStats({
        ...createInitialLiveStats(level.laneCount, level.maxMisses),
        duration: audioBuffer.duration,
      });

      setSetupSong(null);
      menuAmbientAudio.exitToGameplay();
      if (screenRef.current === 'playing') {
        triggerVisualTransition('flash', {
          durationMs: 340,
          theme: resolvedEnv,
          palette: resolvedSong.palette,
        });
      } else {
        navigateToScreen('playing', {
          force: true,
          silent: true,
          customTransition: 'portal',
          theme: resolvedEnv,
          palette: resolvedSong.palette,
        });
      }

      sceneRef.current?.updateSettings(nextSettings);
      sceneRef.current?.startLevel(
        level,
        resolvedSong.palette,
        {
          onJudgment: (_note, judgment, combo, points, label) => {
            const jId = ++judgmentCounterRef.current;
            setLiveStats((prev) => ({
              ...prev,
              combo,
              maxCombo: Math.max(prev.maxCombo, combo),
              lastJudgment: {
                judgment,
                lane: _note.lane,
                points,
                label,
                id: jId,
              },
            }));
          },
          onMiss: (note, missesTotal, reasonLabel = 'MISS') => {
            const jId = ++judgmentCounterRef.current;
            setLiveStats((prev) => ({
              ...prev,
              combo: 0,
              perfectChain: 0,
              misses: missesTotal,
              lastJudgment: {
                judgment: 'miss',
                lane: note.lane,
                points: 0,
                label: reasonLabel,
                id: jId,
              },
            }));
          },
          onDefeat: () => {
            finalizeMatch(false);
          },
          onProgress: (snap) => {
            const total = snap.hits + snap.misses;
            const accuracy = total > 0 ? (snap.hits / total) * 100 : 100;
            setLiveStats((prev) => ({
              ...prev,
              score: snap.score,
              combo: snap.combo,
              maxCombo: snap.maxCombo,
              hits: snap.hits,
              misses: snap.misses,
              maxMisses: snap.maxMisses,
              accuracy,
              currentTime: snap.currentTime,
              duration: snap.duration,
              perfectCount: snap.perfectCount,
              goodCount: snap.goodCount,
              okCount: snap.okCount,
              perfectChain: snap.perfectChain,
              maxPerfectChain: snap.maxPerfectChain,
              feverActive: snap.feverActive,
              feverCharge: snap.feverCharge,
              feverRemainingSec: snap.feverRemainingSec,
              feverDurationSec: snap.feverDurationSec,
              feverMultiplier: snap.feverMultiplier,
              feverActivations: snap.feverActivations,
              currentMultiplier: snap.currentMultiplier,
              precisionChallengeActive: snap.precisionChallengeActive,
              currentSection: snap.currentSection,
              screenPulse: snap.screenPulse,
            }));
          },
        },
        resolvedSong.profile,
        resolvedEnv,
      );

      // Freeze 2.5D scene at 0s and run synchronized 3-2-1 countdown before starting audio
      sceneRef.current?.freezeAtTime(0);
      if (appActiveRef.current) {
        setCountdownMode('start');
      } else {
        setPaused(true);
      }
    } catch {
      setCountdownMode(null);
      showError('No se pudo decodificar este archivo MP3. Verifica que no esté dañado.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handlePause = useCallback(() => {
    if (screen !== 'playing' || gameEndedRef.current || gameResult) return;
    setCountdownMode(null);
    audioEngine.pauseMusic();
    sceneRef.current?.freezeAtTime(audioEngine.getCurrentTime());
    setPaused(true);
  }, [screen, gameResult]);

  useEffect(() => {
    if (!appActive && screen === 'playing' && !paused && !gameEndedRef.current && !gameResult) {
      handlePause();
    }
  }, [appActive, screen, paused, gameResult, handlePause]);

  const handleResume = useCallback(() => {
    if (!paused) return;
    setPaused(false);
    setInGameSettingsOpen(false);
    sceneRef.current?.freezeAtTime(audioEngine.getCurrentTime());
    setCountdownMode('resume');
  }, [paused]);

  const handleCountdownComplete = useCallback(() => {
    const mode = countdownMode;
    setCountdownMode(null);
    if (!mode || screen !== 'playing' || gameEndedRef.current) return;
    sceneRef.current?.setMode('playing');
    if (mode === 'start') {
      audioEngine.playMusic(0, () => {
        finalizeMatch(true);
      });
    } else {
      audioEngine.resumeMusic(() => finalizeMatch(true));
    }
  }, [countdownMode, screen, finalizeMatch]);

  const handleExitToMenu = useCallback(() => {
    audioEngine.stopMusic();
    sceneRef.current?.setMode('idle');
    sceneRef.current?.setMenuMode(true);
    setCountdownMode(null);
    setPaused(false);
    setInGameSettingsOpen(false);
    setGameResult(null);
    setActiveLevel(null);
    navigateToScreen('menu', { force: true, silent: true, customTransition: 'fade' });
  }, [navigateToScreen]);

  const handleRetry = useCallback(
    (useNewSeed: boolean) => {
      if (!activeSong) return;
      const nextConfig: GenerationConfig = {
        ...activeConfig,
        seed: useNewSeed ? generateRandomSeed() : activeConfig.seed,
      };
      void launchSongSession(
        activeSong,
        nextConfig,
        settings.noteShape,
        settings.environmentMode,
        settings.visualsConfig?.preset ?? 'auto',
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeSong, activeConfig, settings.noteShape, settings.environmentMode, settings.visualsConfig?.preset],
  );

  // Dynamic 4-8 Lane Keyboard Controls (Press, Hold, Release, Slide)
  useEffect(() => {
    const laneCount = activeLevel?.laneCount ?? settings.generationConfig.laneCount ?? 4;
    const keyCodes = getLaneKeyCodes(laneCount);

    const resolveLaneFromCode = (code: string): number | null => {
      for (let i = 0; i < keyCodes.length; i++) {
        if (keyCodes[i].includes(code)) return i;
      }
      return null;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;

      if (screen === 'playing' && !gameResult) {
        if (e.code === 'Escape') {
          e.preventDefault();
          if (paused) handleResume();
          else handlePause();
          return;
        }
        if (paused || countdownMode !== null) return;

        const lane = resolveLaneFromCode(e.code);
        if (lane !== null) {
          e.preventDefault();
          setKeyboardPressedLanes((prev) => {
            const next = [...prev];
            next[lane] = true;
            return next;
          });
          sceneRef.current?.handleLaneInput(lane);
          sceneRef.current?.handleLaneSlideMove(lane);
        }
      } else if (
        bootPhase === 'ready' &&
        !loadingMounted &&
        screen === 'menu' &&
        !setupSong &&
        !tutorialOpen
      ) {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          if (selectedSong) setSetupSong(selectedSong);
          else navigateToScreen('music');
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (screen !== 'playing' || paused || countdownMode !== null || gameResult) return;
      const lane = resolveLaneFromCode(e.code);
      if (lane !== null) {
        setKeyboardPressedLanes((prev) => {
          const next = [...prev];
          next[lane] = false;
          return next;
        });
        sceneRef.current?.handleLaneRelease(lane);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    bootPhase,
    loadingMounted,
    screen,
    paused,
    countdownMode,
    gameResult,
    setupSong,
    tutorialOpen,
    selectedSong,
    activeLevel,
    settings.generationConfig.laneCount,
    handlePause,
    handleResume,
  ]);

  const handleMainPlayClick = () => {
    audioEngine.playUiTick();
    if (selectedSong) {
      setSetupSong(selectedSong);
    } else {
      navigateToScreen('music', { silent: true });
    }
  };

  const handleRerollTutorialScenario = () => {
    audioEngine.playUiTick();
    const nextTheme = pickRandomEnvironmentTheme(tutorialTheme);
    setTutorialTheme(nextTheme);
    sceneRef.current?.setPalette(getPresetById(getPresetForTheme(nextTheme)).palette);
    sceneRef.current?.setEnvironment(nextTheme, `TUTORIAL-${Date.now()}`);
  };

  const handleSkipTutorial = () => {
    audioEngine.playUiTick();
    saveTutorialCompleted(true);
    setTutorialOpen(false);
    if (selectedSong) {
      sceneRef.current?.setPalette(selectedSong.palette);
      const theme = resolveEffectiveEnvironment(
        settings.visualsConfig?.preset ?? 'auto',
        settings.environmentMode ?? 'auto',
        selectedSong.profile,
        selectedSong.id,
      );
      sceneRef.current?.setEnvironment(theme, selectedSong.id);
    }
  };

  const handleStartTutorial = (song: SongMetadata) => {
    audioEngine.playUiTick();
    saveTutorialCompleted(true);
    setTutorialOpen(false);
    const tutorialConfig = getPresetGenerationConfig('easy', generateRandomSeed(), 4, 999);
    const tutorialPreset = getPresetForTheme(tutorialTheme);
    void launchSongSession(song, tutorialConfig, 'auto', tutorialTheme, tutorialPreset);
  };

  const handleOpenTutorialFromSettings = () => {
    const nextTheme = pickRandomEnvironmentTheme();
    setTutorialTheme(nextTheme);
    navigateToScreen('menu');
    setTutorialOpen(true);
    sceneRef.current?.setPalette(getPresetById(getPresetForTheme(nextTheme)).palette);
    sceneRef.current?.setEnvironment(nextTheme, `TUTORIAL-${Date.now()}`);
  };

  const screenEnterInitial =
    screenMotionMode === 'forward'
      ? { opacity: 0, x: 24 }
      : screenMotionMode === 'back'
        ? { opacity: 0, x: -24 }
        : screenMotionMode === 'zoom'
          ? { opacity: 0, scale: 0.97 }
          : { opacity: 0 };

  return (
    <MotionConfig reducedMotion={settings.cameraConfig.reducedMotion ? 'always' : 'user'}>
    <div className="relative w-full h-full overflow-hidden bg-[#050714] select-none">
      {/* Isolated 2.5D Canvas Mount (hidden and suspended when screen does not need stage) */}
      <div
        ref={canvasMountRef}
        className={
          sceneVisible
            ? 'fixed inset-0 z-0'
            : 'fixed inset-0 z-0 invisible pointer-events-none'
        }
      />

      {/* Unified GPU-Composited Route Transition Overlay */}
      <SceneTransitionOverlay
        transition={activeTransition}
        reducedMotion={settings.cameraConfig.reducedMotion}
        zIndexClass="z-[60]"
      />

      {/* Error Toast */}
      {errorToast && (
        <div
          className="fixed left-1/2 -translate-x-1/2 z-[80] px-4 py-2.5 rounded-2xl bg-rose-950/95 border border-rose-400/50 text-rose-100 text-xs sm:text-sm font-medium shadow-lg max-w-[90vw] text-center"
          style={{ top: 'calc(1rem + var(--sat))' }}
        >
          {errorToast}
        </div>
      )}

      {/* Main Menu kept mounted post-boot to preserve selection state & avoid DOM rebuild */}
      {bootPhase === 'ready' && (
        <motion.div
          className={
            screen === 'menu'
              ? 'fixed inset-0 z-10'
              : 'fixed inset-0 z-0 opacity-0 pointer-events-none invisible'
          }
          initial={false}
          animate={
            screen === 'menu'
              ? { opacity: 1, x: 0, scale: 1 }
              : {
                  opacity: 0,
                  x: screenMotionMode === 'forward' ? -16 : 0,
                  scale: 0.99,
                }
          }
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          aria-hidden={screen !== 'menu'}
        >
          <MainMenu
            bestScore={bestScore}
            selectedSong={selectedSong}
            songCount={songs.length}
            menuAmbientConfig={settings.menuAmbientConfig}
            reducedMotion={settings.cameraConfig.reducedMotion}
            appActive={appActive}
            isActiveScreen={screen === 'menu'}
            onPlayClick={handleMainPlayClick}
            onOpenTutorial={() => {
              audioEngine.playUiTick();
              const nextTheme = pickRandomEnvironmentTheme();
              setTutorialTheme(nextTheme);
              setTutorialOpen(true);
              sceneRef.current?.setPalette(getPresetById(getPresetForTheme(nextTheme)).palette);
              sceneRef.current?.setEnvironment(nextTheme, `TUTORIAL-${Date.now()}`);
            }}
            onToggleMenuMusic={() => {
              audioEngine.playUiTick();
              handleUpdateSettings({
                ...settings,
                menuAmbientConfig: {
                  ...settings.menuAmbientConfig,
                  musicEnabled: !settings.menuAmbientConfig.musicEnabled,
                },
              });
            }}
            onParallaxChange={(nx, ny) => sceneRef.current?.setMenuParallax(nx, ny)}
            onNavigate={(s) => navigateToScreen(s)}
          />
        </motion.div>
      )}

      {bootPhase === 'ready' && screen === 'music' && (
        <motion.div
          key="screen-music"
          initial={screenEnterInitial}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-30"
        >
          <MusicLibrary
            songs={songs}
            selectedSongId={selectedSong?.id ?? null}
            importing={importing}
            importProgressText={importProgressText}
            appActive={appActive}
            onImportFiles={handleImportFiles}
            onSelectSong={handleSelectSong}
            onPlaySongSetup={(song) => {
              audioEngine.playUiTick();
              setSelectedSongId(song.id);
              saveSelectedSongId(song.id);
              setSetupSong(song);
            }}
            onToggleFavorite={handleToggleFavorite}
            onRemoveSong={handleRemoveSong}
            onNavigate={(s) => navigateToScreen(s)}
          />
        </motion.div>
      )}

      {bootPhase === 'ready' && screen === 'records' && (
        <motion.div
          key="screen-records"
          initial={screenEnterInitial}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-30"
        >
          <RecordsView
            songs={songs}
            onNavigate={(s) => navigateToScreen(s)}
          />
        </motion.div>
      )}

      {bootPhase === 'ready' && screen === 'settings' && (
        <motion.div
          key="screen-settings"
          initial={screenEnterInitial}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-30"
        >
          <SettingsView
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onBack={() => navigateToScreen('menu')}
            onNavigate={(s) => navigateToScreen(s)}
            onOpenTutorial={handleOpenTutorialFromSettings}
          />
        </motion.div>
      )}

      {screen === 'creator' && (
        <BeatflowCreatorView
          initialLevel={creatorInitialLevel}
          initialLaunchPlaytest={creatorAutoPlaytest}
          deviceQuality={settings.graphicsQuality}
          gameSettings={settings}
          scene={sceneRef.current}
          appActive={appActive}
          onPlaytestActiveChange={setCreatorPlaytestActive}
          onBack={() => {
            setCreatorInitialLevel(null);
            setCreatorAutoPlaytest(false);
            setCreatorPlaytestActive(false);
            navigateToScreen('menu');
          }}
          onOpenCommunity={() => {
            setCreatorPlaytestActive(false);
            navigateToScreen('community');
          }}
        />
      )}

      {screen === 'community' && (
        <motion.div
          key="screen-community"
          initial={screenEnterInitial}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-30"
        >
          <CommunityHubView
            onBack={() => navigateToScreen('menu')}
            onOpenInCreator={(level, startPlaytest = false) => {
              setCreatorInitialLevel(level);
              setCreatorAutoPlaytest(startPlaytest);
              navigateToScreen('creator');
            }}
          />
        </motion.div>
      )}

      {/* Gameplay HUD */}
      {screen === 'playing' && activeSong && !gameResult && (
        <GameplayHud
          song={activeSong}
          stats={liveStats}
          twoThumbMode={Boolean(activeConfig.twoThumbMode)}
          showVisualPanels={controlMode.showVisualPanels}
          externalPressedLanes={keyboardPressedLanes}
          onLanePress={(lane) => sceneRef.current?.handleLaneInput(lane)}
          onLaneRelease={(lane) => sceneRef.current?.handleLaneRelease(lane)}
          onLaneSlideMove={(lane) => sceneRef.current?.handleLaneSlideMove(lane)}
          onPause={handlePause}
        />
      )}

      {/* Synchronized 3-Second Visual Countdown Overlay */}
      <CountdownOverlay
        active={screen === 'playing' && countdownMode !== null && !gameResult}
        subtitle={countdownMode === 'resume' ? 'REANUDANDO' : '¡PREPÁRATE!'}
        title={activeSong?.title}
        onComplete={handleCountdownComplete}
      />

      {/* Pre-Game Level Generation Modal */}
      {setupSong && (
        <LevelSetupModal
          song={setupSong}
          initialConfig={settings.generationConfig}
          initialShape={settings.noteShape}
          initialEnvironmentMode={settings.environmentMode ?? 'auto'}
          initialPreset={settings.visualsConfig?.preset ?? 'auto'}
          analyzing={analyzing}
          onClose={() => setSetupSong(null)}
          onStartGame={(cfg, shape, envMode, preset) => {
            void launchSongSession(setupSong, cfg, shape, envMode, preset);
          }}
        />
      )}

      {/* Pause Modal */}
      {screen === 'playing' && paused && !inGameSettingsOpen && activeSong && (
        <PauseModal
          songTitle={activeSong.title}
          onResume={handleResume}
          onRestart={() => handleRetry(false)}
          onOpenSettings={() => setInGameSettingsOpen(true)}
          onExitToMenu={handleExitToMenu}
        />
      )}

      {/* In-Game Settings Overlay */}
      {screen === 'playing' && paused && inGameSettingsOpen && (
        <SettingsView
          settings={settings}
          inGameOverlay
          onUpdateSettings={handleUpdateSettings}
          onBack={() => setInGameSettingsOpen(false)}
        />
      )}

      {/* Match Results Screen */}
      {screen === 'playing' && gameResult && (
        <ResultsScreen
          result={gameResult}
          onRetryNewSeed={() => handleRetry(true)}
          onRetrySameSeed={() => handleRetry(false)}
          onBackToMenu={handleExitToMenu}
        />
      )}

      {/* First-Launch Interactive Onboarding Tutorial (only shown after Loading completes) */}
      {bootPhase === 'ready' && !loadingMounted && tutorialOpen && screen === 'menu' && (
        <OnboardingTutorialModal
          tutorialTheme={tutorialTheme}
          songs={songs}
          selectedSongId={selectedSong?.id ?? null}
          importing={importing}
          importProgressText={importProgressText}
          analyzing={analyzing}
          onSelectSong={handleSelectSong}
          onImportFiles={handleImportFiles}
          onRerollScenario={handleRerollTutorialScenario}
          onStartTutorial={handleStartTutorial}
          onSkip={handleSkipTutorial}
        />
      )}

      {/* Phase 3: Official BEATFLOW HOP Loading Screen */}
      {loadingMounted && (
        <LoadingScreen
          onExitStart={(snapshot) => {
            if (snapshot.songs.length > 0) {
              setSongs(snapshot.songs);
            }
            if (snapshot.bestScore > bestScore) {
              setBestScore(snapshot.bestScore);
            }
            setBootPhase('ready');
          }}
          onReadyComplete={() => {
            setLoadingMounted(false);
          }}
        />
      )}

      {/* Phase 1 & 2: Full-Screen XanderAI Games Intro Video + Smooth Dissolve */}
      {introMounted && (
        <IntroVideoScreen
          appActive={appActive}
          onPlaybackStarted={() => {
            window.setTimeout(() => {
              void appInitializer.startPreload();
            }, 350);
          }}
          onExitStart={() => {
            setLoadingMounted(true);
            setBootPhase('loading');
          }}
          onComplete={() => {
            setIntroMounted(false);
          }}
        />
      )}
    </div>
    </MotionConfig>
  );
}
