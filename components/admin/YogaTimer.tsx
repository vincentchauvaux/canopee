"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { Heart, Minus, Pause, Play, Plus, RotateCcw, Square } from "lucide-react";
import {
  playTimerEndAlert,
  stopTimerAlert,
  unlockTimerAudio,
} from "@/lib/timer-sound";
import {
  formatTimerPresetLabel,
  loadTimerPresets,
  saveTimerPresets,
} from "@/lib/timer-presets";

const STEP_SECONDS = 60;
const MIN_SECONDS = 60;
const MAX_SECONDS = 60 * 60;

const SIZE = 240;
const STROKE = 10;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

type TimerStatus = "idle" | "running" | "paused" | "finished";

function formatTime(totalSeconds: number) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export default function YogaTimer() {
  const { data: session } = useSession();
  const userId = (session?.user as { id?: string } | undefined)?.id ?? "";

  const [duration, setDuration] = useState(60);
  const [remaining, setRemaining] = useState(60);
  const [status, setStatus] = useState<TimerStatus>("idle");
  const [alerting, setAlerting] = useState(false);
  const [presets, setPresets] = useState<number[]>([]);
  const endAtRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const progress = duration > 0 ? remaining / duration : 0;
  const strokeOffset = CIRCUMFERENCE * (1 - progress);
  const isSaved = presets.includes(duration);

  const clearTimer = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    endAtRef.current = null;
  }, []);

  const silenceAlert = useCallback(() => {
    stopTimerAlert();
    setAlerting(false);
  }, []);

  const finishTimer = useCallback(() => {
    clearTimer();
    setRemaining(0);
    setStatus("finished");
    playTimerEndAlert();
    setAlerting(true);
  }, [clearTimer]);

  const tick = useCallback(() => {
    if (endAtRef.current === null) return;
    const secondsLeft = Math.max(0, Math.ceil((endAtRef.current - Date.now()) / 1000));
    setRemaining(secondsLeft);
    if (secondsLeft <= 0) {
      finishTimer();
      return;
    }
    rafRef.current = requestAnimationFrame(tick);
  }, [finishTimer]);

  const startTimer = useCallback(() => {
    silenceAlert();
    void unlockTimerAudio();
    if (remaining <= 0) {
      setRemaining(duration);
    }
    endAtRef.current = Date.now() + (remaining > 0 ? remaining : duration) * 1000;
    setStatus("running");
    rafRef.current = requestAnimationFrame(tick);
  }, [duration, remaining, silenceAlert, tick]);

  const pauseTimer = useCallback(() => {
    if (endAtRef.current === null) return;
    const secondsLeft = Math.max(0, Math.ceil((endAtRef.current - Date.now()) / 1000));
    setRemaining(secondsLeft);
    clearTimer();
    setStatus("paused");
  }, [clearTimer]);

  const resetTimer = useCallback(() => {
    silenceAlert();
    clearTimer();
    setRemaining(duration);
    setStatus("idle");
  }, [clearTimer, duration, silenceAlert]);

  const selectPreset = useCallback(
    (seconds: number) => {
      silenceAlert();
      void unlockTimerAudio();
      clearTimer();
      setDuration(seconds);
      setRemaining(seconds);
      setStatus("idle");
    },
    [clearTimer, silenceAlert],
  );

  const canAdjustDuration = status === "idle" || status === "finished";

  const adjustDuration = useCallback(
    (delta: number) => {
      if (!canAdjustDuration) return;

      silenceAlert();
      void unlockTimerAudio();
      clearTimer();
      const base = status === "finished" ? duration : remaining;
      const next = Math.min(Math.max(base + delta, MIN_SECONDS), MAX_SECONDS);
      setDuration(next);
      setRemaining(next);
      setStatus("idle");
    },
    [canAdjustDuration, clearTimer, duration, remaining, silenceAlert, status],
  );

  const toggleSavedDuration = useCallback(() => {
    if (!userId || !canAdjustDuration) return;
    const next = (isSaved
      ? presets.filter((seconds) => seconds !== duration)
      : [...presets, duration]
    ).sort((a, b) => a - b);
    setPresets(next);
    saveTimerPresets(userId, next);
  }, [canAdjustDuration, duration, isSaved, presets, userId]);

  useEffect(() => {
    setPresets(userId ? loadTimerPresets(userId) : []);
  }, [userId]);

  useEffect(
    () => () => {
      clearTimer();
      stopTimerAlert();
    },
    [clearTimer],
  );

  return (
    <div className="rounded-2xl border border-primary/10 bg-white p-6 shadow-canopee-soft sm:p-8">
      <div className="mb-6">
        <h2 className="font-serif text-2xl font-bold text-text-dark">Minuteur</h2>
        <p className="text-sm text-text-dark/60">
          Règle la durée, touche le cœur pour l&apos;enregistrer, puis lance le cercle.
          À la fin, le téléphone vibre jusqu&apos;à Stop.
        </p>
      </div>

      {presets.length > 0 && (
        <div className="mb-6 flex flex-wrap gap-2">
          {presets.map((seconds) => (
            <button
              key={seconds}
              type="button"
              onClick={() => selectPreset(seconds)}
              className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                duration === seconds
                  ? "bg-primary text-white"
                  : "bg-accent/60 text-text-dark hover:bg-accent"
              }`}
            >
              {formatTimerPresetLabel(seconds)}
            </button>
          ))}
        </div>
      )}

      <div className="relative mx-auto mb-6 flex items-center justify-center" style={{ width: SIZE, height: SIZE }}>
        <svg width={SIZE} height={SIZE} className="-rotate-90">
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth={STROKE}
            className="text-primary/10"
          />
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={strokeOffset}
            className="text-primary transition-[stroke-dashoffset] duration-300"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center px-4">
          <button
            type="button"
            onClick={toggleSavedDuration}
            disabled={!canAdjustDuration || !userId}
            className="mb-1 flex h-8 w-8 items-center justify-center rounded-full text-primary transition-colors hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label={isSaved ? "Retirer cette durée des favoris" : "Enregistrer cette durée"}
            aria-pressed={isSaved}
          >
            <Heart className={`h-5 w-5 ${isSaved ? "fill-current" : ""}`} />
          </button>
          <div className="flex w-full items-center justify-between">
            <button
              type="button"
              onClick={() => adjustDuration(-STEP_SECONDS)}
              disabled={!canAdjustDuration || remaining <= MIN_SECONDS}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-primary/20 text-primary transition-colors hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Retirer 1 minute"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="font-serif text-4xl font-bold tabular-nums text-text-dark sm:text-5xl">
              {formatTime(remaining)}
            </span>
            <button
              type="button"
              onClick={() => adjustDuration(STEP_SECONDS)}
              disabled={!canAdjustDuration || remaining >= MAX_SECONDS}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-primary/20 text-primary transition-colors hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Ajouter 1 minute"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <span className="mt-0.5 text-xs uppercase tracking-wider text-text-dark/50">
            {alerting
              ? "Alarme"
              : status === "finished"
                ? "Terminé"
                : status === "running"
                  ? "En cours"
                  : status === "paused"
                    ? "Pause"
                    : "Prêt"}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap justify-center gap-3">
        {alerting ? (
          <button
            type="button"
            onClick={silenceAlert}
            className="inline-flex items-center gap-2 rounded-full bg-red-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-red-800"
          >
            <Square className="h-4 w-4 fill-current" />
            Stop
          </button>
        ) : status === "running" ? (
          <button
            type="button"
            onClick={pauseTimer}
            className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-light"
          >
            <Pause className="h-4 w-4" />
            Pause
          </button>
        ) : (
          <button
            type="button"
            onClick={startTimer}
            className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-light"
          >
            <Play className="h-4 w-4" />
            {status === "finished" ? "Relancer" : "Démarrer"}
          </button>
        )}
        {status === "paused" && (
          <button
            type="button"
            onClick={resetTimer}
            className="inline-flex items-center gap-2 rounded-full border border-primary/20 px-5 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-primary/5"
          >
            <RotateCcw className="h-4 w-4" />
            Reset
          </button>
        )}
      </div>
    </div>
  );
}
