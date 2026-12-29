"use client";

import { useSyncExternalStore } from "react";
import type { SpeechLanguage } from "./sarvam/speech-text";
import { fetchSampleAudio, sampleFallbackAllowed } from "./sample-audio";

export type SpeechTelemetry = { ms: number; cache?: "HIT" | "MISS"; error?: string; prerecorded?: boolean };
export type SpeechClip = {
  id: string; text: string; language: SpeechLanguage;
  waitForInput?: Promise<void>;
  fallbackUrl?: string;
  onTelemetry?: (value: SpeechTelemetry) => void;
  onPlayback?: () => void;
};
type Phase = "idle" | "loading" | "playing" | "ready" | "error";
type Playback = { id: string | null; phase: Phase; needsTapToPlay: boolean };

const idle: Playback = { id: null, phase: "idle", needsTapToPlay: false };
// A silent PCM buffer primes an HTMLAudioElement in the user's gesture.
const silence = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQQAAACAgICA";
let state = idle;
let element: HTMLAudioElement | undefined;
let objectUrl: string | undefined;
let request: AbortController | undefined;
let finishInput: (() => void) | undefined;
let attempt = 0;
const listeners = new Set<() => void>();

function publish(next: Playback) {
  state = next;
  listeners.forEach((listener) => listener());
}

function media() {
  element ??= new Audio();
  return element;
}

function releaseMedia() {
  attempt++;
  if (element) {
    element.onended = null;
    element.onerror = null;
    element.pause();
    element.removeAttribute("src");
    element.load();
    element.muted = false;
  }
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = undefined;
}

function release() {
  request?.abort();
  request = undefined;
  if (finishInput) finishInput();
  else releaseMedia();
}

function stop() {
  release();
  if (state !== idle) publish(idle);
}

function reserve(id: string) {
  release();
  publish({ id, phase: "loading", needsTapToPlay: false });
}

function prime() {
  const audio = media();
  if (objectUrl || audio.getAttribute("src")) return;
  const generation = attempt;
  audio.muted = true;
  audio.src = silence;
  void (async () => {
    try { await audio.play(); } catch { /* A later user tap can still start speech. */ }
    if (generation === attempt && !objectUrl && audio.getAttribute("src") === silence) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      audio.muted = false;
    }
  })();
}

async function playLoaded(id: string, onPlayback?: () => void) {
  if (state.id !== id || !objectUrl) return;
  const version = ++attempt;
  const audio = media();
  audio.muted = false;
  publish({ id, phase: "playing", needsTapToPlay: false });
  audio.onended = () => {
    if (version === attempt) publish({ id, phase: "ready", needsTapToPlay: false });
  };
  audio.onerror = () => {
    if (version === attempt) publish({ id, phase: "error", needsTapToPlay: false });
  };
  try {
    await audio.play();
    if (version === attempt) onPlayback?.();
  } catch (error) {
    if (version !== attempt) return;
    const blocked = typeof error === "object" && error !== null && "name" in error && error.name === "NotAllowedError";
    publish({ id, phase: blocked ? "ready" : "error", needsTapToPlay: blocked });
  }
}

function playInput(id: string, blob: Blob, onPlayback: (playing: boolean) => void): Promise<void> {
  if (state.id !== id || state.phase !== "loading" || finishInput) return Promise.resolve();
  return new Promise((resolve) => {
    const audio = media();
    objectUrl = URL.createObjectURL(blob);
    audio.muted = false;
    audio.src = objectUrl;
    const timer = setTimeout(finish, 22_000);
    function finish() {
      if (finishInput !== finish) return;
      finishInput = undefined;
      clearTimeout(timer);
      releaseMedia();
      onPlayback(false);
      resolve();
    }
    finishInput = finish;
    audio.onended = finish;
    audio.onerror = finish;
    void (async () => {
      try {
        await audio.play();
        if (finishInput === finish) onPlayback(true);
      } catch { finish(); }
    })();
  });
}

async function load(clip: SpeechClip) {
  if (state.id !== clip.id || state.phase !== "loading" || request) return;
  const controller = new AbortController();
  request = controller;
  const started = performance.now();
  let report: SpeechTelemetry = { ms: 0 };
  try {
    const response = await fetch("/api/sarvam/tts", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: clip.text, language: clip.language }),
      signal: controller.signal,
    }).catch(() => undefined);
    const cache = response?.headers.get("X-Cache");
    const latency = response?.headers.get("X-Latency-Ms");
    report = {
      ms: latency !== null && latency !== undefined && Number.isFinite(Number(latency))
        ? Number(latency) : Math.round(performance.now() - started),
      cache: cache === "HIT" || cache === "MISS" ? cache : undefined,
    };
    let blob: Blob | undefined;
    if (response?.ok && response.headers.get("content-type")?.startsWith("audio/")) {
      blob = await response.blob();
    } else {
      const failed = await response?.json().catch(() => undefined);
      report.error = response
        ? [`HTTP ${response.status}`, failed?.error?.code, failed?.error?.message].filter(Boolean).join(" · ")
        : "Could not reach the TTS route.";
      if (clip.fallbackUrl && (!response || sampleFallbackAllowed(response.status))) {
        blob = await fetchSampleAudio(clip.fallbackUrl, controller.signal);
        if (blob?.size) report.prerecorded = true;
      }
    }
    if (controller.signal.aborted || request !== controller) return;
    clip.onTelemetry?.(report);
    if (!blob?.size) throw new Error("Voice unavailable.");
    await clip.waitForInput;
    if (request !== controller || state.id !== clip.id) return;
    objectUrl = URL.createObjectURL(blob);
    const audio = media();
    audio.src = objectUrl;
    await playLoaded(clip.id, clip.onPlayback);
  } catch {
    if (request === controller) publish({ id: clip.id, phase: "error", needsTapToPlay: false });
  } finally {
    if (request === controller) request = undefined;
  }
}

function play(clip: SpeechClip) {
  if (state.id === clip.id && (state.phase === "loading" || state.phase === "playing")) return;
  if (state.id === clip.id && state.phase === "ready" && objectUrl) {
    void playLoaded(clip.id, clip.onPlayback);
    return;
  }
  reserve(clip.id);
  prime();
  void load(clip);
}

function cancel(id: string) {
  if (state.id === id) stop();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const audioPlayer = { reserve, load, play, prime, stop, cancel, playInput };

export function usePlayback() {
  return useSyncExternalStore(subscribe, () => state, () => idle);
}
