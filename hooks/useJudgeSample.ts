"use client";

import { selectLearnedContextForText } from "@/lib/learning";

import { useEffect, useRef, useState } from "react";
import { audioPlayer, type SpeechClip, type SpeechTelemetry } from "@/lib/audio-player";
import { fetchSampleAudio, sampleFallbackAllowed } from "@/lib/sample-audio";
import { buildSampleFallback, type DemoSample } from "@/lib/samples";
import type { ExtractInput, ExtractResult } from "@/lib/sarvam/contracts";
import type { SttResult } from "@/lib/sarvam/stt-contract";
import { getNowIst } from "@/lib/time";
import type { DemoState, Item } from "@/lib/types";

type SampleRun = {
  id: string;
  sample: DemoSample;
  transcript: string;
  mode?: "Live" | "Fallback";
  playing: boolean;
  animating: boolean;
  sttMs?: number;
  extractMs?: number;
  tts?: SpeechTelemetry;
  sttError?: string;
  extractError?: string;
  error?: string;
};

type Completed = { result: ExtractResult; clip: SpeechClip; fallbackBrief?: SpeechClip };

function httpError(stage: string, status: number, body: { error?: { code?: string; message?: string } } | undefined) {
  return [stage, `HTTP ${status}`, body?.error?.code, body?.error?.message].filter(Boolean).join(" · ");
}

export function useJudgeSample(
  getState: () => DemoState,
  apply: (completed: Completed, baseline: readonly Item[]) => void,
) {
  const [run, setRun] = useState<SampleRun>();
  const [busy, setBusy] = useState(false);
  const active = useRef<{ id: string; controller: AbortController } | undefined>(undefined);
  const latest = useRef<AbortController | undefined>(undefined);
  const animationTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => {
    latest.current?.abort();
    clearTimeout(animationTimer.current);
  }, []);

  async function start(sample: DemoSample, transcribe: boolean) {
    if (active.current) return;
    const state = getState();
    const nowIst = getNowIst();
    const id = crypto.randomUUID();
    const controller = new AbortController();
    latest.current?.abort();
    latest.current = controller;
    const signal = controller.signal;
    active.current = { id, controller };
    setBusy(true);
    clearTimeout(animationTimer.current);
    setRun({ id, sample, transcript: sample.transcript, playing: false, animating: true });
    audioPlayer.reserve(id);
    audioPlayer.prime();

    function update(patch: Partial<SampleRun>) {
      if (!signal.aborted) setRun((current) => current?.id === id ? { ...current, ...patch } : current);
    }

    const asset = fetchSampleAudio(sample.audio, signal);
    const waitForInput = asset.then(async (blob) => {
      if (!blob) return;
      await audioPlayer.playInput(id, blob, (playing) => update({ playing, animating: !playing }));
    }).catch(() => undefined).finally(() => {
      if (signal.aborted) return;
      animationTimer.current = setTimeout(() => update({ animating: false }), 1400);
    });

    let transcript: string = sample.transcript;
    try {
      if (transcribe) {
        const blob = await asset;
        if (blob && !signal.aborted) {
          const started = performance.now();
          const sttTimeout = AbortSignal.timeout(8_000);
          try {
            const form = new FormData();
            form.set("audio", blob, sample.audio.split("/").at(-1));
            const response = await fetch("/api/sarvam/stt", {
              method: "POST", body: form, signal: AbortSignal.any([signal, sttTimeout]),
            });
            const json = await response.json();
            if (!response.ok) throw new Error(httpError("STT", response.status, json));
            const stt = json as SttResult;
            if (!stt.transcript?.trim()) throw new Error("STT returned an empty transcript.");
            transcript = stt.transcript;
            update({ transcript, sttMs: stt.stt_ms });
          } catch (error) {
            update({
              sttMs: Math.round(performance.now() - started),
              sttError: sttTimeout.aborted ? "STT timed out. Using the supplied transcript." :
                `${error instanceof Error ? error.message : "STT unavailable."} Using the supplied transcript.`,
            });
          }
        }
      }
      if (signal.aborted) return;

      const request: ExtractInput = {
        text: transcript, source: "sample", active_profile_id: null,
        ownership_rules: state.household.ownership_rules,
        learned_rules: selectLearnedContextForText(state.learned_rules, transcript),
        brief_language: sample.language, active_items: [], request_id: id,
      };
      let result: ExtractResult;
      let fallbackBrief: SpeechClip | undefined;
      let fallbackUrl: string | undefined;
      const extractStarted = performance.now();
      const extractTimeout = AbortSignal.timeout(17_000);
      let response: Response | undefined;
      let failure: string | undefined;
      try {
        response = await fetch("/api/sarvam/extract", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request),
          signal: AbortSignal.any([signal, extractTimeout]),
        });
      } catch {
        if (signal.aborted) return;
        failure = extractTimeout.aborted ? "Extract timed out." : "Could not reach the extract route.";
      }

      if (response?.ok) {
        result = await response.json() as ExtractResult;
        const ms = result.metadata?.extract_ms ?? Math.round(performance.now() - extractStarted);
        update({ extractMs: ms });
        if (result.request_id !== id || result.intent !== "actions" || !result.actions.length) {
          throw new Error(result.clarify_question || result.spoken_reply || "The live response did not contain sample actions.");
        }
        update({ mode: "Live" });
      } else {
        if (response) failure = httpError("Extract", response.status, await response.json().catch(() => undefined));
        update({ extractMs: Math.round(performance.now() - extractStarted), extractError: failure });
        if (response && !sampleFallbackAllowed(response.status)) throw new Error(failure);
        const cached = buildSampleFallback(sample, state, nowIst, id);
        result = cached.result;
        fallbackUrl = sample.fallbackAudio;
        fallbackBrief = { id: `${id}:brief`, text: cached.evening_brief, language: sample.language };
        update({ mode: "Fallback" });
      }
      if (signal.aborted) return;
      apply({
        result, fallbackBrief,
        clip: { id, text: result.spoken_reply, language: sample.language, waitForInput,
          fallbackUrl, onTelemetry: (tts) => update({ tts }) },
      }, state.items);
    } catch (error) {
      if (!signal.aborted) {
        update({ error: error instanceof Error ? error.message : "Could not load the sample.", mode: undefined });
        audioPlayer.cancel(id);
      }
    } finally {
      if (active.current?.id === id) {
        active.current = undefined;
        if (!signal.aborted) setBusy(false);
      }
    }
  }

  return { run, busy, start };
}
