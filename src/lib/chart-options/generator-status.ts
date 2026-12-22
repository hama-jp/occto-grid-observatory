/** 発電ユニット 1 基の出力推移 */

import { chartTheme, formatMw, selectedSlotMark, slotTooltip, timeAxis, valueAxis } from "./shared";

export function buildUnitOption(valuesKwh: number[], publishedSlots: number, slot: number, isDark: boolean) {
  const theme = chartTheme(isDark);
  return {
    animation: false,
    tooltip: slotTooltip(isDark, formatMw),
    grid: { top: 10, left: 4, right: 12, bottom: 2, containLabel: true },
    xAxis: { ...timeAxis(isDark), boundaryGap: false },
    yAxis: valueAxis(isDark, { min: 0, splitNumber: 3 }),
    series: [
      {
        name: "出力（30分平均）",
        type: "line",
        symbol: "none",
        color: theme.accent,
        lineStyle: { width: 2 },
        areaStyle: { opacity: 0.1 },
        data: valuesKwh.map((value, index) => (index < publishedSlots ? (value * 2) / 1000 : null)),
        markLine: selectedSlotMark(slot, isDark),
      },
    ],
  };
}
