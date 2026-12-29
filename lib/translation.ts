export const mayuraLimit = 1000;
export const mayuraLanguages = ["bn-IN", "en-IN", "gu-IN", "hi-IN", "kn-IN", "ml-IN", "mr-IN", "od-IN", "pa-IN", "ta-IN", "te-IN"] as const;
export type TranslationLanguage = typeof mayuraLanguages[number];
export type TranslationSource = TranslationLanguage | "auto";

export function briefTranslationTarget(profileId?: string, language?: string): TranslationLanguage | undefined {
  if (profileId === "paati" || language === "தமிழ்") return "ta-IN";
  if (language === "Hinglish") return "hi-IN";
}

const cached = new Map<string, Promise<string>>();

export function translateText(text: string, source: TranslationSource, target: TranslationLanguage): Promise<string> {
  if (source === target || !text.trim()) return Promise.resolve(text);
  const key = JSON.stringify([text, source, target]);
  const previous = cached.get(key);
  if (previous) {
    cached.delete(key);
    cached.set(key, previous);
    return previous;
  }

  const request = (async () => {
    const response = await fetch("/api/sarvam/translate", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, source_lang: source, target_lang: target }),
      signal: AbortSignal.timeout(14_000),
    });
    const result = await response.json();
    if (!response.ok || typeof result.translated_text !== "string" || !result.translated_text.trim()) {
      throw new Error("Translation unavailable.");
    }
    return result.translated_text as string;
  })();
  cached.set(key, request);
  if (cached.size > 120) {
    const oldest = cached.keys().next().value;
    if (oldest !== undefined) cached.delete(oldest);
  }
  void request.catch(() => { if (cached.get(key) === request) cached.delete(key); });
  return request;
}
