import type { YogaTrack } from "@/lib/yoga-playlist";

const PLAYLISTS_KEY = "canopee-custom-playlists";
const IMPORTED_KEY = "canopee-imported-playlists";
const DB_NAME = "canopee-local-audio";
const DB_STORE = "files";

export type CustomPlaylistItem =
  | { kind: "library"; trackId: string }
  | { kind: "local"; id: string; title: string; durationSeconds: number };

export interface CustomPlaylist {
  id: string;
  name: string;
  items: CustomPlaylistItem[];
  createdAt: number;
}

export interface ImportedPlaylist {
  id: string;
  source: "youtube" | "spotify";
  title: string;
  url: string;
  items: { id: string; title: string }[];
  createdAt: number;
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  window.localStorage.setItem(key, JSON.stringify(value));
}

export function loadCustomPlaylists(): CustomPlaylist[] {
  return readJson<CustomPlaylist[]>(PLAYLISTS_KEY, []);
}

export function saveCustomPlaylists(playlists: CustomPlaylist[]) {
  writeJson(PLAYLISTS_KEY, playlists);
}

export function loadImportedPlaylists(): ImportedPlaylist[] {
  return readJson<ImportedPlaylist[]>(IMPORTED_KEY, []);
}

export function saveImportedPlaylists(playlists: ImportedPlaylist[]) {
  writeJson(IMPORTED_KEY, playlists);
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DB_STORE)) {
        db.createObjectStore(DB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveLocalAudioFile(id: string, file: Blob) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DB_STORE, "readwrite");
    tx.objectStore(DB_STORE).put(file, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function getLocalAudioFile(id: string) {
  const db = await openDb();
  const blob = await new Promise<Blob | undefined>((resolve, reject) => {
    const tx = db.transaction(DB_STORE, "readonly");
    const request = tx.objectStore(DB_STORE).get(id);
    request.onsuccess = () => resolve(request.result as Blob | undefined);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return blob ?? null;
}

export async function deleteLocalAudioFile(id: string) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DB_STORE, "readwrite");
    tx.objectStore(DB_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export function readAudioDuration(file: Blob) {
  return new Promise<number>((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
      URL.revokeObjectURL(url);
      resolve(duration);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(0);
    };
    audio.src = url;
  });
}

export async function resolveCustomPlaylistTracks(
  playlist: CustomPlaylist,
  library: YogaTrack[],
) {
  const tracks: YogaTrack[] = [];

  for (const item of playlist.items) {
    if (item.kind === "library") {
      const track = library.find((entry) => entry.id === item.trackId);
      if (track) tracks.push(track);
      continue;
    }

    const blob = await getLocalAudioFile(item.id);
    if (!blob) continue;
    tracks.push({
      id: item.id,
      title: item.title,
      category: "zen",
      src: URL.createObjectURL(blob),
      durationSeconds: item.durationSeconds,
      artist: "Fichier du téléphone",
      license: "Fichier local",
    });
  }

  return tracks;
}
