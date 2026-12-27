export type ExternalPlaylistSource = "youtube" | "spotify";

export interface ParsedExternalPlaylist {
  source: ExternalPlaylistSource;
  kind: "playlist" | "video" | "track";
  id: string;
  canonicalUrl: string;
}

function youtubeIdFromUrl(url: URL) {
  if (url.hostname === "youtu.be") {
    const id = url.pathname.replace("/", "").trim();
    return id || null;
  }

  const list = url.searchParams.get("list");
  if (list) return { kind: "playlist" as const, id: list };

  const video = url.searchParams.get("v");
  if (video) return { kind: "video" as const, id: video };

  const embed = url.pathname.match(/\/(embed|shorts)\/([^/?]+)/);
  if (embed?.[2]) return { kind: "video" as const, id: embed[2] };

  return null;
}

export function parseExternalPlaylistUrl(raw: string): ParsedExternalPlaylist | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\./, "");

  if (host === "youtu.be" || host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
    const parsed = youtubeIdFromUrl(url);
    if (!parsed) return null;
    if (typeof parsed === "string") {
      return {
        source: "youtube",
        kind: "video",
        id: parsed,
        canonicalUrl: `https://www.youtube.com/watch?v=${parsed}`,
      };
    }
    return {
      source: "youtube",
      kind: parsed.kind,
      id: parsed.id,
      canonicalUrl:
        parsed.kind === "playlist"
          ? `https://www.youtube.com/playlist?list=${parsed.id}`
          : `https://www.youtube.com/watch?v=${parsed.id}`,
    };
  }

  if (host === "open.spotify.com") {
    const match = url.pathname.match(/^\/(playlist|album|track)\/([A-Za-z0-9]+)/);
    if (!match) return null;
    const kind = match[1] === "track" ? "track" : "playlist";
    return {
      source: "spotify",
      kind,
      id: match[2],
      canonicalUrl: `https://open.spotify.com/${match[1]}/${match[2]}`,
    };
  }

  return null;
}
