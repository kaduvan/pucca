"use client";

import { useEffect, useState } from "react";
import type { DemoState } from "@/lib/types";

type Flash = { from?: string; to?: string; expires: number };

export function useOwnerFlashes(subscribe: (listener: () => void) => () => void, snapshot: () => DemoState) {
  const [flashes, setFlashes] = useState<Record<string, Flash>>({});
  useEffect(() => {
    let previous = snapshot().items;
    return subscribe(() => {
      const items = snapshot().items;
      if (items === previous) return;
      const oldById = new Map(previous.map((item) => [item.id, item]));
      previous = items;
      const changed: Record<string, Flash> = {};
      const expires = performance.now() + 4000;
      for (const item of items) {
        const old = oldById.get(item.id);
        if (old && old.owner_id !== item.owner_id) changed[item.id] = { from: old.owner_id, to: item.owner_id, expires };
      }
      if (Object.keys(changed).length) setFlashes((current) => ({ ...current, ...changed }));
    });
  }, [subscribe, snapshot]);

  useEffect(() => {
    const expirations = Object.values(flashes).map(({ expires }) => expires);
    if (!expirations.length) return;
    const timer = setTimeout(() => {
      const now = performance.now();
      setFlashes((current) => Object.fromEntries(Object.entries(current).filter(([, flash]) => flash.expires > now)));
    }, Math.max(1, Math.ceil(Math.min(...expirations) - performance.now())));
    return () => clearTimeout(timer);
  }, [flashes]);

  return flashes;
}
