import type {
  BeatflowLevelDocument,
  CreatorGroup,
  CreatorObject,
  CustomGameplayMode,
  CustomGameplayRules,
  ViewLayerVisibility,
} from '../types/creator';
import type { DifficultyLevel, EnvironmentTheme, LaneCount } from '../types/game';
import { GroupManager } from './GroupManager';
import { concreteShapeToCasillaShape } from './ObjectLibrary';
import { resolveSafeEnvironmentTheme } from '../game/environments/environmentSelector';

export const CURRENT_BFN_SCHEMA_VERSION = 3;
export const REQUIRED_GAME_VERSION = '2.0.0';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'eval', 'script', 'code']);

function sanitizePlainValue<T>(val: T, depth = 0): T {
  if (depth > 16 || val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    return val.map((item) => sanitizePlainValue(item, depth + 1)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(k)) continue;
    out[k] = sanitizePlainValue(v, depth + 1);
  }
  return out as T;
}

export function createDefaultViewSettings(): ViewLayerVisibility {
  return {
    grid: true,
    casillas: true,
    triggerLines: true,
    cameraFx: true,
    pulses: true,
    particles: true,
    beatGuides: true,
  };
}

export function createDefaultGameplayRules(
  mode: CustomGameplayMode = 'classic_lanes',
  laneCount: LaneCount = 4,
): CustomGameplayRules {
  return {
    mode,
    laneCount,
    twoThumbMode: mode === 'two_thumb',
    approachSpeed: 1.0,
    hitWindowMs: mode === 'precision_timing' ? 75 : 135,
    maxMisses: mode === 'timed_survival' ? 1 : 999,
    enableObstacles: false,
    enableTouchZones: mode === 'touch_zones' || mode === 'experimental',
    enableFever: true,
    scorePerHit: 120,
    survivalTimeGoalSec: 45,
    inputMapping: {
      allowKeyboard: true,
      allowTouch: true,
      allowMultiTouchZones: true,
    },
  };
}

export function generateUniqueLevelId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `lvl-${crypto.randomUUID()}`;
  }
  const randA = Math.random().toString(36).slice(2, 8);
  const randB = Math.random().toString(36).slice(2, 8);
  return `lvl-${Date.now().toString(36)}-${randA}${randB}`;
}

export function createEmptyLevelDocument(options: {
  levelId?: string;
  levelName?: string;
  authorId?: string;
  authorName?: string;
  environmentTheme?: EnvironmentTheme;
  difficulty?: DifficultyLevel;
  bpm?: number;
  durationSec?: number;
  songTitle?: string;
  songArtist?: string;
  songId?: string;
} = {}): BeatflowLevelDocument {
  const nowIso = new Date().toISOString();
  const id = options.levelId || generateUniqueLevelId();
  const groups = GroupManager.ensureDefaultGroup([]);

  return {
    schemaVersion: CURRENT_BFN_SCHEMA_VERSION,
    levelId: id,
    authorId: options.authorId || 'local-creator',
    authorName: options.authorName || 'Creador Local',
    levelName: options.levelName || 'Nuevo Nivel BeatFlow',
    description: 'Nivel de casillas creado con BeatFlow Creator.',
    difficulty: options.difficulty || 'normal',
    creationDate: nowIso,
    updatedDate: nowIso,
    version: 1,
    requiredGameVersion: REQUIRED_GAME_VERSION,
    assetReferences: [],
    environmentTheme: resolveSafeEnvironmentTheme(options.environmentTheme, 'cyberpunk'),
    audio: {
      songId: options.songId,
      title: options.songTitle || 'Pista Personalizada',
      artist: options.songArtist || 'XanderAI Games',
      durationSec: Math.max(15, options.durationSec ?? 60),
      bpm: Math.max(40, Math.min(260, options.bpm ?? 124)),
      offsetMs: 0,
      palette: {
        primary: '#22d3ee',
        secondary: '#ec4899',
        accent: '#6366f1',
      },
      rights: {
        authorizationType: 'original_author',
        licenseName: 'Original / Uso Personal Local',
        rightsHolder: options.authorName || 'Creador Local',
        allowRemixAndLevelUse: true,
      },
    },
    gameplayRules: createDefaultGameplayRules('classic_lanes', 4),
    camera: {
      baseFov: 56,
      baseHeight: 3.3,
      baseDistance: 5.4,
      followPlayer: true,
      allowCameraTriggers: true,
    },
    effects: {
      bloomEnabled: true,
      bloomIntensity: 0.45,
      chromaticStrength: 0.35,
      reactiveLightingEnabled: true,
      kickIntensity: 1.0,
      snareFlash: 0.65,
      hihatSparkle: 0.55,
      attackMs: 15,
      releaseMs: 220,
    },
    groups,
    objects: [],
    timelineKeyframes: [],
    markers: [
      {
        id: 'm-start',
        timeSec: 0,
        label: 'Inicio',
        color: '#22d3ee',
        kind: 'section',
      },
    ],
    variables: {
      hits: 0,
      phase: 0,
    },
    viewSettings: createDefaultViewSettings(),
  };
}

