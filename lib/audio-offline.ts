const CACHE_NAME = "canopee-audio-v1";

export function canUseOfflineCache() {
  return typeof window !== "undefined" && "caches" in window;
}

export async function isTrackCached(src: string) {
  if (!canUseOfflineCache() || !src.startsWith("/audio/")) return false;
  const cache = await caches.open(CACHE_NAME);
  return Boolean(await cache.match(src));
}

export async function listCachedTrackSrcs() {
  if (!canUseOfflineCache()) return [] as string[];
  const cache = await caches.open(CACHE_NAME);
  const keys = await cache.keys();
  return keys
    .map((request) => new URL(request.url).pathname)
    .filter((pathname) => pathname.startsWith("/audio/"));
}

const cachingInFlight = new Map<string, Promise<void>>();

export function cacheTrackInBackground(src: string) {
  if (!src.startsWith("/audio/")) return;
  if (cachingInFlight.has(src)) return;

  const task = downloadTrackToCache(src)
    .catch(() => {
      // La lecture en streaming continue même si le cache échoue.
    })
    .finally(() => {
      cachingInFlight.delete(src);
    });

  cachingInFlight.set(src, task);
}

export async function downloadTrackToCache(
  src: string,
  onProgress?: (ratio: number) => void,
) {
  if (!canUseOfflineCache()) {
    throw new Error("Ce navigateur ne permet pas le stockage hors ligne.");
  }
  if (!src.startsWith("/audio/")) {
    throw new Error("Seuls les morceaux du site peuvent être gardés hors ligne.");
  }

  if (navigator.storage?.persist) {
    try {
      await navigator.storage.persist();
    } catch {
      // Le navigateur peut refuser ; le cache reste utilisable.
    }
  }

  const cache = await caches.open(CACHE_NAME);
  if (await cache.match(src)) {
    onProgress?.(1);
    return;
  }

  const response = await fetch(src);
  if (!response.ok) {
    throw new Error("Téléchargement impossible.");
  }

  const total = Number(response.headers.get("content-length") || 0);
  if (!response.body || !total) {
    await cache.put(src, response);
    onProgress?.(1);
    return;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.length;
      onProgress?.(Math.min(received / total, 1));
    }
  }

  const blob = new Blob(chunks as BlobPart[], { type: "audio/mpeg" });
  await cache.put(
    src,
    new Response(blob, {
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(blob.size),
      },
    }),
  );
  onProgress?.(1);
}

export async function removeCachedTrack(src: string) {
  if (!canUseOfflineCache()) return;
  const cache = await caches.open(CACHE_NAME);
  await cache.delete(src);
}

export async function resolveCachedPlaybackUrl(src: string) {
  if (!canUseOfflineCache() || !src.startsWith("/audio/")) {
    return { url: src, revoke: false };
  }

  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(src);
  if (!cached) return { url: src, revoke: false };

  const blob = await cached.blob();
  return { url: URL.createObjectURL(blob), revoke: true };
}
