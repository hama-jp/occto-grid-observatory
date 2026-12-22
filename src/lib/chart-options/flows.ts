/** 地内送電線の潮流チャート */

import type { LineSeries } from "../dashboard-types";
import { formatSlotRange } from "../dashboard-computations";
import { baseTooltip, chartTheme, escapeHtml, formatMw, selectedSlotMark, timeAxis } from "./shared";

export function buildLineHeatmapOption(lines: LineSeries[], publishedSlots: number, slot: number, isMobile: boolean, isDark: boolean) {
  const theme = chartTheme(isDark);
  const max = Math.max(...lines.map((line) => line.peakAbsMw), 1);
  return {
    animation: false,
    tooltip: {
      ...baseTooltip(isDark),
      formatter: ({ data: [index, row, value] }: { data: [number, number, number] }) => {
        const line = lines[row];
        return line
          ? `${escapeHtml(line.area)} | ${escapeHtml(line.lineName)}<br/>${formatSlotRange(index)}: <b>${formatMw(value)}</b><br/>正方向: ${escapeHtml(line.positiveDirection)}`
          : "";
      },
    },
    grid: { top: 4, left: 4, right: 8, bottom: 44, containLabel: true },
    xAxis: timeAxis(isDark, isMobile),
    yAxis: {
      type: "category",
      inverse: true,
      data: lines.map((line) => (isMobile ? line.lineName : `${line.area}  ${line.lineName}`)),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: theme.ink, fontSize: 11, width: isMobile ? 88 : 190, overflow: "truncate" },
    },
    // 実データの最大値に合わせた左右対称の目盛り。0 が中間色になる。
    visualMap: {
      min: -max,
      max,
      calculable: false,
      orient: "horizontal",
      left: "center",
      bottom: 0,
      itemWidth: 10,
      itemHeight: isMobile ? 80 : 160,
      text: [`正方向 ${formatMw(max)}`, `逆方向 ${formatMw(max)}`],
      textStyle: { color: theme.ink2, fontSize: 11 },
      inRange: { color: ["#dc3c3d", theme.divergingMid, isDark ? "#519ced" : "#1b64be"] },
    },
    series: [
      {
        type: "heatmap",
        data: lines.flatMap((line, row) => line.values.slice(0, publishedSlots).map((value, index) => [index, row, value])),
        markLine: selectedSlotMark(slot, isDark),
      },
    ],
  };
}
