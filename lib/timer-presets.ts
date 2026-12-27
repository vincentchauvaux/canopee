const PRESETS_KEY_PREFIX = "canopee-timer-presets:";
const MAX_PRESETS = 12;

function storageKey(userId: string) {
  return `${PRESETS_KEY_PREFIX}${userId}`;
}

function normalizePresets(values: unknown): number[] {
  if (!Array.isArray(values)) return [];
  const unique = new Set<number>();
  for (const value of values) {
    const seconds = Number(value);
    if (!Number.isFinite(seconds)) continue;
    const rounded = Math.round(seconds);
    if (rounded < 60 || rounded > 60 * 60) continue;
    unique.add(rounded);
  }
  return Array.from(unique).sort((a, b) => a - b).slice(0, MAX_PRESETS);
}

export function loadTimerPresets(userId: string): number[] {
  if (typeof window === "undefined" || !userId) return [];
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return [];
    return normalizePresets(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveTimerPresets(userId: string, presets: number[]) {
  if (typeof window === "undefined" || !userId) return;
  window.localStorage.setItem(storageKey(userId), JSON.stringify(normalizePresets(presets)));
}

export function formatTimerPresetLabel(seconds: number) {
  if (seconds % 60 === 0) return `${seconds / 60} min`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}
