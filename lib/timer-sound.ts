/** Alarme du minuteur : vibration max (Android) ou WAV vibreur (iPhone / sans API). */

export const TIMER_VIBRATOR_WAV = "/audio/timer-vibrator.wav";

/**
 * Rafales quasi continues. L'API Vibration ne règle pas l'amplitude —
 * seulement la durée. On enchaîne de longues impulsions avec une micro-pause.
 */
const MAX_VIBRATE_PATTERN = [10000, 20, 10000, 20, 10000] as const;

let sharedAudioContext: AudioContext | null = null;
let alertActive = false;
let vibrateIntervalId: number | null = null;
let vibratorAudio: HTMLAudioElement | null = null;
let wavUnlocked = false;

function patternDurationMs(pattern: readonly number[]) {
  return pattern.reduce((sum, value) => sum + value, 0);
}

function getAudioContextClass() {
  if (typeof window === "undefined") return null;
  return (
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ??
    null
  );
}

function getOrCreateAudioContext() {
  const AudioCtx = getAudioContextClass();
  if (!AudioCtx) return null;

  if (!sharedAudioContext || sharedAudioContext.state === "closed") {
    sharedAudioContext = new AudioCtx();
  }

  return sharedAudioContext;
}

async function resumeContext(ctx: AudioContext) {
  if (ctx.state === "running" || ctx.state === "closed") return;
  try {
    await ctx.resume();
  } catch {
    // Autoplay policy : reprise impossible sans geste utilisateur récent
  }
}

async function ensureRunningAudioContext() {
  let ctx = getOrCreateAudioContext();
  if (!ctx) return null;

  await resumeContext(ctx);

  if (ctx.state !== "running") {
    const AudioCtx = getAudioContextClass();
    if (!AudioCtx) return null;
    ctx = new AudioCtx();
    sharedAudioContext = ctx;
    await resumeContext(ctx);
  }

  return ctx.state === "running" ? ctx : null;
}

/** iPhone : le WAV doit passer même si le commutateur silencieux est activé. */
function enablePlaybackSession() {
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  if (nav.audioSession) {
    nav.audioSession.type = "playback";
  }
}

function getVibratorAudio() {
  if (typeof window === "undefined") return null;
  if (!vibratorAudio) {
    vibratorAudio = new Audio(TIMER_VIBRATOR_WAV);
    vibratorAudio.loop = true;
    vibratorAudio.preload = "auto";
    vibratorAudio.setAttribute("playsinline", "true");
    vibratorAudio.volume = 1;
  }
  return vibratorAudio;
}

export function canUseVibration() {
  return typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
}

export function isTimerAlertActive() {
  return alertActive;
}

/** Débloque l'audio sur un geste utilisateur (Démarrer / presets). */
export async function unlockTimerAudio() {
  if (typeof window === "undefined") return;

  enablePlaybackSession();
  await ensureRunningAudioContext();

  const audio = getVibratorAudio();
  if (!audio || wavUnlocked) return;

  try {
    audio.muted = true;
    await audio.play();
    audio.pause();
    audio.currentTime = 0;
    audio.muted = false;
    wavUnlocked = true;
  } catch {
    audio.muted = false;
  }
}

export function stopTimerAlert() {
  alertActive = false;

  if (vibrateIntervalId !== null) {
    window.clearInterval(vibrateIntervalId);
    vibrateIntervalId = null;
  }

  if (canUseVibration()) {
    navigator.vibrate(0);
  }

  if (vibratorAudio) {
    vibratorAudio.pause();
    vibratorAudio.currentTime = 0;
  }
}

export function playTimerEndAlert() {
  stopTimerAlert();
  alertActive = true;
  enablePlaybackSession();

  if (canUseVibration()) {
    startMaxVibration();
    return;
  }

  void startVibratorWav();
}

function startMaxVibration() {
  if (!canUseVibration()) return;

  const run = () => {
    if (!alertActive || !canUseVibration()) return;
    navigator.vibrate([...MAX_VIBRATE_PATTERN]);
  };

  run();
  const period = patternDurationMs(MAX_VIBRATE_PATTERN) + 20;
  vibrateIntervalId = window.setInterval(run, period);
}

async function startVibratorWav() {
  const audio = getVibratorAudio();
  if (!audio || !alertActive) return;

  audio.muted = false;
  audio.volume = 1;
  audio.loop = true;

  try {
    await audio.play();
  } catch {
    await ensureRunningAudioContext();
    if (!alertActive) return;
    try {
      await audio.play();
    } catch {
      // Lecture bloquée : l'UI Stop reste disponible
    }
  }
}
