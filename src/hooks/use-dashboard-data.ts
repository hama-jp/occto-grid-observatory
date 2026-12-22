"use client";

import { useEffect, useMemo, useState } from "react";
import type { DashboardData } from "@/lib/dashboard-types";
import { buildDashboardModel } from "@/lib/dashboard-computations";
import { toDateStamp } from "@/lib/formatters";

/**
 * 対象日のデータを読み込む。読み込み中・失敗時は直前の日のデータを保持し、
 * 表示中の日付は必ず data.meta.targetDate（実際に描画している日）を使う。
 */
export function useDashboardData(initialData: DashboardData, availableDates: string[], requestedDate: string | null) {
  const [data, setData] = useState(initialData);
  const [failedDate, setFailedDate] = useState<string | null>(null);

  const dates = useMemo(
    () => Array.from(new Set([...availableDates, initialData.meta.targetDate])).sort(),
    [availableDates, initialData.meta.targetDate],
  );
  const latestDate = dates[dates.length - 1];
  const wantedDate = requestedDate ?? initialData.meta.targetDate;
  const isAvailable = dates.includes(wantedDate);
  const needsLoad = isAvailable && wantedDate !== data.meta.targetDate;

  useEffect(() => {
    if (!needsLoad) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
        const response = await fetch(`${base}/data/normalized/dashboard-${toDateStamp(wantedDate)}.json`, {
          cache: "no-cache",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const next = (await response.json()) as DashboardData;
        if (controller.signal.aborted) return;
        setData(next);
        setFailedDate(null);
      } catch {
        if (!controller.signal.aborted) setFailedDate(wantedDate);
      }
    };
    void load();
    return () => controller.abort();
  }, [needsLoad, wantedDate]);

  const model = useMemo(() => buildDashboardModel(data), [data]);
  const failed = failedDate === wantedDate && needsLoad;
  const error = !isAvailable
    ? `${wantedDate} のデータはありません。${data.meta.targetDate} を表示しています。`
    : failed
      ? `${wantedDate} のデータを読み込めませんでした。${data.meta.targetDate} を表示しています。`
      : null;

  return { model, dates, latestDate, isLoading: needsLoad && !failed, error };
}
