"use client";

import { useEffect, useState } from "react";
import { ExternalLink, Link2, Trash2 } from "lucide-react";
import {
  loadImportedPlaylists,
  saveImportedPlaylists,
  type ImportedPlaylist,
} from "@/lib/custom-playlists";

export default function ImportedPlaylistsPanel() {
  const [url, setUrl] = useState("");
  const [playlists, setPlaylists] = useState<ImportedPlaylist[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPlaylists(loadImportedPlaylists());
  }, []);

  const persist = (next: ImportedPlaylist[]) => {
    setPlaylists(next);
    saveImportedPlaylists(next);
  };

  const importPlaylist = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/playlist-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ url }),
      });
      const data = (await response.json()) as {
        error?: string;
        source?: "youtube" | "spotify";
        title?: string;
        url?: string;
        items?: { id: string; title: string }[];
      };
      if (!response.ok || !data.source || !data.url || !data.title) {
        setError(data.error || "Import impossible.");
        return;
      }
      const imported: ImportedPlaylist = {
        id: `${data.source}-${Date.now()}`,
        source: data.source,
        title: data.title,
        url: data.url,
        items: data.items ?? [],
        createdAt: Date.now(),
      };
      persist([imported, ...playlists.filter((playlist) => playlist.url !== imported.url)]);
      setUrl("");
    } catch {
      setError("Import impossible pour le moment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-text-dark/70">
        Colle un lien YouTube ou Spotify. Pour un cours, ouvre-le ensuite dans
        l&apos;application YouTube ou Spotify : elles continuent même si l&apos;écran
        s&apos;éteint. Le navigateur, lui, coupe souvent ces lecteurs.
      </p>

      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="url"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://youtube.com/playlist?list=… ou Spotify"
          className="flex-1 rounded-xl border border-primary/15 px-3 py-2 text-sm text-text-dark"
        />
        <button
          type="button"
          disabled={busy || !url.trim()}
          onClick={() => void importPlaylist()}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          <Link2 className="h-4 w-4" />
          Importer
        </button>
      </div>

      {error && <p className="text-sm text-red-700">{error}</p>}

      <ul className="space-y-3">
        {playlists.map((playlist) => (
          <li
            key={playlist.id}
            className="rounded-xl border border-primary/10 bg-accent/20 p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-medium text-text-dark">{playlist.title}</p>
                <p className="text-xs uppercase tracking-wide text-text-dark/50">
                  {playlist.source === "youtube" ? "YouTube" : "Spotify"}
                  {playlist.items.length > 0 ? ` · ${playlist.items.length} titres` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => persist(playlists.filter((item) => item.id !== playlist.id))}
                className="text-text-dark/50 hover:text-primary"
                aria-label="Retirer la playlist importée"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>

            {playlist.items.length > 0 && (
              <ol className="mt-3 max-h-32 space-y-1 overflow-auto text-xs text-text-dark/70">
                {playlist.items.map((item, index) => (
                  <li key={item.id} className="truncate">
                    {index + 1}. {item.title}
                  </li>
                ))}
              </ol>
            )}

            <a
              href={playlist.url}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-white"
            >
              <ExternalLink className="h-4 w-4" />
              Ouvrir dans {playlist.source === "youtube" ? "YouTube" : "Spotify"}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
