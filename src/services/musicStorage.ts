import {
  cleanTrackNameFromFilename,
  downscaleCoverArtDataUrl,
  extractPaletteFromCoverArt,
  parseMp3Id3Tags,
} from './id3Parser';
import type { MusicProfile, SongMetadata, SongPalette } from '../types/game';

const DB_NAME = 'BeatflowHopLibraryDB';
const DB_VERSION = 1;
const STORE_META = 'songs_meta';
const STORE_BLOBS = 'songs_blobs';

interface StoredBlobRecord {
  id: string;
  blob: Blob;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_BLOBS)) {
          db.createObjectStore(STORE_BLOBS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        db.onclose = () => {
          dbPromise = null;
        };
        resolve(db);
      };
      req.onblocked = () => {
        dbPromise = null;
      };
      req.onerror = () => {
        dbPromise = null;
        reject(req.error ?? new Error('No se pudo abrir IndexedDB'));
      };
    });
  }
  return dbPromise;
}

export async function getAllSongs(): Promise<SongMetadata[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const store = tx.objectStore(STORE_META);
    const req = store.getAll();
    req.onsuccess = () => {
      const list = (req.result as SongMetadata[]) ?? [];
      list.sort((a, b) => b.addedAt - a.addedAt);
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getSongBlob(songId: string): Promise<Blob | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readonly');
    const req = tx.objectStore(STORE_BLOBS).get(songId);
    req.onsuccess = () => {
      const rec = req.result as StoredBlobRecord | undefined;
      resolve(rec?.blob ?? null);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getSongMetadataById(songId: string): Promise<SongMetadata | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const req = tx.objectStore(STORE_META).get(songId);
    req.onsuccess = () => {
      resolve((req.result as SongMetadata | undefined) ?? null);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getSongPackageData(
  songId: string,
): Promise<{ blob: Blob; metadata: SongMetadata | null } | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_BLOBS], 'readonly');
    const metaReq = tx.objectStore(STORE_META).get(songId);
    const blobReq = tx.objectStore(STORE_BLOBS).get(songId);
    let meta: SongMetadata | null = null;
    let blob: Blob | null = null;
    metaReq.onsuccess = () => {
      meta = (metaReq.result as SongMetadata | undefined) ?? null;
    };
    blobReq.onsuccess = () => {
      blob = (blobReq.result as StoredBlobRecord | undefined)?.blob ?? null;
    };
    tx.oncomplete = () => {
      if (!blob) {
        resolve(null);
        return;
      }
      resolve({ blob, metadata: meta });
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function updateSongMetadata(
  songId: string,
  patch: Partial<SongMetadata>,
): Promise<SongMetadata | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    const store = tx.objectStore(STORE_META);
    const getReq = store.get(songId);
    getReq.onsuccess = () => {
      const existing = getReq.result as SongMetadata | undefined;
      if (!existing) {
        resolve(null);
        return;
      }
      const updated: SongMetadata = { ...existing, ...patch };
      store.put(updated);
      tx.oncomplete = () => resolve(updated);
    };
    getReq.onerror = () => reject(getReq.error);
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveSongProfile(songId: string, profile: MusicProfile): Promise<void> {
  await updateSongMetadata(songId, { profile });
}

export async function toggleSongFavorite(songId: string): Promise<boolean> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    const store = tx.objectStore(STORE_META);
    const getReq = store.get(songId);
    let nextFav = false;
    getReq.onsuccess = () => {
      const existing = getReq.result as SongMetadata | undefined;
      if (!existing) {
        resolve(false);
        return;
      }
      nextFav = !existing.isFavorite;
      store.put({ ...existing, isFavorite: nextFav });
    };
    tx.oncomplete = () => resolve(nextFav);
    tx.onerror = () => reject(tx.error);
  });
}

export async function removeSongFromLibrary(songId: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_META).delete(songId);
    tx.objectStore(STORE_BLOBS).delete(songId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function measureAudioDuration(blob: Blob): Promise<number> {
  if (typeof Audio === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return 0;
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio();
    audio.preload = 'metadata';
    const cleanup = () => {
      URL.revokeObjectURL(url);
    };
    audio.onloadedmetadata = () => {
      const d = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
      cleanup();
      resolve(d);
    };
    audio.onerror = () => {
      cleanup();
      resolve(0);
    };
    audio.src = url;
  });
}

async function createContentSongId(bytes: ArrayBuffer, fileName: string): Promise<string> {
  const sizeStr = bytes.byteLength.toString(36);
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    try {
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const arr = new Uint8Array(digest);
      let hex = '';
      for (let i = 0; i < 12; i++) {
        hex += arr[i].toString(16).padStart(2, '0');
      }
      return `song_${hex}_${sizeStr}`;
    } catch {
      // Fallback below
    }
  }
  const view = new Uint8Array(bytes);
  let hash = 2166136261;
  const step = Math.max(1, Math.floor(view.length / 4096));
  for (let i = 0; i < view.length; i += step) {
    hash ^= view[i];
    hash = Math.imul(hash, 16777619);
  }
  for (let i = 0; i < fileName.length; i++) {
    hash ^= fileName.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `song_${(hash >>> 0).toString(36)}_${sizeStr}`;
}

