/** 全チャート共通のテーマと軸定義 */

import { SOURCE_STYLES } from "../constants";
import { SLOT_START_LABELS, formatSlotRange } from "../dashboard-computations";

export function chartTheme(isDark: boolean) {
  return isDark
    ? {
        surface: "#17191d", ink: "#eceef1", ink2: "#a3aab5", grid: "#2a2d33", baseline: "#474c55",
        accent: "#338ced", muted: "#5b626d", contrast: "#eceef1", danger: "#eb6263",
        rampLow: "#1c2a3d", rampHigh: "#84b9f3", divergingMid: "#33363c",
      }
    : {
        surface: "#ffffff", ink: "#15181d", ink2: "#5c6470", grid: "#e9ebee", baseline: "#c3c8cf",
        accent: "#257de0", muted: "#a9b0ba", contrast: "#15181d", danger: "#dc3c3d",
        rampLow: "#e9f2fd", rampHigh: "#0f4a96", divergingMid: "#f1f2f4",
      };
}

export function sourceColor(source: string, isDark: boolean): string {
  const style = SOURCE_STYLES.find((item) => item.source === source) ?? SOURCE_STYLES[SOURCE_STYLES.length - 1];
  return isDark ? style.dark : style.light;
}

/** 地内潮流の大きさ（0–1）を単一色相の濃淡に変換する */
export function flowRampColor(magnitude: number, isDark: boolean): string {
  const steps = isDark
    ? ["#1757ac", "#2370cd", "#338ced", "#6aabf1", "#b6d5f8"]
    : ["#84b9f3", "#519ced", "#257de0", "#1757ac", "#0e3d7e"];
  // 大半の線は最大値より大幅に小さいので、平方根で低い側の差を見えるようにする
  const index = Math.floor(Math.sqrt(Math.min(1, Math.max(0, magnitude))) * steps.length);
  return steps[Math.min(index, steps.length - 1)];
}

const mwFmt = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 0 });
export const formatMw = (value: number | null | undefined): string =>
  value == null ? "—" : `${mwFmt.format(Object.is(Math.round(value), -0) ? 0 : value)} MW`;

export function timeAxis(isDark: boolean, compact = false) {
  const theme = chartTheme(isDark);
  return {
    type: "category" as const,
    data: SLOT_START_LABELS,
    axisLine: { lineStyle: { color: theme.baseline } },
    axisTick: { show: false },
    axisLabel: {
      color: theme.ink2,
      fontSize: 11,
      interval: (index: number) => index % (compact ? 16 : 8) === 0,
    },
  };
}

export function valueAxis(isDark: boolean, overrides: Record<string, unknown> = {}) {
  const theme = chartTheme(isDark);
  return {
    type: "value" as const,
    axisLabel: { color: theme.ink2, fontSize: 11, formatter: (value: number) => mwFmt.format(value) },
    splitLine: { lineStyle: { color: theme.grid } },
    splitNumber: 4,
    ...overrides,
  };
}

export function baseTooltip(isDark: boolean) {
  const theme = chartTheme(isDark);
  return {
    backgroundColor: theme.surface,
    borderColor: theme.grid,
    textStyle: { color: theme.ink, fontSize: 12 },
    confine: true,
  };
}

type AxisTooltipParam = { dataIndex: number; seriesName: string; value: number | null; color: string };

/** 縦線に沿って全系列の値を出すツールチップ。見出しは必ず 30 分の範囲で示す。 */
export function slotTooltip(
  isDark: boolean,
  format: (value: number | null) => string,
  footer?: (slot: number) => string,
) {
  const theme = chartTheme(isDark);
  return {
    ...baseTooltip(isDark),
    trigger: "axis" as const,
    axisPointer: { type: "line" as const, lineStyle: { color: theme.ink2, width: 1 } },
    formatter: (params: AxisTooltipParam[]) => {
      const slot = params[0]?.dataIndex ?? 0;
      const rows = params
        .map(
          (item) =>
            `<div style="display:flex;gap:16px;justify-content:space-between"><span><span style="display:inline-block;width:10px;height:3px;border-radius:2px;margin-right:6px;vertical-align:middle;background:${item.color}"></span>${escapeHtml(item.seriesName)}</span><b>${format(item.value ?? null)}</b></div>`,
        )
        .join("");
      return `<div style="margin-bottom:4px;color:${theme.ink2}">${formatSlotRange(slot)}</div>${rows}${footer?.(slot) ?? ""}`;
    },
  };
}

export function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

/** 選択中のコマを示す縦線 */
export function selectedSlotMark(slot: number, isDark: boolean) {
  return {
    silent: true,
    symbol: "none",
    animation: false,
    label: { show: false },
    lineStyle: { color: chartTheme(isDark).ink, type: "solid" as const, width: 1.5, opacity: 0.55 },
    data: [{ xAxis: slot }],
  };
}
