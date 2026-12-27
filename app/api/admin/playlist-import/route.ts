import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/get-session";
import { parseExternalPlaylistUrl } from "@/lib/external-playlist";

export const dynamic = "force-dynamic";

async function fetchJson(url: string) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) return null;
  return response.json() as Promise<{ title?: string }>;
}

function parseYoutubeRss(xml: string) {
  const items: { id: string; title: string }[] = [];
  const entries = xml.split("<entry>").slice(1);
  for (const entry of entries) {
    const id = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1];
    const title = entry.match(/<title>([^<]+)<\/title>/)?.[1];
    if (id && title) {
      items.push({ id, title: decodeXml(title) });
    }
  }
  return items;
}

function decodeXml(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export async function POST(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session || session.user.role !== "admin") {
    return NextResponse.json({ error: "Non autorisé" }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as { url?: string } | null;
  const parsed = body?.url ? parseExternalPlaylistUrl(body.url) : null;
  if (!parsed) {
    return NextResponse.json(
      { error: "Collez un lien YouTube ou Spotify valide." },
      { status: 400 },
    );
  }

  const oembedUrl =
    parsed.source === "youtube"
      ? `https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.canonicalUrl)}&format=json`
      : `https://open.spotify.com/oembed?url=${encodeURIComponent(parsed.canonicalUrl)}`;

  const oembed = await fetchJson(oembedUrl);
  let items: { id: string; title: string }[] = [];

  if (parsed.source === "youtube" && parsed.kind === "playlist") {
    const rss = await fetch(
      `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(parsed.id)}`,
      { cache: "no-store" },
    );
    if (rss.ok) {
      items = parseYoutubeRss(await rss.text());
    }
  } else if (parsed.source === "youtube") {
    items = [{ id: parsed.id, title: oembed?.title || "Vidéo YouTube" }];
  }

  return NextResponse.json({
    source: parsed.source,
    kind: parsed.kind,
    title: oembed?.title || (parsed.source === "youtube" ? "Playlist YouTube" : "Playlist Spotify"),
    url: parsed.canonicalUrl,
    items,
  });
}