export async function importAudioBlobToLibrary(params: {
  blob: Blob;
  fileName: string;
  mimeType?: string;
  title?: string;
  artist?: string;
  album?: string;
  durationSec?: number;
  palette?: SongPalette;
}): Promise<SongMetadata> {
  const arrayBuffer = await params.blob.arrayBuffer();
  const id = await createContentSongId(arrayBuffer, params.fileName);

  const existingMeta = await getSongMetadataById(id);
  const existingBlob = existingMeta ? await getSongBlob(id) : null;
  if (existingMeta && existingBlob && existingBlob.size === params.blob.size) {
    return existingMeta;
  }

  // Backward-compatible lookup for legacy file-signature song IDs so ZIP imports don't duplicate
  const allSongs = await getAllSongs();
  const candidates = allSongs.filter(
    (s) => s.fileSize === params.blob.size && s.fileName === params.fileName,
  );
  for (const candidate of candidates) {
    const candidateBlob = await getSongBlob(candidate.id);
    if (!candidateBlob) continue;
    const candidateBuf = await candidateBlob.arrayBuffer();
    const candidateContentId = await createContentSongId(candidateBuf, candidate.fileName);
    if (candidateContentId === id) {
      return candidate;
    }
  }

  const mime = params.mimeType || params.blob.type || 'audio/mpeg';
  const storedBlob = new Blob([arrayBuffer], { type: mime });
  const id3 = parseMp3Id3Tags(arrayBuffer);
  const compactCoverArt = await downscaleCoverArtDataUrl(id3.coverArtDataUrl, 256, 0.82);
  const fallback = cleanTrackNameFromFilename(params.fileName);
  const measured = await measureAudioDuration(storedBlob);
  const duration = measured > 0 ? measured : Math.max(0, params.durationSec ?? 0);
  const palette =
    params.palette ??
    (await extractPaletteFromCoverArt(compactCoverArt ?? id3.coverArtDataUrl));

  const metadata: SongMetadata = {
    id,
    title: params.title?.trim() || id3.title || fallback.title,
    artist: params.artist?.trim() || id3.artist || fallback.artist,
    album: params.album?.trim() || id3.album || '',
    fileName: params.fileName,
    fileSize: storedBlob.size,
    duration,
    coverArtDataUrl: compactCoverArt,
    palette,
    addedAt: Date.now(),
    isFavorite: false,
  };

  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_META).put(metadata);
    tx.objectStore(STORE_BLOBS).put({ id, blob: storedBlob });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Error guardando audio en IndexedDB'));
  });

  return metadata;
}

/**
 * Legacy file-signature ID calculator preserved exclusively for backward-compatible
 * lookup of songs imported before unified content-hash IDs.
 */
function computeLegacyFileSongId(file: File): string {
  const base = `${file.name}_${file.size}_${file.lastModified}`;
  let hash = 2166136261;
  for (let i = 0; i < base.length; i++) {
    hash ^= base.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `song_${(hash >>> 0).toString(36)}_${file.size.toString(36)}`;
}

export async function importMp3Files(
  files: FileList | File[],
  onProgress?: (done: number, total: number, fileName: string) => void,
): Promise<{ imported: SongMetadata[]; skipped: string[] }> {
  const fileArr = Array.from(files);
  const existingSongs = await getAllSongs();
  const existingById = new Map(existingSongs.map((s) => [s.id, s]));

  const imported: SongMetadata[] = [];
  const skipped: string[] = [];

  for (let i = 0; i < fileArr.length; i++) {
    const file = fileArr[i];
    onProgress?.(i, fileArr.length, file.name);

    const isAudio =
      file.type.startsWith('audio/') ||
      /\.(mp3|mpeg|mpga|wav|ogg|m4a)$/i.test(file.name);

    if (!isAudio) {
      skipped.push(file.name);
      continue;
    }

    // Preserve any pre-existing record identified with the legacy file-signature ID
    const legacyId = computeLegacyFileSongId(file);
    const legacyExisting = existingById.get(legacyId);
    if (legacyExisting) {
      const legacyBlob = await getSongBlob(legacyId);
      if (legacyBlob && legacyBlob.size === file.size) {
        imported.push(legacyExisting);
        continue;
      }
    }

    try {
      const arrayBuffer = await file.arrayBuffer();
      const id = await createContentSongId(arrayBuffer, file.name);

      const contentExisting = existingById.get(id);
      if (contentExisting) {
        const existingBlob = await getSongBlob(id);
        if (existingBlob && existingBlob.size === file.size) {
          imported.push(contentExisting);
          continue;
        }
      }

      const id3 = parseMp3Id3Tags(arrayBuffer);
      const compactCoverArt = await downscaleCoverArtDataUrl(id3.coverArtDataUrl, 256, 0.82);
      const fallback = cleanTrackNameFromFilename(file.name);
      const duration = await measureAudioDuration(file);
      const palette = await extractPaletteFromCoverArt(compactCoverArt ?? id3.coverArtDataUrl);

      const metadata: SongMetadata = {
        id,
        title: id3.title || fallback.title,
        artist: id3.artist || fallback.artist,
        album: id3.album || '',
        fileName: file.name,
        fileSize: file.size,
        duration,
        coverArtDataUrl: compactCoverArt,
        palette,
        addedAt: Date.now() + i,
        isFavorite: false,
      };

      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE_META, STORE_BLOBS], 'readwrite');
        tx.objectStore(STORE_META).put(metadata);
        tx.objectStore(STORE_BLOBS).put({ id, blob: file });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Error guardando MP3 en IndexedDB'));
      });

      existingById.set(id, metadata);
      imported.push(metadata);
    } catch {
      skipped.push(file.name);
    }
  }

  onProgress?.(fileArr.length, fileArr.length, '');
  return { imported, skipped };
}