/**
 * Migrates v1/v2 `.bfn` documents cleanly to v3 schema without losing notes,
 * triggers, metadata, or legacy objects (readable compatibility preserved).
 */
export function migrateLevelDocument(raw: Record<string, unknown>): BeatflowLevelDocument {
  const sanitized = sanitizePlainValue(raw);
  const base = createEmptyLevelDocument({
    levelId: typeof sanitized.levelId === 'string' ? sanitized.levelId : undefined,
    levelName: typeof sanitized.levelName === 'string' ? sanitized.levelName : undefined,
    authorId: typeof sanitized.authorId === 'string' ? sanitized.authorId : undefined,
    authorName: typeof sanitized.authorName === 'string' ? sanitized.authorName : undefined,
  });

  const srcSchema = Number(sanitized.schemaVersion ?? 1);
  const rawObjects = Array.isArray(sanitized.objects) ? (sanitized.objects as CreatorObject[]) : [];
  const rawGroups = Array.isArray(sanitized.groups) ? (sanitized.groups as CreatorGroup[]) : [];

  const merged: BeatflowLevelDocument = {
    ...base,
    ...(sanitized as Partial<BeatflowLevelDocument>),
    environmentTheme: resolveSafeEnvironmentTheme(sanitized.environmentTheme, base.environmentTheme),
    schemaVersion: CURRENT_BFN_SCHEMA_VERSION,
    requiredGameVersion: REQUIRED_GAME_VERSION,
    groups: GroupManager.ensureDefaultGroup(rawGroups),
    objects: rawObjects.map((rawObj) => {
      const o = rawObj as CreatorObject & {
        type: string;
        noteData?: CreatorObject['noteData'] & { kind?: string; flickDirection?: unknown };
      };
      const shape = o.material?.shape || 'square';
      const maxLane = Math.max(3, ((sanitized.gameplayRules as Partial<CustomGameplayRules> | undefined)?.laneCount ?? 4) - 1);
      const isLegacyFlick =
        String(o.type) === 'note_flick' || String(o.noteData?.kind) === 'flick';
      const migratedType: CreatorObject['type'] = isLegacyFlick ? 'note_tap' : rawObj.type;

      let noteData: CreatorObject['noteData'] = undefined;
      if (o.noteData) {
        const { flickDirection: _removedFlick, ...restNote } = o.noteData;
        const nextKind = isLegacyFlick
          ? 'tap'
          : restNote.kind === 'hold' || restNote.kind === 'slide'
            ? restNote.kind
            : 'tap';
        const baseLane = Math.max(0, Math.min(maxLane, Math.round(restNote.lane ?? o.lane ?? 0)));
        const durSec =
          nextKind === 'hold' || nextKind === 'slide'
            ? Math.max(0.15, Number(restNote.durationSec || 0.85))
            : 0;
        let slideWaypoints = Array.isArray(restNote.slideWaypoints)
          ? restNote.slideWaypoints
              .map((wp) => ({
                timeOffset: Math.max(0, Math.min(durSec, Number(wp.timeOffset) || 0)),
                lane: Math.max(0, Math.min(maxLane, Math.round(Number(wp.lane) || 0))),
              }))
              .sort((a, b) => a.timeOffset - b.timeOffset)
          : undefined;
        let slideTargetLane =
          typeof restNote.slideTargetLane === 'number'
            ? Math.max(0, Math.min(maxLane, Math.round(restNote.slideTargetLane)))
            : undefined;
        if (nextKind === 'slide') {
          if (!slideWaypoints || slideWaypoints.length < 2) {
            const endL =
              slideTargetLane !== undefined
                ? slideTargetLane
                : baseLane < maxLane
                  ? baseLane + 1
                  : Math.max(0, baseLane - 1);
            slideWaypoints = [
              { timeOffset: 0, lane: baseLane },
              { timeOffset: durSec, lane: endL },
            ];
          } else {
            slideWaypoints[0] = { timeOffset: 0, lane: baseLane };
            slideWaypoints[slideWaypoints.length - 1] = {
              ...slideWaypoints[slideWaypoints.length - 1],
              timeOffset: durSec,
            };
          }
          slideTargetLane = slideWaypoints[slideWaypoints.length - 1].lane;
        }
        noteData = {
          ...restNote,
          lane: baseLane,
          kind: nextKind,
          durationSec: durSec,
          slideTargetLane,
          slideWaypoints,
          casillaShape:
            restNote.casillaShape ??
            concreteShapeToCasillaShape(shape, nextKind),
        };
      }

      const trigger =
        o.trigger?.type === 'background' && o.trigger.params.theme
          ? {
              ...o.trigger,
              params: {
                ...o.trigger.params,
                theme: resolveSafeEnvironmentTheme(o.trigger.params.theme, 'cyberpunk'),
              },
            }
          : o.trigger;
      return {
        ...o,
        type: migratedType as CreatorObject['type'],
        trigger,
        groupIds: Array.isArray(o.groupIds) && o.groupIds.length > 0 ? o.groupIds : [1],
        material: {
          color: o.material?.color || '#22d3ee',
          emissive: o.material?.emissive || o.material?.color || '#22d3ee',
          secondaryColor: o.material?.secondaryColor || '#ec4899',
          colorComboMode: o.material?.colorComboMode || 'solid',
          opacity: typeof o.material?.opacity === 'number' ? o.material.opacity : 1,
          emission: typeof o.material?.emission === 'number' ? o.material.emission : 0.85,
          glowIntensity: typeof o.material?.glowIntensity === 'number' ? o.material.glowIntensity : 0.9,
          blendMode: o.material?.blendMode || 'normal',
          shape,
          hitExplosion:
            o.material?.hitExplosion ||
            (migratedType === 'note_hold' || migratedType === 'note_slide'
              ? 'neon_flame'
              : noteData
                ? 'shockwave'
                : 'none'),
        },
        noteData,
      };
    }),
    timelineKeyframes: Array.isArray(sanitized.timelineKeyframes)
      ? (sanitized.timelineKeyframes as BeatflowLevelDocument['timelineKeyframes'])
      : [],
    markers:
      Array.isArray(sanitized.markers) && sanitized.markers.length > 0
        ? (sanitized.markers as BeatflowLevelDocument['markers'])
        : base.markers,
    variables:
      sanitized.variables && typeof sanitized.variables === 'object'
        ? (sanitized.variables as Record<string, number>)
        : base.variables,
    gameplayRules: {
      ...base.gameplayRules,
      ...((sanitized.gameplayRules as Partial<CustomGameplayRules> | undefined) ?? {}),
    },
    camera: {
      ...base.camera,
      ...((sanitized.camera as Partial<BeatflowLevelDocument['camera']> | undefined) ?? {}),
    },
    effects: {
      ...base.effects,
      ...((sanitized.effects as Partial<BeatflowLevelDocument['effects']> | undefined) ?? {}),
    },
    audio: {
      ...base.audio,
      ...((sanitized.audio as Partial<BeatflowLevelDocument['audio']> | undefined) ?? {}),
      rights: {
        ...base.audio.rights,
        ...(((sanitized.audio as Partial<BeatflowLevelDocument['audio']> | undefined)?.rights) ?? {}),
      },
    },
    viewSettings: {
      ...createDefaultViewSettings(),
      ...((sanitized.viewSettings as Partial<ViewLayerVisibility> | undefined) ?? {}),
    },
  };

  if (srcSchema < CURRENT_BFN_SCHEMA_VERSION) {
    merged.version = Math.max(1, Number(merged.version || 1));
  }
  merged.assetReferences = collectAssetReferences(merged);
  return merged;
}

