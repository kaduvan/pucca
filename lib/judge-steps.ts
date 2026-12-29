export const judgeLabels = ["Dump", "Reassign", "Notice", "Close"] as const;
export type JudgeStep = typeof judgeLabels[number];
export type JudgeProgress = { completed: JudgeStep[]; hidden: boolean };
const key = "judge_steps";

export function loadJudgeProgress(): JudgeProgress {
  try {
    if (typeof window !== "undefined") {
      const value = JSON.parse(window.localStorage.getItem(key) ?? "null");
      if (value && Array.isArray(value.completed)) return {
        completed: judgeLabels.filter((step) => value.completed.includes(step)),
        hidden: value.hidden === true,
      };
    }
  } catch { /* A corrupt or inaccessible entry starts a new walkthrough. */ }
  return { completed: [], hidden: false };
}

export function saveJudgeProgress(progress: JudgeProgress) {
  try { if (typeof window !== "undefined") window.localStorage.setItem(key, JSON.stringify(progress)); }
  catch { /* The current view still keeps its progress. */ }
}

export function resetJudgeProgress() {
  try { if (typeof window !== "undefined") window.localStorage.removeItem(key); }
  catch { /* The current walkthrough is reset when its view remounts. */ }
}
