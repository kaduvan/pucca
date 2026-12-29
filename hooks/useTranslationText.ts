"use client";

import { useEffect, useState } from "react";
import { translateText, type TranslationLanguage, type TranslationSource } from "@/lib/translation";

export function useTranslationText(text: string, source: TranslationSource, target?: TranslationLanguage) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; text?: string }>();
  const key = JSON.stringify([text, source, target, attempt]);
  const requested = Boolean(target && text.trim() && source !== target);
  useEffect(() => {
    if (!requested || !target) return;
    let active = true;
    void translateText(text, source, target).then(
      (translated) => { if (active) setResult({ key, text: translated }); },
      () => { if (active) setResult({ key }); },
    );
    return () => { active = false; };
  }, [key, requested, source, target, text]);
  const current = requested && result?.key === key ? result : undefined;
  return {
    text: current?.text ?? text, loading: requested && !current,
    failed: Boolean(current && !current.text), retry: () => setAttempt((value) => value + 1),
  };
}
