/** 需給・予備率チャート */

import type { AreaReserveSeries } from "../dashboard-types";
import { formatSlotRange, SLOT_START_LABELS } from "../dashboard-computations";
import { baseTooltip, chartTheme, formatMw, selectedSlotMark, slotTooltip, timeAxis, valueAxis } from "./shared";

export function buildAreaSupplyOption(series: AreaReserveSeries, publishedSlots: number, slot: number, isDark: boolean) {
  const theme = chartTheme(isDark);
  const mask = (values: number[]) => values.map((value, index) => (index < publishedSlots ? value : null));
  return {
    animation: false,
    tooltip: slotTooltip(isDark, formatMw),
    grid: { top: 10, left: 4, right: 8, bottom: 2, containLabel: true },
    xAxis: { ...timeAxis(isDark, true), boundaryGap: false },
    yAxis: valueAxis(isDark, { min: 0, splitNumber: 2 }),
    series: [
      {
        name: "供給力",
        type: "line",
        symbol: "none",
        color: theme.muted,
        lineStyle: { width: 2 },
        data: mask(series.supplyMw),
      },
      {
        name: "需要",
        type: "line",
        symbol: "none",
        color: theme.accent,
        lineStyle: { width: 2 },
        areaStyle: { opacity: 0.1 },
        data: mask(series.demandMw),
        markLine: selectedSlotMark(slot, isDark),
      },
    ],
  };
}

/** 色は状態を表すので、凡例で必ず区分名を添える */
export const RESERVE_PIECES = [
  { lt: 3, label: "3%未満", color: "#dc3c3d" },
  { gte: 3, lt: 5, label: "3〜5%", color: "#f18a59" },
  { gte: 5, lt: 8, label: "5〜8%", color: "#fbb315" },
  { gte: 8, lt: 15, label: "8〜15%", light: "#9dc8f7", dark: "#1757ac" },
  { gte: 15, label: "15%以上", light: "#e1eefc", dark: "#1c2a3d" },
] as const;

export function reservePieceColor(piece: (typeof RESERVE_PIECES)[number], isDark: boolean): string {
  return "color" in piece ? piece.color : isDark ? piece.dark : piece.light;
}

export function buildReserveHeatmapOption(
  rows: AreaReserveSeries[],
  metric: "block" | "area",
  publishedSlots: number,
  slot: number,
  isDark: boolean,
) {
  const theme = chartTheme(isDark);
  const label = metric === "block" ? "広域予備率" : "エリア予備率";
  const data = rows.flatMap((row, rowIndex) =>
    (metric === "block" ? row.blockReserveRate : row.reserveRate)
      .slice(0, publishedSlots)
      .map((value, index) => [index, rowIndex, value]),
  );
  return {
    animation: false,
    tooltip: {
      ...baseTooltip(isDark),
      formatter: ({ data: [index, row, value] }: { data: [number, number, number] }) =>
        `${rows[row]?.area}　${formatSlotRange(index)}<br/>${label} <b>${value.toFixed(1)}%</b>`,
    },
    grid: { top: 4, left: 4, right: 8, bottom: 4, containLabel: true },
    xAxis: { ...timeAxis(isDark), data: SLOT_START_LABELS },
    yAxis: {
      type: "category",
      inverse: true,
      data: rows.map((row) => row.area),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: theme.ink, fontSize: 12 },
    },
    visualMap: {
      show: false,
      type: "piecewise",
      dimension: 2,
      pieces: RESERVE_PIECES.map((piece) => ({
        ...("lt" in piece ? { lt: piece.lt } : {}),
        ...("gte" in piece ? { gte: piece.gte } : {}),
        color: reservePieceColor(piece, isDark),
      })),
    },
    series: [
      {
        type: "heatmap",
        data,
        itemStyle: { borderColor: theme.surface, borderWidth: 1 },
        markLine: selectedSlotMark(slot, isDark),
      },
    ],
  };
}
