"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cacheTrackInBackground, resolveCachedPlaybackUrl } from "@/lib/audio-offline";
import {
  getCategoryLabel,
  getCategoryTracks,
  getTrackById,
  type PlaylistCategory,
  type YogaTrack,
} from "@/lib/yoga-playlist";

type PlayerStatus = "idle" | "playing" | "paused";

interface AudioPlayerContextValue {
  status: PlayerStatus;
  isActive: boolean;
  category: PlaylistCategory | null;
  queueLabel: string | null;
  trackIndex: number;
  currentTrack: YogaTrack | null;
  volume: number;
  currentTime: number;
  duration: number;
  loopPlaylist: boolean;
  keepScreenOn: boolean;
  playCategory: (category: PlaylistCategory, startIndex?: number) => void;
  playTrack: (trackId: string) => void;
  playTracks: (tracks: YogaTrack[], startIndex?: number, label?: string) => void;
  togglePlay: () => void;
  stop: () => void;
  nextTrack: () => void;
  previousTrack: () => void;
  setVolume: (value: number) => void;
  setLoopPlaylist: (value: boolean) => void;
  setKeepScreenOn: (value: boolean) => void;
  seekTo: (time: number) => void;
}

const AudioPlayerContext = createContext<AudioPlayerContextValue | null>(null);
const KEEP_SCREEN_KEY = "canopee-keep-screen-on";

function isAbortError(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}

export function useAudioPlayer() {
  const context = useContext(AudioPlayerContext);
  if (!context) {
    throw new Error("useAudioPlayer must be used within AudioPlayerProvider");
  }
  return context;
}