export function collectAssetReferences(doc: BeatflowLevelDocument): string[] {
  const refs = new Set<string>();
  refs.add(`env:${doc.environmentTheme}`);
  if (doc.audio.songId) refs.add(`song:${doc.audio.songId}`);
  for (const obj of doc.objects) {
    refs.add(`obj:${obj.type}`);
    if (obj.trigger?.type === 'background' && obj.trigger.params.theme) {
      refs.add(`env:${obj.trigger.params.theme}`);
    }
  }
  return Array.from(refs);
}

export function prepareLevelForSerialization(
  doc: BeatflowLevelDocument,
  options: { preserveUpdatedDate?: boolean } = {},
): BeatflowLevelDocument {
  const sanitized = sanitizePlainValue(structuredClone(doc));
  const migrated = migrateLevelDocument(sanitized as unknown as Record<string, unknown>);
  return {
    ...migrated,
    schemaVersion: CURRENT_BFN_SCHEMA_VERSION,
    requiredGameVersion: REQUIRED_GAME_VERSION,
    updatedDate: options.preserveUpdatedDate ? migrated.updatedDate : new Date().toISOString(),
    assetReferences: collectAssetReferences(migrated),
  };
}

export function serializeLevelDocumentJson(doc: BeatflowLevelDocument): string {
  return JSON.stringify(prepareLevelForSerialization(doc, { preserveUpdatedDate: true }), null, 2);
}

