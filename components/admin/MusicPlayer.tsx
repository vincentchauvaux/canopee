"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Download,
  HardDriveDownload,
  ListMusic,
  Play,
  Repeat,
  Smartphone,
  Volume2,
} from "lucide-react";
import CustomPlaylistsPanel from "@/components/admin/CustomPlaylistsPanel";
import ImportedPlaylistsPanel from "@/components/admin/ImportedPlaylistsPanel";
import { useAudioPlayer } from "@/contexts/AudioPlayerContext";
import {
  downloadTrackToCache,
  isTrackCached,
  listCachedTrackSrcs,
} from "@/lib/audio-offline";
import { isIosDevice } from "@/lib/device";
import {
  formatDuration,
  getCategoryTotalDuration,
  getCategoryTracks,
  PLAYLIST_CATEGORIES,
  type PlaylistCategory,
} from "@/lib/yoga-playlist";

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

type PlayerTab = "library" | "mine" | "import";

export default function MusicPlayer() {
  const {
    playCategory,
    playTrack,
    currentTrack,
    category,
    status,
    loopPlaylist,
    setLoopPlaylist,
    keepScreenOn,
    setKeepScreenOn,
    currentTime,
    duration,
    volume,
    setVolume,
    isActive,
  } = useAudioPlayer();

  const [tab, setTab] = useState<PlayerTab>("library");
  const [selectedCategory, setSelectedCategory] = useState<PlaylistCategory>("zen");
  const [isIos, setIsIos] = useState(false);
  const [cachedSrcs, setCachedSrcs] = useState<string[]>([]);
  const [downloadSrc, setDownloadSrc] = useState<string | null>(null);
  const [downloadRatio, setDownloadRatio] = useState(0);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    setIsIos(isIosDevice());
    void listCachedTrackSrcs().then(setCachedSrcs);
  }, []);

  const tracks = useMemo(
    () => getCategoryTracks(selectedCategory),
    [selectedCategory],
  );

  const totalDuration = useMemo(
    () => getCategoryTotalDuration(selectedCategory),
    [selectedCategory],
  );

  const refreshCache = async () => {
    setCachedSrcs(await listCachedTrackSrcs());
  };

  const downloadTrack = async (src: string) => {
    setDownloadError(null);
    setDownloadSrc(src);
    setDownloadRatio(0);
    try {
      await downloadTrackToCache(src, setDownloadRatio);
      await refreshCache();
    } catch {
      setDownloadError("Téléchargement hors ligne impossible.");
    } finally {
      setDownloadSrc(null);
    }
  };

  const downloadCategory = async () => {
    for (const track of tracks) {
      if (await isTrackCached(track.src)) continue;
      await downloadTrack(track.src);
    }
  };

  return (
    <div className="rounded-2xl border border-primary/10 bg-white p-6 shadow-canopee-soft sm:p-8">
      <div className="mb-6">
        <h2 className="font-serif text-2xl font-bold text-text-dark">Musique zen</h2>
        <p className="text-sm text-text-dark/60">
          Pour un cours, télécharge les morceaux et active le mode cours. Android
          coupe souvent le son si le réseau faiblit ou si le navigateur passe en arrière-plan.
        </p>
      </div>

      <div className="mb-5 grid grid-cols-3 gap-2">
        {(
          [
            ["library", "Bibliothèque"],
            ["mine", "Mes playlists"],
            ["import", "YouTube / Spotify"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-xl border px-2 py-2 text-sm ${
              tab === id
                ? "border-primary bg-primary/10 text-text-dark"
                : "border-primary/10 text-text-dark/70"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mb-5 space-y-3 rounded-xl border border-primary/10 bg-accent/20 px-4 py-3">
        <label className="flex items-start gap-2 text-sm text-text-dark">
          <input
            type="checkbox"
            checked={keepScreenOn}
            onChange={(event) => setKeepScreenOn(event.target.checked)}
            className="mt-1 accent-primary"
          />
          <span>
            <span className="font-medium">Mode cours</span>
            <span className="block text-xs text-text-dark/60">
              Garde l&apos;écran allumé pendant la lecture, pour limiter les coupures Android.
            </span>
          </span>
        </label>
        <p className="flex items-start gap-2 text-xs text-text-dark/60">
          <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          Tu peux aussi enregistrer un MP3 sur le téléphone et le lire dans
          l&apos;application Musique / Fichiers : c&apos;est le plus fiable écran éteint.
        </p>
      </div>

      {tab === "mine" && <CustomPlaylistsPanel />}
      {tab === "import" && <ImportedPlaylistsPanel />}

      {tab === "library" && (
        <>
          <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {PLAYLIST_CATEGORIES.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedCategory(item.id)}
                className={`rounded-xl border px-3 py-3 text-left transition-colors ${
                  selectedCategory === item.id
                    ? "border-primary bg-primary/10"
                    : "border-primary/10 bg-accent/20 hover:bg-accent/40"
                }`}
              >
                <p className="font-medium text-text-dark">{item.label}</p>
                <p className="text-xs text-text-dark/60">{item.description}</p>
              </button>
            ))}
          </div>

          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-accent/30 px-4 py-3">
            <div>
              <p className="text-sm font-medium text-text-dark">
                Durée totale : {formatDuration(totalDuration)}
              </p>
              <p className="text-xs text-text-dark/60">{tracks.length} pistes dans cette catégorie</p>
            </div>
            <label className="inline-flex items-center gap-2 text-sm text-text-dark/80">
              <input
                type="checkbox"
                checked={loopPlaylist}
                onChange={(event) => setLoopPlaylist(event.target.checked)}
                className="accent-primary"
              />
              <Repeat className="h-4 w-4 text-primary" />
              Boucle playlist
            </label>
          </div>

          <div className="mb-5 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => playCategory(selectedCategory)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-primary-light sm:w-auto"
            >
              <ListMusic className="h-4 w-4" />
              Lancer la playlist {PLAYLIST_CATEGORIES.find((c) => c.id === selectedCategory)?.label}
            </button>
            <button
              type="button"
              onClick={() => void downloadCategory()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-primary/20 px-5 py-3 text-sm font-medium text-primary sm:w-auto"
            >
              <HardDriveDownload className="h-4 w-4" />
              Garder cette catégorie hors ligne
            </button>
          </div>

          {downloadError && <p className="mb-3 text-sm text-red-700">{downloadError}</p>}

          {currentTrack && category === selectedCategory && (
            <div className="mb-4 rounded-xl border border-primary/15 bg-primary/5 px-4 py-3 text-sm text-text-dark">
              <p className="font-medium">En lecture : {currentTrack.title}</p>
              <p className="text-text-dark/60">
                {status === "playing" ? "Lecture" : "Pause"} · {formatTime(currentTime)} /{" "}
                {formatTime(duration)}
              </p>
            </div>
          )}

          {isActive && currentTrack && !isIos && (
            <div className="mb-4 rounded-xl border border-primary/10 bg-accent/20 px-4 py-3">
              <div className="flex items-center gap-2">
                <Volume2 className="h-4 w-4 shrink-0 text-primary" />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={volume}
                  onChange={(event) => setVolume(Number(event.target.value))}
                  className="w-full accent-primary"
                  aria-label="Volume"
                />
                <span className="w-8 shrink-0 text-right text-xs tabular-nums text-text-dark/60">
                  {Math.round(volume * 100)}%
                </span>
              </div>
            </div>
          )}

          <ul className="space-y-2">
            {tracks.map((track, index) => {
              const isCurrent = currentTrack?.id === track.id;
              const cached = cachedSrcs.includes(track.src);
              const downloading = downloadSrc === track.src;
              return (
                <li
                  key={track.id}
                  className={`rounded-xl border px-4 py-3 ${
                    isCurrent
                      ? "border-primary/30 bg-primary/5"
                      : "border-primary/8 bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-text-dark">
                        {index + 1}. {track.title}
                      </p>
                      <p className="truncate text-xs text-text-dark/60">
                        {track.artist} · {formatDuration(track.durationSeconds)}
                        {cached ? " · hors ligne" : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => playTrack(track.id)}
                      className="shrink-0 rounded-full border border-primary/20 p-2 text-primary transition-colors hover:bg-primary/10"
                      aria-label={`Lire ${track.title}`}
                    >
                      <Play className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={cached || downloading}
                      onClick={() => void downloadTrack(track.src)}
                      className="inline-flex items-center gap-1 rounded-full border border-primary/15 px-3 py-1 text-xs text-primary disabled:opacity-50"
                    >
                      <HardDriveDownload className="h-3.5 w-3.5" />
                      {cached
                        ? "Disponible hors ligne"
                        : downloading
                          ? `Téléchargement ${Math.round(downloadRatio * 100)} %`
                          : "Garder hors ligne"}
                    </button>
                    <a
                      href={track.src}
                      download
                      className="inline-flex items-center gap-1 rounded-full border border-primary/15 px-3 py-1 text-xs text-primary"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Enregistrer sur le téléphone
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