export function AudioPlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const categoryRef = useRef<PlaylistCategory | null>(null);
  const trackIndexRef = useRef(0);
  const tracksRef = useRef<YogaTrack[]>([]);
  const objectUrlRef = useRef<string | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const loopPlaylistRef = useRef(true);
  const volumeRef = useRef(0.75);
  const keepScreenOnRef = useRef(true);
  const playNextRef = useRef<() => void>(() => {});
  const togglePlayRef = useRef<() => void>(() => {});
  const playPreviousRef = useRef<() => void>(() => {});
  const wantsToPlayRef = useRef(false);
  const pauseIsIntentionalRef = useRef(false);
  const playRequestIdRef = useRef(0);
  const resumeTimerRef = useRef<number | null>(null);
  const errorRetriesRef = useRef(0);

  const [status, setStatus] = useState<PlayerStatus>("idle");
  const [isActive, setIsActive] = useState(false);
  const [category, setCategory] = useState<PlaylistCategory | null>(null);
  const [queueLabel, setQueueLabel] = useState<string | null>(null);
  const [trackIndex, setTrackIndex] = useState(0);
  const [currentTrack, setCurrentTrack] = useState<YogaTrack | null>(null);
  const [volume, setVolumeState] = useState(0.75);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [loopPlaylist, setLoopPlaylistState] = useState(true);
  const [keepScreenOn, setKeepScreenOnState] = useState(true);

  const clearResumeTimer = useCallback(() => {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
  }, []);

  const releaseObjectUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    if (!wakeLockRef.current) return;
    try {
      await wakeLockRef.current.release();
    } catch {
      // ignore
    }
    wakeLockRef.current = null;
  }, []);

  const requestWakeLock = useCallback(async () => {
    if (!keepScreenOnRef.current || !wantsToPlayRef.current) return;
    if (!("wakeLock" in navigator) || document.visibilityState !== "visible") return;
    try {
      wakeLockRef.current = await navigator.wakeLock.request("screen");
    } catch {
      // Android peut refuser si l'onglet n'est pas au premier plan.
    }
  }, []);

  const updateMediaSession = useCallback((track: YogaTrack | null, playing: boolean) => {
    if (!("mediaSession" in navigator)) return;
    if (!track) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = "none";
      return;
    }
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: "Canopée",
    });
    navigator.mediaSession.playbackState = playing ? "playing" : "paused";
  }, []);

  const requestPlay = useCallback(
    (audio: HTMLAudioElement) => {
      const requestId = ++playRequestIdRef.current;
      wantsToPlayRef.current = true;
      pauseIsIntentionalRef.current = false;

      return audio
        .play()
        .then(() => {
          if (requestId !== playRequestIdRef.current) return;
          errorRetriesRef.current = 0;
          setStatus("playing");
          setIsActive(true);
          void requestWakeLock();
        })
        .catch((error: unknown) => {
          if (requestId !== playRequestIdRef.current) return;
          if (isAbortError(error)) return;
          setStatus("paused");
          setIsActive(true);
        });
    },
    [requestWakeLock],
  );

  const loadTrack = useCallback(
    async (track: YogaTrack, shouldPlay: boolean) => {
      const audio = audioRef.current;
      if (!audio) return;

      playRequestIdRef.current += 1;
      clearResumeTimer();
      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(track.durationSeconds);
      updateMediaSession(track, shouldPlay);

      releaseObjectUrl();
      let playbackUrl = track.src;
      if (track.src.startsWith("/audio/")) {
        const resolved = await resolveCachedPlaybackUrl(track.src);
        playbackUrl = resolved.url;
        if (resolved.revoke) objectUrlRef.current = resolved.url;
      }

      audio.src = playbackUrl;
      audio.volume = volumeRef.current;

      if (shouldPlay) {
        setIsActive(true);
        void requestPlay(audio);
        cacheTrackInBackground(track.src);
      }
    },
    [clearResumeTimer, releaseObjectUrl, requestPlay, updateMediaSession],
  );

  const playTracks = useCallback(
    (tracks: YogaTrack[], startIndex = 0, label?: string) => {
      if (tracks.length === 0) return;
      const index = Math.min(Math.max(startIndex, 0), tracks.length - 1);
      categoryRef.current = null;
      tracksRef.current = tracks;
      trackIndexRef.current = index;
      setCategory(null);
      setQueueLabel(label ?? "Playlist");
      setTrackIndex(index);
      void loadTrack(tracks[index], true);
    },
    [loadTrack],
  );

  const playCategory = useCallback(
    (nextCategory: PlaylistCategory, startIndex = 0) => {
      const tracks = getCategoryTracks(nextCategory);
      if (tracks.length === 0) return;

      categoryRef.current = nextCategory;
      tracksRef.current = tracks;
      trackIndexRef.current = startIndex;
      setCategory(nextCategory);
      setQueueLabel(getCategoryLabel(nextCategory));
      setTrackIndex(startIndex);
      void loadTrack(tracks[startIndex], true);
    },
    [loadTrack],
  );

  const playTrack = useCallback(
    (trackId: string) => {
      const track = getTrackById(trackId);
      if (!track) return;

      const tracks = getCategoryTracks(track.category);
      const index = tracks.findIndex((item) => item.id === trackId);

      categoryRef.current = track.category;
      tracksRef.current = tracks;
      trackIndexRef.current = index >= 0 ? index : 0;
      setCategory(track.category);
      setQueueLabel(getCategoryLabel(track.category));
      setTrackIndex(index >= 0 ? index : 0);
      void loadTrack(track, true);
    },
    [loadTrack],
  );

  const playNext = useCallback(() => {
    const tracks = tracksRef.current;
    if (tracks.length === 0) return;

    let nextIndex = trackIndexRef.current + 1;
    if (nextIndex >= tracks.length) {
      if (!loopPlaylistRef.current) {
        wantsToPlayRef.current = false;
        pauseIsIntentionalRef.current = true;
        setStatus("idle");
        setIsActive(false);
        updateMediaSession(null, false);
        void releaseWakeLock();
        return;
      }
      nextIndex = 0;
    }

    trackIndexRef.current = nextIndex;
    setTrackIndex(nextIndex);
    void loadTrack(tracks[nextIndex], true);
  }, [loadTrack, releaseWakeLock, updateMediaSession]);

  const playPrevious = useCallback(() => {
    const audio = audioRef.current;
    const tracks = tracksRef.current;
    if (tracks.length === 0) return;

    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }

    let prevIndex = trackIndexRef.current - 1;
    if (prevIndex < 0) {
      prevIndex = tracks.length - 1;
    }

    trackIndexRef.current = prevIndex;
    setTrackIndex(prevIndex);
    void loadTrack(tracks[prevIndex], true);
  }, [loadTrack]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;

    if (!audio.paused) {
      pauseIsIntentionalRef.current = true;
      wantsToPlayRef.current = false;
      clearResumeTimer();
      audio.pause();
      setStatus("paused");
      updateMediaSession(currentTrack, false);
      void releaseWakeLock();
      return;
    }

    void requestPlay(audio);
  }, [clearResumeTimer, currentTrack, releaseWakeLock, requestPlay, updateMediaSession]);

  const stop = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    pauseIsIntentionalRef.current = true;
    wantsToPlayRef.current = false;
    playRequestIdRef.current += 1;
    clearResumeTimer();
    audio.pause();
    audio.currentTime = 0;
    setStatus("idle");
    setIsActive(false);
    setCurrentTime(0);
    updateMediaSession(null, false);
    void releaseWakeLock();
  }, [clearResumeTimer, releaseWakeLock, updateMediaSession]);

  const setVolume = useCallback((value: number) => {
    const clamped = Math.min(Math.max(value, 0), 1);
    volumeRef.current = clamped;
    setVolumeState(clamped);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
  }, []);

  const setLoopPlaylist = useCallback((value: boolean) => {
    loopPlaylistRef.current = value;
    setLoopPlaylistState(value);
  }, []);

  const setKeepScreenOn = useCallback(
    (value: boolean) => {
      keepScreenOnRef.current = value;
      setKeepScreenOnState(value);
      window.localStorage.setItem(KEEP_SCREEN_KEY, value ? "1" : "0");
      if (value) {
        void requestWakeLock();
      } else {
        void releaseWakeLock();
      }
    },
    [releaseWakeLock, requestWakeLock],
  );

  const seekTo = useCallback((time: number) => {
    const audio = audioRef.current;
    if (!audio) return;

    const max =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : duration;
    const clamped = Math.min(Math.max(time, 0), max);
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  }, [duration]);

  playNextRef.current = playNext;
  togglePlayRef.current = togglePlay;
  playPreviousRef.current = playPrevious;

  useEffect(() => {
    const stored = window.localStorage.getItem(KEEP_SCREEN_KEY);
    if (stored === "0") {
      keepScreenOnRef.current = false;
      setKeepScreenOnState(false);
    }
  }, []);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = "auto";
    audio.setAttribute("playsinline", "true");
    audioRef.current = audio;
    audio.volume = volumeRef.current;

    const onTimeUpdate = () => setCurrentTime(audio.currentTime);
    const onLoadedMetadata = () => setDuration(audio.duration || 0);
    const onEnded = () => playNextRef.current();
    const onPlay = () => {
      errorRetriesRef.current = 0;
      setStatus("playing");
      setIsActive(true);
      if ("mediaSession" in navigator) {
        navigator.mediaSession.playbackState = "playing";
      }
      void requestWakeLock();
    };
    const onPause = () => {
      if (audio.ended) return;
      if (pauseIsIntentionalRef.current || !wantsToPlayRef.current) return;

      clearResumeTimer();
      resumeTimerRef.current = window.setTimeout(() => {
        resumeTimerRef.current = null;
        if (!wantsToPlayRef.current || audio.paused === false || audio.ended) {
          return;
        }
        void requestPlay(audio);
      }, 300);
    };
    const onError = () => {
      if (!wantsToPlayRef.current) return;
      if (errorRetriesRef.current >= 2) {
        setStatus("paused");
        return;
      }
      errorRetriesRef.current += 1;
      const time = audio.currentTime;
      const src = audio.currentSrc || audio.src;
      if (!src) {
        setStatus("paused");
        return;
      }
      const restore = () => {
        audio.removeEventListener("loadedmetadata", restore);
        if (time > 0 && Number.isFinite(time)) {
          try {
            audio.currentTime = time;
          } catch {
            // ignore
          }
        }
        void requestPlay(audio);
      };
      audio.addEventListener("loadedmetadata", restore);
      audio.src = src;
      audio.load();
    };
    const resumeIfNeeded = () => {
      if (!wantsToPlayRef.current || !audio.paused || audio.ended) return;
      void requestPlay(audio);
      void requestWakeLock();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        resumeIfNeeded();
      }
    };

    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("loadedmetadata", onLoadedMetadata);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("error", onError);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", resumeIfNeeded);
    window.addEventListener("focus", resumeIfNeeded);

    const keepAlive = window.setInterval(() => {
      if (!wantsToPlayRef.current || audio.ended) return;
      if (audio.paused) void requestPlay(audio);
    }, 2000);

    if ("mediaSession" in navigator) {
      navigator.mediaSession.setActionHandler("play", () => {
        if (audio.paused) togglePlayRef.current();
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        if (!audio.paused) togglePlayRef.current();
      });
      navigator.mediaSession.setActionHandler("previoustrack", () => {
        playPreviousRef.current();
      });
      navigator.mediaSession.setActionHandler("nexttrack", () => {
        playNextRef.current();
      });
      navigator.mediaSession.setActionHandler("stop", () => {
        pauseIsIntentionalRef.current = true;
        wantsToPlayRef.current = false;
        audio.pause();
      });
    }

    return () => {
      clearResumeTimer();
      window.clearInterval(keepAlive);
      pauseIsIntentionalRef.current = true;
      audio.pause();
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("loadedmetadata", onLoadedMetadata);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("error", onError);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", resumeIfNeeded);
      window.removeEventListener("focus", resumeIfNeeded);
      releaseObjectUrl();
      void releaseWakeLock();
      audioRef.current = null;
    };
  }, [clearResumeTimer, releaseObjectUrl, releaseWakeLock, requestPlay, requestWakeLock]);

  useEffect(() => {
    document.body.classList.toggle("audio-bar-active", isActive);
    return () => document.body.classList.remove("audio-bar-active");
  }, [isActive]);

  const value = useMemo<AudioPlayerContextValue>(
    () => ({
      status,
      isActive,
      category,
      queueLabel,
      trackIndex,
      currentTrack,
      volume,
      currentTime,
      duration,
      loopPlaylist,
      keepScreenOn,
      playCategory,
      playTrack,
      playTracks,
      togglePlay,
      stop,
      nextTrack: playNext,
      previousTrack: playPrevious,
      setVolume,
      setLoopPlaylist,
      setKeepScreenOn,
      seekTo,
    }),
    [
      status,
      isActive,
      category,
      queueLabel,
      trackIndex,
      currentTrack,
      volume,
      currentTime,
      duration,
      loopPlaylist,
      keepScreenOn,
      playCategory,
      playTrack,
      playTracks,
      togglePlay,
      stop,
      playNext,
      playPrevious,
      setVolume,
      setLoopPlaylist,
      setKeepScreenOn,
      seekTo,
    ],
  );

  return (
    <AudioPlayerContext.Provider value={value}>
      {children}
    </AudioPlayerContext.Provider>
  );
}