export interface DeserializeResult {
  ok: boolean;
  level?: BeatflowLevelDocument;
  error?: string;
}

export function deserializeLevelDocumentJson(jsonText: string): DeserializeResult {
  if (!jsonText || typeof jsonText !== 'string') {
    return { ok: false, error: 'El documento del nivel está vacío o es ilegible.' };
  }
  if (jsonText.length > 15_000_000) {
    return { ok: false, error: 'El documento del nivel excede el tamaño máximo permitido (15 MB).' };
  }
  try {
    const parsed = JSON.parse(jsonText) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Formato JSON del nivel inválido.' };
    }
    const record = parsed as Record<string, unknown>;
    if (!Array.isArray(record.objects)) {
      return { ok: false, error: 'El nivel no contiene una lista válida de objetos.' };
    }
    if (typeof record.levelName !== 'string' || !record.levelName.trim()) {
      return { ok: false, error: 'El nivel no contiene un nombre válido.' };
    }
    if (record.schemaVersion !== undefined && typeof record.schemaVersion !== 'number') {
      return { ok: false, error: 'Versión de esquema del nivel inválida.' };
    }
    const audioObj = record.audio as Record<string, unknown> | undefined;
    if (audioObj !== undefined) {
      if (typeof audioObj !== 'object' || audioObj === null || Array.isArray(audioObj)) {
        return { ok: false, error: 'Metadatos de audio del nivel inválidos.' };
      }
      if (
        audioObj.bpm !== undefined &&
        (typeof audioObj.bpm !== 'number' || !Number.isFinite(audioObj.bpm) || audioObj.bpm < 20 || audioObj.bpm > 400)
      ) {
        return { ok: false, error: 'El BPM del nivel es inválido.' };
      }
    }
    const migrated = migrateLevelDocument(record);
    return { ok: true, level: migrated };
  } catch {
    return { ok: false, error: 'Error de sintaxis JSON al leer el documento del nivel.' };
  }
}
