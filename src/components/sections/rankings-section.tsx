"use client";

import { memo, useMemo, useState } from "react";
import { DataTable, EmptyState, Panel, TimeChart } from "@/components/ui/dashboard-ui";
import { buildLineHeatmapOption } from "@/lib/chart-options/flows";
import { formatMw } from "@/lib/chart-options/shared";
import { ALL_AREAS, type DashboardModel } from "@/lib/dashboard-computations";
import { formatVoltageKv } from "@/lib/formatters";
import { parseDirection } from "@/lib/geo-coordinates";
import { CONTROL_CLASS } from "@/lib/styles";

const PAGE_SIZE = 25;
const HEATMAP_ROWS = 15;

const SORTS = {
  peak: "当日最大が大きい順",
  range: "1日の変動幅が大きい順",
  current: "選択時刻の潮流が大きい順",
} as const;

export const LineExplorer = memo(function LineExplorer({ model, area, slot, isDark, isMobile, onSelectSlot }: {
  model: DashboardModel;
  area: string;
  slot: number;
  isDark: boolean;
  isMobile: boolean;
  onSelectSlot: (slot: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<keyof typeof SORTS>("peak");
  const [limit, setLimit] = useState(PAGE_SIZE);

  const lines = useMemo(
    () => model.data.flows.lineSeries.map((line) => {
      const values = line.values.slice(0, model.flowSlots);
      return { ...line, rangeMw: values.length ? Math.max(...values) - Math.min(...values) : 0 };
    }),
    [model],
  );
  const needle = query.normalize("NFKC").trim().toLowerCase();
  const score = (line: (typeof lines)[number]) =>
    sort === "peak" ? line.peakAbsMw : sort === "range" ? line.rangeMw : Math.abs(line.values[slot] ?? 0);
  const matched = lines
    .filter((line) => (area === ALL_AREAS || line.area === area) &&
      (needle === "" || `${line.lineName} ${line.positiveDirection}`.normalize("NFKC").toLowerCase().includes(needle)))
    .sort((a, b) => score(b) - score(a));
  const published = slot < model.flowSlots;
  const top = matched.slice(0, HEATMAP_ROWS);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          aria-label="送電線を検索"
          placeholder="送電線・変電所名で検索"
          className={`${CONTROL_CLASS} w-full sm:w-64`}
          value={query}
          onChange={(event) => { setQuery(event.target.value); setLimit(PAGE_SIZE); }}
        />
        <select aria-label="並び順" className={CONTROL_CLASS} value={sort} onChange={(event) => setSort(event.target.value as keyof typeof SORTS)}>
          {Object.entries(SORTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <span className="text-xs text-ink-2">{matched.length}線</span>
      </div>
      <Panel
        title={`送電線の潮流の推移（上位${top.length}線）`}
        testId="line-heatmap-panel"
        note="色は流れる向きと大きさを示します。青は公表データで定義された正方向、赤は逆方向です。赤は異常や混雑を意味しません。"
      >
        {top.length === 0 ? <EmptyState>条件に合う送電線はありません。</EmptyState> : (
          <TimeChart
            testId="line-heatmap"
            label="送電線の潮流ヒートマップ"
            height={top.length * 24 + 70}
            option={buildLineHeatmapOption(top, model.flowSlots, slot, isMobile, isDark)}
            onSelectSlot={onSelectSlot}
          />
        )}
      </Panel>
      <Panel title="送電線の一覧" slot={slot} testId="line-table-panel" note="「流れ」は選択時刻に実際に流れている向きです。">
        <DataTable
          columns={[{ label: "送電線" }, { label: "潮流", numeric: true }, { label: "流れ" }, { label: "エリア" }, { label: "電圧" }, { label: "当日最大", numeric: true }, { label: "変動幅", numeric: true }]}
          rows={matched.slice(0, limit).map((line) => {
            const value = published ? line.values[slot] : null;
            const direction = parseDirection(line.positiveDirection);
            const route = value == null || value === 0
              ? "—"
              : direction
                ? value > 0 ? `${direction.source} → ${direction.target}` : `${direction.target} → ${direction.source}`
                : `${line.positiveDirection}${value < 0 ? "（逆方向）" : ""}`;
            return [
              <span key="name" className="font-medium">{line.lineName}</span>,
              formatMw(value == null ? null : Math.abs(value)),
              route,
              line.area,
              formatVoltageKv(line.voltageKv) || "—",
              formatMw(line.peakAbsMw),
              formatMw(line.rangeMw),
            ];
          })}
        />
        {matched.length > limit ? (
          <button type="button" className={`${CONTROL_CLASS} mt-3 w-full`} onClick={() => setLimit(limit + 50)}>
            さらに表示（残り{matched.length - limit}線）
          </button>
        ) : null}
      </Panel>
    </>
  );
});
