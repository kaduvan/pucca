"use client";

import { useEffect, useRef, useState } from "react";
import { audioExtension, maxAudioBytes, maxRecordingMs, minRecordingMs, type SttResult } from "@/lib/sarvam/stt-contract";

const mimeOptions = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
type Phase = "idle" | "requesting" | "recording" | "uploading";
type Session = {
  release: () => void;
  stream?: MediaStream;
  recorder?: MediaRecorder;
  start?: number;
  elapsed?: number;
  tick?: ReturnType<typeof setInterval>;
  autoStop?: ReturnType<typeof setTimeout>;
  upload?: AbortController;
};

function cleanup(session: Session) {
  clearInterval(session.tick);
  clearTimeout(session.autoStop);
  if (session.recorder) {
    session.recorder.onstop = null;
    session.recorder.ondataavailable = null;
    session.recorder.onerror = null;
    if (session.recorder.state !== "inactive") session.recorder.stop();
  }
  session.stream?.getTracks().forEach((track) => track.stop());
  session.upload?.abort();
  session.release();
}

function micError(error: unknown) {
  const name = typeof error === "object" && error !== null && "name" in error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Microphone permission was blocked. Allow it in your browser, or use Typed Dump or a sample clip.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No microphone was found. Use Typed Dump or a sample clip.";
  }
  return "Could not record from the microphone. Try again, use Typed Dump, or play a sample clip.";
}

export function useVoiceRecorder() {
  const sessionRef = useRef<Session | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SttResult>();

  useEffect(() => () => {
    const session = sessionRef.current;
    sessionRef.current = null;
    if (session) cleanup(session);
  }, []);

  function stop() {
    const session = sessionRef.current;
    if (!session?.recorder || session.recorder.state !== "recording" || session.start === undefined) return;
    session.elapsed = performance.now() - session.start;
    clearInterval(session.tick);
    clearTimeout(session.autoStop);
    setPhase("uploading");
    session.recorder.stop();
    session.stream?.getTracks().forEach((track) => track.stop());
  }

  async function start(claim: () => boolean, release: () => void) {
    if (sessionRef.current) return;
    setError("");
    if (!window.isSecureContext) {
      setError("The microphone needs HTTPS or localhost. Use Typed Dump or a sample clip here.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("This browser cannot record audio. Use Typed Dump or a sample clip.");
      return;
    }
    if (!claim()) return;

    const session: Session = { release };
    sessionRef.current = session;
    setPhase("requesting");
    setSeconds(0);

    function finish(message = "") {
      if (sessionRef.current !== session) return;
      sessionRef.current = null;
      cleanup(session);
      setError(message);
      setPhase("idle");
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (sessionRef.current !== session) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      session.stream = stream;
      const mimeType = mimeOptions.find((mime) => MediaRecorder.isTypeSupported?.(mime));
      let recorder: MediaRecorder;
      try {
        recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      } catch (error) {
        if (!mimeType) throw error;
        recorder = new MediaRecorder(stream);
      }
      session.recorder = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => finish("Recording stopped unexpectedly. Try again or type below.");
      recorder.onstop = async () => {
        if (sessionRef.current !== session) return;
        stream.getTracks().forEach((track) => track.stop());
        clearInterval(session.tick);
        clearTimeout(session.autoStop);
        const elapsed = session.elapsed ?? performance.now() - (session.start ?? performance.now());
        if (elapsed < minRecordingMs) {
          finish("Speak a bit longer, then try again.");
          return;
        }

        const type = chunks.find((chunk) => chunk.type)?.type || recorder.mimeType;
        const blob = new Blob(chunks, { type });
        const extension = audioExtension(type);
        if (elapsed >= 30_000 || blob.size > maxAudioBytes) {
          finish("This clip is too long or large. Try a shorter recording.");
          return;
        }
        if (!blob.size) { finish("No audio was recorded. Try again or type below."); return; }
        if (!extension) { finish("This browser recorded an unsupported audio format. Try typing below."); return; }

        setPhase("uploading");
        const upload = new AbortController();
        session.upload = upload;
        const form = new FormData();
        form.set("audio", blob, `recording.${extension}`);
        try {
          const response = await fetch("/api/sarvam/stt", { method: "POST", body: form, signal: upload.signal });
          const data = await response.json().catch(() => null);
          if (sessionRef.current !== session) return;
          if (!response.ok) {
            finish(data?.error?.message ?? "Transcription failed. Try again or type below.");
          } else if (typeof data?.transcript !== "string" || !data.transcript.trim()) {
            finish("Didn't catch that clearly — try again or type below.");
          } else {
            setResult(data as SttResult);
            finish();
          }
        } catch {
          finish("Could not upload the recording. Try again or type below.");
        }
      };
      session.start = performance.now();
      recorder.start();
      setPhase("recording");
      session.tick = setInterval(() => setSeconds(Math.floor((performance.now() - session.start!) / 1000)), 250);
      session.autoStop = setTimeout(stop, maxRecordingMs);
    } catch (failure) {
      finish(micError(failure));
    }
  }

  return { start, stop, phase, seconds, error, result };
}
