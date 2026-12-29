"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadJudgeProgress, saveJudgeProgress, type JudgeProgress, type JudgeStep } from "@/lib/judge-steps";
import type { DemoState } from "@/lib/types";

export function useJudgeProgress(subscribe: (listener: () => void) => () => void, snapshot: () => DemoState) {
  const [progress, setProgress] = useState(loadJudgeProgress);
  const latest = useRef(progress);
  const update = useCallback((next: JudgeProgress) => {
    latest.current = next;
    setProgress(next);
    saveJudgeProgress(next);
  }, []);
  const mark = useCallback((step: JudgeStep) => {
    if (!latest.current.completed.includes(step)) {
      update({ ...latest.current, completed: [...latest.current.completed, step] });
    }
  }, [update]);
  const closeStep = useCallback(() => mark("Close"), [mark]);

  useEffect(() => {
    let oldItems = snapshot().items;
    return subscribe(() => {
      const items = snapshot().items;
      if (items === oldItems) return;
      const previous = new Map(oldItems.map((item) => [item.id, item]));
      oldItems = items;
      for (const item of items) {
        const before = previous.get(item.id);
        if (!before && item.source === "notice") mark("Notice");
        if (!before && (item.source === "text" || item.source === "voice" || item.source === "sample")) mark("Dump");
        if (before && before.owner_id !== item.owner_id) mark("Reassign");
      }
    });
  }, [subscribe, snapshot, mark]);

  return { progress, closeStep, hide: () => update({ ...latest.current, hidden: true }) };
}
