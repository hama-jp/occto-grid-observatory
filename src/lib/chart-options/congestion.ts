/** 連系線の推移チャート。縦軸は 0 を中心に正負で向きを表す。 */

import { describeFlow, type IntertieFence, type IntertieLine } from "../dashboard-computations";
import { chartTheme, formatMw, selectedSlotMark, slotTooltip, timeAxis, valueAxis } from "./shared";

export function buildIntertieOption(line: IntertieLine, slot: number, isDark: boolean) {
  const theme = chartTheme(isDark);
  const limit = Math.max(line.referenceCapacityMw, line.peakAbsMw ?? 0);
  return {
    animation: false,
    tooltip: slotTooltip(isDark, (value) => {
      if (value == null) return "—";
      const flow = describeFlow(line, value);
      return `${flow.from} → ${flow.to} ${formatMw(flow.absMw)}`;
    }),
    grid: { top: 10, left: 4, right: 8, bottom: 2, containLabel: true },
    xAxis: { ...timeAxis(isDark, true), boundaryGap: false, axisLine: { onZero: false, show: false } },
    yAxis: valueAxis(isDark, { min: -limit, max: limit, interval: limit }),
    series: [
      {
        name: line.shortName,
        type: "line",
        symbol: "none",
        color: theme.accent,
        lineStyle: { width: 2 },
        areaStyle: { opacity: 0.12, origin: 0 },
        data: line.values,
        markLine: selectedSlotMark(slot, isDark),
      },
    ],
  };
}

export function buildFenceOption(fence: IntertieFence, slot: number, isDark: boolean) {
  const theme = chartTheme(isDark);
  return {
    animation: false,
    tooltip: slotTooltip(isDark, formatMw),
    grid: { top: 10, left: 4, right: 8, bottom: 2, containLabel: true },
    xAxis: { ...timeAxis(isDark, true), boundaryGap: false, axisLine: { onZero: false, show: false } },
    yAxis: valueAxis(isDark, { splitNumber: 2 }),
    series: [
      {
        name: "公表値",
        type: "line",
        symbol: "none",
        color: theme.ink2,
        lineStyle: { width: 2 },
        data: fence.values,
        markLine: selectedSlotMark(slot, isDark),
      },
    ],
  };
}
