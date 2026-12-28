"use client";

import { useSyncExternalStore } from "react";
import type { SpeechLanguage } from "./sarvam/speech-text";

export type SpeechClip = { id: string; text: string; language: SpeechLanguage };
type Phase = "idle" | "loading" | "playing" | "ready" | "error";
type Playback = { id: string | null; phase: Phase; needsTapToPlay: boolean };

const idle: Playback = { id: null, phase: "idle", needsTapToPlay: false };
// A silent PCM buffer primes an HTMLAudioElement in the user's gesture.
const silence = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQQAAACAgICA";
let state = idle;
let element: HTMLAudioElement | undefined;
let objectUrl: string | undefined;
let request: AbortController | undefined;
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

function release() {
  attempt++;
  request?.abort();
  request = undefined;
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

async function playLoaded(id: string) {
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
  } catch (error) {
    if (version !== attempt) return;
    const blocked = typeof error === "object" && error !== null && "name" in error && error.name === "NotAllowedError";
    publish({ id, phase: blocked ? "ready" : "error", needsTapToPlay: blocked });
  }
}

async function load(clip: SpeechClip) {
  if (state.id !== clip.id || state.phase !== "loading" || request) return;
  const controller = new AbortController();
  request = controller;
  try {
    const response = await fetch("/api/sarvam/tts", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: clip.text, language: clip.language }),
      signal: controller.signal,
    });
    if (!response.ok || !response.headers.get("content-type")?.startsWith("audio/")) throw new Error("Voice unavailable.");
    const blob = await response.blob();
    if (!blob.size) throw new Error("Voice unavailable.");
    if (request !== controller || state.id !== clip.id) return;
    objectUrl = URL.createObjectURL(blob);
    const audio = media();
    audio.src = objectUrl;
    await playLoaded(clip.id);
  } catch {
    if (request === controller) publish({ id: clip.id, phase: "error", needsTapToPlay: false });
  } finally {
    if (request === controller) request = undefined;
  }
}

function play(clip: SpeechClip) {
  if (state.id === clip.id && (state.phase === "loading" || state.phase === "playing")) return;
  if (state.id === clip.id && state.phase === "ready" && objectUrl) {
    void playLoaded(clip.id);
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

export const audioPlayer = { reserve, load, play, prime, stop, cancel };

export function usePlayback() {
  return useSyncExternalStore(subscribe, () => state, () => idle);
}
