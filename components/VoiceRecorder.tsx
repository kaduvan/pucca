"use client";

import { Mic, Square } from "lucide-react";
import { useId, useState } from "react";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import { audioPlayer } from "@/lib/audio-player";

export type VoiceControls = { claim: () => boolean; release: () => void; disabled: boolean; onRun: (text: string) => Promise<boolean> };

export default function VoiceRecorder({ compact = false, claim, release, disabled, onRun }: VoiceControls & { compact?: boolean }) {
  const { start, stop, phase, seconds, error, result } = useVoiceRecorder();
  const [edit, setEdit] = useState<{ original: object; value: string }>();
  const [routed, setRouted] = useState<object>();
  const labelId = useId();
  const recording = phase === "recording";
  const idle = phase === "idle";
  const label = recording ? "Stop recording" : phase === "uploading" ? "Transcribing…" :
    phase === "requesting" ? "Opening microphone…" : compact ? "Record voice reply" : "Record voice dump";
  const text = edit?.original === result ? edit?.value ?? "" : result?.transcript ?? "";

  return (
    <div className={compact ? "voice-recorder voice-compact" : "voice-recorder voice-primary"}>
      <button type="button" className={`${compact ? "button brief-play task-action" : "mic-button"}${recording ? " is-recording" : ""}`}
        disabled={!recording && (!idle || disabled)} aria-label={label} title={label}
        onClick={recording ? () => { audioPlayer.prime(); stop(); } : () => void start(claim, release)}>
        {recording ? <Square size={compact ? 15 : 21} aria-hidden /> : <Mic size={compact ? 15 : 24} aria-hidden />}
        {compact && (recording ? `Stop · ${seconds}s` : label)}
      </button>
      {(error || !idle || result) && <div className="voice-feedback">
        {recording && <p role="status">Recording · <span role="timer">{seconds}s</span> / 29s</p>}
        {(phase === "uploading" || phase === "requesting") && <p role="status">{label}</p>}
        {error && <p className="input-error" role="alert">{error}</p>}
        {result && <div className="transcript-strip">
          <label htmlFor={labelId}>Saaras heard</label>
          <textarea id={labelId} rows={2} value={text} disabled={disabled || !idle}
            onChange={(event) => setEdit({ original: result, value: event.target.value })} />
          {text !== result.transcript && <details><summary>Original transcript</summary><p>{result.transcript}</p></details>}
          <button className="button compact" type="button" disabled={disabled || !idle || !text.trim()}
            onClick={async () => { if (await onRun(text)) setRouted(result); }}>
            {routed === result ? "Fix & Re-run" : "Route transcript"}
          </button>
        </div>}
      </div>}
    </div>
  );
}
