"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

/**
 * 画面の状態を URL のクエリに保持する。再読込や共有で同じ表示を再現できる。
 * スライダー操作で履歴 API を呼びすぎないよう、URL への書き込みだけ遅延させる。
 */
let search: string | null = null;
let writeTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

const getSnapshot = (): string => (search ??= window.location.search);
const getServerSnapshot = (): string => "";

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export type UrlPatch = Record<string, string | null>;

export function useUrlState() {
  const current = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const params = useMemo(() => new URLSearchParams(current), [current]);

  const update = useCallback((patch: UrlPatch) => {
    const next = new URLSearchParams(getSnapshot());
    Object.entries(patch).forEach(([key, value]) => (value === null ? next.delete(key) : next.set(key, value)));
    const query = next.toString();
    search = query ? `?${query}` : "";
    listeners.forEach((listener) => listener());
    clearTimeout(writeTimer);
    writeTimer = setTimeout(() => {
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${search ?? ""}`);
    }, 250);
  }, []);

  return { params, update };
}
