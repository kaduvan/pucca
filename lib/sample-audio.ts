import { maxAudioBytes } from "./sarvam/stt-contract";

export function sampleFallbackAllowed(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

export async function fetchSampleAudio(url: string, signal: AbortSignal): Promise<Blob | undefined> {
  try {
    const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(1500)]) });
    if (!response.ok || !response.headers.get("content-type")?.startsWith("audio/") ||
      Number(response.headers.get("content-length")) > maxAudioBytes) return undefined;
    const blob = await response.blob();
    return blob.size > 0 && blob.size <= maxAudioBytes ? blob : undefined;
  } catch {
    return undefined;
  }
}
