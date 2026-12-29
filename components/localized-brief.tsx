"use client";

import { useMemo } from "react";
import { useTranslationText } from "@/hooks/useTranslationText";
import type { SpeechClip } from "@/lib/audio-player";
import type { TranslationLanguage } from "@/lib/translation";
import SpeechPlayback from "./speech-playback";

export default function LocalizedBrief({ clip, target, disabled, onPlayback }: {
  clip: SpeechClip; target?: TranslationLanguage; disabled?: boolean; onPlayback?: () => void;
}) {
  const source = clip.language === "english" ? "en-IN" : "auto";
  const translation = useTranslationText(clip.text, source, target);
  const language = translation.failed ? clip.language : target === "ta-IN" ? "tamil" :
    target === "hi-IN" ? "hinglish" : clip.language;
  const spoken = useMemo(() => ({ ...clip, text: translation.text, language, onPlayback }), [clip, translation.text, language, onPlayback]);

  return (
    <>
      <p role="status">{translation.text}</p>
      {translation.loading && <p className="notice-help" role="status">Translating brief…</p>}
      {translation.failed && <div className="translation-note">
        <span>Translation unavailable. Original text shown.</span>
        <button type="button" className="button compact" onClick={translation.retry}>Retry translation</button>
      </div>}
      {!translation.loading && <SpeechPlayback clip={spoken} kind="Brief" disabled={disabled} />}
    </>
  );
}
