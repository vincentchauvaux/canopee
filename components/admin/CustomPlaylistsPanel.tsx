"use client";

import { useEffect, useMemo, useState } from "react";
import { FolderPlus, Play, Plus, Trash2, Upload } from "lucide-react";
import { useAudioPlayer } from "@/contexts/AudioPlayerContext";
import {
  deleteLocalAudioFile,
  loadCustomPlaylists,
  readAudioDuration,
  resolveCustomPlaylistTracks,
  saveCustomPlaylists,
  saveLocalAudioFile,
  type CustomPlaylist,
} from "@/lib/custom-playlists";
import {
  formatDuration,
  YOGA_TRACKS,
  type YogaTrack,
} from "@/lib/yoga-playlist";

function newId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function CustomPlaylistsPanel() {
  const { playTracks, currentTrack } = useAudioPlayer();
  const [playlists, setPlaylists] = useState<CustomPlaylist[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [libraryTrackId, setLibraryTrackId] = useState(YOGA_TRACKS[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const stored = loadCustomPlaylists();
    setPlaylists(stored);
    setSelectedId(stored[0]?.id ?? null);
  }, []);

  const selected = useMemo(
    () => playlists.find((playlist) => playlist.id === selectedId) ?? null,
    [playlists, selectedId],
  );

  const persist = (next: CustomPlaylist[]) => {
    setPlaylists(next);
    saveCustomPlaylists(next);
  };

  const createPlaylist = () => {
    const name = newName.trim() || "Playlist cours";
    const playlist: CustomPlaylist = {
      id: newId("playlist"),
      name,
      items: [],
      createdAt: Date.now(),
    };
    persist([playlist, ...playlists]);
    setSelectedId(playlist.id);
    setNewName("");
  };

  const updateSelected = (updater: (playlist: CustomPlaylist) => CustomPlaylist) => {
    if (!selected) return;
    persist(playlists.map((playlist) => (playlist.id === selected.id ? updater(playlist) : playlist)));
  };

  const addLibraryTrack = () => {
    if (!selected || !libraryTrackId) return;
    if (selected.items.some((item) => item.kind === "library" && item.trackId === libraryTrackId)) {
      return;
    }
    updateSelected((playlist) => ({
      ...playlist,
      items: [...playlist.items, { kind: "library", trackId: libraryTrackId }],
    }));
  };

  const addLocalFiles = async (files: FileList | null) => {
    if (!selected || !files?.length) return;
    setBusy(true);
    setError(null);
    try {
      const nextItems = [...selected.items];
      for (const file of Array.from(files)) {
        const id = newId("local");
        const durationSeconds = Math.round(await readAudioDuration(file));
        await saveLocalAudioFile(id, file);
        nextItems.push({
          kind: "local",
          id,
          title: file.name.replace(/\.[^.]+$/, ""),
          durationSeconds,
        });
      }
      updateSelected((playlist) => ({ ...playlist, items: nextItems }));
    } catch {
      setError("Impossible d'ajouter ce fichier audio.");
    } finally {
      setBusy(false);
    }
  };

  const removeItem = async (index: number) => {
    if (!selected) return;
    const item = selected.items[index];
    if (item?.kind === "local") {
      await deleteLocalAudioFile(item.id);
    }
    updateSelected((playlist) => ({
      ...playlist,
      items: playlist.items.filter((_, itemIndex) => itemIndex !== index),
    }));
  };

  const deletePlaylist = async () => {
    if (!selected) return;
    for (const item of selected.items) {
      if (item.kind === "local") await deleteLocalAudioFile(item.id);
    }
    const next = playlists.filter((playlist) => playlist.id !== selected.id);
    persist(next);
    setSelectedId(next[0]?.id ?? null);
  };

  const playSelected = async (startIndex = 0) => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      const tracks = await resolveCustomPlaylistTracks(selected, YOGA_TRACKS);
      if (tracks.length === 0) {
        setError("Ajoute au moins un morceau à cette playlist.");
        return;
      }
      playTracks(tracks, startIndex, selected.name);
    } catch {
      setError("Lecture de la playlist impossible.");
    } finally {
      setBusy(false);
    }
  };

  const itemLabel = (item: CustomPlaylist["items"][number]) => {
    if (item.kind === "local") {
      return `${item.title} · ${formatDuration(item.durationSeconds)}`;
    }
    const track = YOGA_TRACKS.find((entry: YogaTrack) => entry.id === item.trackId);
    return track ? `${track.title}` : "Morceau introuvable";
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-text-dark/70">
        Crée une playlist pour le cours, avec les morceaux du site ou des fichiers du téléphone.
        Les playlists restent sur cet appareil.
      </p>

      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
          placeholder="Nom de la playlist"
          className="flex-1 rounded-xl border border-primary/15 px-3 py-2 text-sm text-text-dark"
        />
        <button
          type="button"
          onClick={createPlaylist}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-white"
        >
          <FolderPlus className="h-4 w-4" />
          Créer
        </button>
      </div>

      {playlists.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {playlists.map((playlist) => (
            <button
              key={playlist.id}
              type="button"
              onClick={() => setSelectedId(playlist.id)}
              className={`rounded-full border px-3 py-1.5 text-sm ${
                selectedId === playlist.id
                  ? "border-primary bg-primary/10 text-text-dark"
                  : "border-primary/15 text-text-dark/70"
              }`}
            >
              {playlist.name}
            </button>
          ))}
        </div>
      )}

      {selected && (
        <div className="space-y-4 rounded-xl border border-primary/10 bg-accent/20 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium text-text-dark">{selected.name}</p>
            <button
              type="button"
              onClick={() => void deletePlaylist()}
              className="inline-flex items-center gap-1 text-sm text-text-dark/60 hover:text-primary"
            >
              <Trash2 className="h-4 w-4" />
              Supprimer
            </button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <select
              value={libraryTrackId}
              onChange={(event) => setLibraryTrackId(event.target.value)}
              className="flex-1 rounded-xl border border-primary/15 bg-white px-3 py-2 text-sm"
            >
              {YOGA_TRACKS.map((track) => (
                <option key={track.id} value={track.id}>
                  {track.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={addLibraryTrack}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-primary/20 px-4 py-2 text-sm text-primary"
            >
              <Plus className="h-4 w-4" />
              Ajouter
            </button>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-primary/20 px-4 py-2 text-sm text-primary">
            <Upload className="h-4 w-4" />
            Ajouter des fichiers du téléphone
            <input
              type="file"
              accept="audio/*"
              multiple
              className="hidden"
              onChange={(event) => {
                void addLocalFiles(event.target.files);
                event.target.value = "";
              }}
            />
          </label>

          <button
            type="button"
            disabled={busy}
            onClick={() => void playSelected()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-medium text-white disabled:opacity-60 sm:w-auto"
          >
            <Play className="h-4 w-4" />
            Lancer cette playlist
          </button>

          {error && <p className="text-sm text-red-700">{error}</p>}

          <ul className="space-y-2">
            {selected.items.map((item, index) => (
              <li
                key={`${item.kind}-${item.kind === "library" ? item.trackId : item.id}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-primary/10 bg-white px-3 py-2"
              >
                <button
                  type="button"
                  onClick={() => void playSelected(index)}
                  className="min-w-0 truncate text-left text-sm text-text-dark"
                >
                  {index + 1}. {itemLabel(item)}
                  {currentTrack &&
                    ((item.kind === "library" && currentTrack.id === item.trackId) ||
                      (item.kind === "local" && currentTrack.id === item.id)) && (
                      <span className="ml-2 text-xs text-primary">en lecture</span>
                    )}
                </button>
                <button
                  type="button"
                  onClick={() => void removeItem(index)}
                  className="text-text-dark/50 hover:text-primary"
                  aria-label="Retirer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
