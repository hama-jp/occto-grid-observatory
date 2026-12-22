"use client";

import { useEffect, useState } from "react";

/** 再生中、一定間隔で次のコマへ進める */
export function usePlayback(slot: number, lastSlot: number, onChange: (slot: number) => void) {
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => onChange(slot >= lastSlot ? 0 : slot + 1), 700);
    return () => clearTimeout(timer);
  }, [playing, slot, lastSlot, onChange]);

  return { playing, setPlaying };
}
