"use client";

import { useEffect } from "react";
import { AudioLines, Play } from "lucide-react";
import { audioPlayer, usePlayback, type SpeechClip } from "@/lib/audio-player";

export default function SpeechPlayback({ clip, kind, disabled = false }: {
  clip: SpeechClip; kind: "Reply" | "Brief" | "Nudge"; disabled?: boolean;
}) {
  const playback = usePlayback();
  const active = playback.id === clip.id;
  const phase = active ? playback.phase : "idle";
  const needsTap = active && playback.needsTapToPlay;

  useEffect(() => {
    // Wait for a paint with the cards and the reply before requesting audio.
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => { void audioPlayer.load(clip); });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
      audioPlayer.cancel(clip.id);
    };
  }, [clip]);

  return (
    <div className="speech-playback">
      {phase === "error" && <p>Voice unavailable — text shown.</p>}
      <button type="button" className={`button compact${needsTap ? " speech-tap" : ""}`}
        disabled={disabled || phase === "playing" || phase === "loading"} onClick={() => audioPlayer.play(clip)}>
        {phase === "playing" ? <AudioLines size={15} aria-hidden /> : <Play size={15} aria-hidden />}
        {needsTap ? `Tap to Play ${kind}` : phase === "loading" ? "Preparing voice…" :
          phase === "playing" ? "Playing…" : phase === "error" ? "Retry voice" : kind === "Brief" ? "Play Evening Brief" : `Play ${kind}`}
      </button>
    </div>
  );
}
