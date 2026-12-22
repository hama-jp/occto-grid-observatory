"use client";

import { Panel, TimeChart, slotTable } from "@/components/ui/dashboard-ui";
import { chartTheme, selectedSlotMark, slotTooltip, timeAxis, valueAxis } from "@/lib/chart-options/shared";
import { ALL_AREAS } from "@/lib/dashboard-computations";
import type { JepxSpotPrice } from "@/lib/dashboard-types";

const formatPrice = (value: number | null) => (value === null ? "—" : `${value.toFixed(2)} 円/kWh`);

export function JepxPanel({ spot, area, slot, isDark, onSelectSlot }: {
  spot: JepxSpotPrice;
  area: string;
  slot: number;
  isDark: boolean;
  onSelectSlot: (slot: number) => void;
}) {
  const areaPrices = area === ALL_AREAS ? undefined : spot.areaPrices[area];
  const series = areaPrices
    ? { name: `${area}エリアプライス`, values: areaPrices }
    : { name: "システムプライス", values: spot.systemPrices };
  return (
    <Panel title={`JEPXスポット価格（${series.name}）`} table={() => slotTable([series], formatPrice)}>
      <TimeChart
        label={`${series.name}の推移`}
        height={220}
        onSelectSlot={onSelectSlot}
        option={{
          animation: false,
          tooltip: slotTooltip(isDark, formatPrice),
          grid: { top: 10, left: 4, right: 12, bottom: 2, containLabel: true },
          xAxis: timeAxis(isDark),
          yAxis: valueAxis(isDark),
          series: [{
            ...series, data: series.values, type: "line", step: "middle", symbol: "none",
            color: chartTheme(isDark).accent, lineStyle: { width: 2 }, markLine: selectedSlotMark(slot, isDark),
          }],
        }}
      />
    </Panel>
  );
}
