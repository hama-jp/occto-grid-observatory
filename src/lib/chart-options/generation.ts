/** 発電系チャート。単位は MW（30 分平均）で統一する。 */

import { buildSourceSeries, sourceLabel } from "../dashboard-computations";
import { chartTheme, formatMw, selectedSlotMark, slotTooltip, sourceColor, timeAxis, valueAxis } from "./shared";

export function buildSupplyDemandOption(params: {
  sources: ReturnType<typeof buildSourceSeries>;
  demand: Array<number | null>;
  slot: number;
  isDark: boolean;
}) {
  const { sources, demand, slot, isDark } = params;
  const theme = chartTheme(isDark);
  return {
    animation: false,
    tooltip: slotTooltip(isDark, formatMw, (index) => {
      const values = sources.map((series) => series.values[index]);
      const need = demand[index];
      if (need == null || values.length === 0 || values.some((value) => value == null)) return "";
      const generated = values.reduce<number>((total, value) => total + (value ?? 0), 0);
      return `<div style="margin-top:4px;padding-top:4px;border-top:1px solid ${theme.grid};display:flex;justify-content:space-between;gap:16px"><span>公開対象ユニット計</span><b>${formatMw(generated)}（需要比 ${Math.round((generated / need) * 100)}%）</b></div>`;
    }),
    grid: { top: 12, left: 8, right: 12, bottom: 4, containLabel: true },
    xAxis: { ...timeAxis(isDark), boundaryGap: false },
    yAxis: valueAxis(isDark, { min: 0 }),
    series: [
      ...sources.map((series) => ({
        name: sourceLabel(series.source),
        type: "line",
        stack: "generation",
        symbol: "none",
        color: sourceColor(series.source, isDark),
        // 2px の面間スペースとして背景色の線を引く
        lineStyle: { width: 1, color: theme.surface },
        areaStyle: { opacity: 0.88 },
        emphasis: { disabled: true },
        data: series.values,
      })),
      {
        name: "需要",
        type: "line",
        symbol: "none",
        color: theme.contrast,
        lineStyle: { width: 2.5, color: theme.contrast },
        emphasis: { disabled: true },
        data: demand,
        z: 5,
        markLine: selectedSlotMark(slot, isDark),
      },
    ],
  };
}
