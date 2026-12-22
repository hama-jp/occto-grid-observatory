"use client";

import { EmptyState, Legend, Panel, TimeChart, slotTable } from "@/components/ui/dashboard-ui";
import { buildSupplyDemandOption } from "@/lib/chart-options/generation";
import { chartTheme, formatMw, sourceColor } from "@/lib/chart-options/shared";
import { ALL_AREAS, buildDemandSeries, buildSourceSeries, sourceLabel, type DashboardModel } from "@/lib/dashboard-computations";
import { formatEnergyGwh } from "@/lib/formatters";

type SectionProps = {
  model: DashboardModel;
  area: string;
  slot: number;
  isDark: boolean;
  onSelectSlot: (slot: number) => void;
};

const areaLabel = (area: string) => (area === ALL_AREAS ? "全国" : area);

/** 需要（線）と公開対象ユニット出力（面）を同じ軸に重ね、公開データで説明できない差を見えるようにする */
export function SupplyDemandPanel({ model, area, slot, isDark, onSelectSlot }: SectionProps) {
  const sources = buildSourceSeries(model, area);
  const demand = buildDemandSeries(model, area);
  return (
    <Panel
      title={`需要と公開対象ユニットの出力（${areaLabel(area)}）`}
      testId="generation-trend-panel"
      note="塗りは10万kW以上の公開対象ユニットだけの出力です。需要との差には、太陽光・風力・小規模電源や、エリア間の受電・送電が含まれます。発電不足を示すものではありません。"
      table={() => slotTable([
        { name: "需要", values: demand },
        ...sources.map((series) => ({ name: sourceLabel(series.source), values: series.values })),
      ], formatMw)}
    >
      <Legend items={[
        { label: "需要", color: chartTheme(isDark).contrast, line: true },
        ...sources.map((series) => ({ label: sourceLabel(series.source), color: sourceColor(series.source, isDark) })),
      ]} />
      <TimeChart
        testId="generation-trend-chart"
        label={`${areaLabel(area)}の需要と電源別出力の推移`}
        height={320}
        option={buildSupplyDemandOption({ sources, demand, slot, isDark })}
        onSelectSlot={onSelectSlot}
      />
      {model.generationSlots < 48 ? <p className="mt-2 text-xs text-ink-2">発電実績は途中の時刻まで公表されています。以降は空白で表示します。</p> : null}
    </Panel>
  );
}

function BarRow({ label, color, value, max, detail, selected = false }: { label: string; color: string; value: number; max: number; detail: string; selected?: boolean }) {
  return (
    <li className="grid grid-cols-[6.25rem_minmax(0,1fr)_auto] items-center gap-3 py-1.5 text-sm">
      <span className={selected ? "font-bold" : ""}>{label}</span>
      <span className="h-3">
        <span className="block h-full rounded-r" style={{ width: `${(value / max) * 100}%`, minWidth: 1, backgroundColor: color }} />
      </span>
      <span className="min-w-[8.25rem] whitespace-nowrap text-right tabular-nums">{detail}</span>
    </li>
  );
}

export function SourceMixPanel({ model, area, isDark }: Pick<SectionProps, "model" | "area" | "isDark">) {
  const sources = buildSourceSeries(model, area).sort((a, b) => b.totalKwh - a.totalKwh);
  const total = sources.reduce((sum, series) => sum + series.totalKwh, 0);
  return (
    <Panel
      title={`公開対象ユニットの内訳（${areaLabel(area)}）`}
      testId="source-mix-panel"
      note="割合は公開対象ユニットの合計に対するものです。太陽光・風力などを含む実際の電源構成とは異なります。"
    >
      {total === 0 ? <EmptyState>このエリアの発電実績はありません。</EmptyState> : (
        <ul>
          {sources.map((series) => (
            <BarRow
              key={series.source}
              label={sourceLabel(series.source)}
              color={sourceColor(series.source, isDark)}
              value={series.totalKwh}
              max={sources[0].totalKwh}
              detail={`${formatEnergyGwh(series.totalKwh)}　${((series.totalKwh / total) * 100).toFixed(1)}%`}
            />
          ))}
          <li className="mt-2 flex justify-between border-t border-line pt-2 text-sm font-bold">
            <span>合計</span><span className="tabular-nums">{formatEnergyGwh(total)}</span>
          </li>
        </ul>
      )}
    </Panel>
  );
}

export function AreaGenerationPanel({ model, area, isDark }: Pick<SectionProps, "model" | "area" | "isDark">) {
  const theme = chartTheme(isDark);
  const rows = model.data.generation.areaTotals;
  return (
    <Panel title="エリア別の発電量" testId="area-generation-panel" note="発電所があるエリアで集計しています。発電した電力が、そのエリアで使われたとは限りません。">
      <ul>
        {rows.map((row) => (
          <BarRow
            key={row.area}
            label={row.area}
            color={area === ALL_AREAS || area === row.area ? theme.accent : theme.muted}
            value={row.totalKwh}
            max={Math.max(rows[0].totalKwh, 1)}
            detail={formatEnergyGwh(row.totalKwh)}
            selected={area === row.area}
          />
        ))}
      </ul>
    </Panel>
  );
}
