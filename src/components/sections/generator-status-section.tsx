"use client";

import { Fragment, useMemo, useState } from "react";
import { EmptyState, Panel, TimeChart } from "@/components/ui/dashboard-ui";
import { buildUnitOption } from "@/lib/chart-options/generator-status";
import { formatMw } from "@/lib/chart-options/shared";
import { ALL_AREAS, buildUnitLabel, compareSourceOrder, sourceLabel, unitPeakMw, type DashboardModel } from "@/lib/dashboard-computations";
import { numberFmt } from "@/lib/formatters";
import { CONTROL_CLASS } from "@/lib/styles";

const PAGE_SIZE = 25;

export function UnitExplorer({ model, area, slot, isDark, onSelectSlot }: {
  model: DashboardModel;
  area: string;
  slot: number;
  isDark: boolean;
  onSelectSlot: (slot: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("all");
  const [showStopped, setShowStopped] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [openKey, setOpenKey] = useState<string | null>(null);

  const units = useMemo(
    () => (model.data.generation.unitSeries ?? []).map((unit) => ({
      ...unit,
      key: `${unit.area}|${unit.plantName}|${unit.unitName}`,
      label: buildUnitLabel(unit.plantName, unit.unitName),
      peakMw: unitPeakMw(unit),
    })),
    [model],
  );
  const inArea = units.filter((unit) => area === ALL_AREAS || unit.area === area);
  const sources = Array.from(new Set(units.map((unit) => unit.sourceType))).sort(compareSourceOrder);
  const needle = query.normalize("NFKC").trim().toLowerCase();
  const matched = inArea.filter((unit) =>
    (source === "all" || unit.sourceType === source) &&
    (needle === "" || unit.label.normalize("NFKC").toLowerCase().includes(needle)));
  const stoppedCount = matched.filter((unit) => unit.dailyKwh === 0).length;
  const visible = showStopped ? matched : matched.filter((unit) => unit.dailyKwh > 0);
  const published = slot < model.generationSlots;

  return (
    <Panel
      title={`発電ユニット（${area === ALL_AREAS ? "全国" : area}）`}
      testId="unit-panel"
      scope={false}
      note="「当日最大」はこの日の30分平均の最大値で、定格出力（設備の最大能力）ではありません。行を選ぶと出力の推移を表示します。"
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          aria-label="発電所を検索"
          placeholder="発電所名で検索"
          className={`${CONTROL_CLASS} w-full sm:w-60`}
          value={query}
          onChange={(event) => { setQuery(event.target.value); setLimit(PAGE_SIZE); }}
        />
        <select aria-label="発電方式" className={CONTROL_CLASS} value={source} onChange={(event) => { setSource(event.target.value); setLimit(PAGE_SIZE); }}>
          <option value="all">すべての方式</option>
          {sources.map((item) => <option key={item} value={item}>{sourceLabel(item)}</option>)}
        </select>
        <label className="flex h-9 items-center gap-2 text-sm">
          <input type="checkbox" checked={showStopped} onChange={(event) => setShowStopped(event.target.checked)} className="h-4 w-4 accent-accent" />
          発電量0のユニットも表示（{stoppedCount}）
        </label>
        <span className="ml-auto text-xs text-ink-2">{visible.length}件</span>
      </div>
      {visible.length === 0 ? <EmptyState>条件に合うユニットはありません。</EmptyState> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-ink-2">
                <th className="px-2 py-2 font-medium">発電所・ユニット</th>
                <th className="hidden px-2 py-2 font-medium md:table-cell">エリア</th>
                <th className="hidden px-2 py-2 font-medium md:table-cell">方式</th>
                <th className="whitespace-nowrap px-2 py-2 text-right font-medium">選択時刻</th>
                <th className="hidden whitespace-nowrap px-2 py-2 text-right font-medium sm:table-cell">当日最大</th>
                <th className="whitespace-nowrap px-2 py-2 text-right font-medium">日量</th>
              </tr>
            </thead>
            <tbody>
              {visible.slice(0, limit).map((unit) => {
                const open = openKey === unit.key;
                return (
                  <Fragment key={unit.key}>
                    <tr className={`border-b border-line ${open ? "bg-sunken" : ""}`}>
                      <td className="px-2 py-1.5">
                        <button type="button" aria-expanded={open} onClick={() => setOpenKey(open ? null : unit.key)} className="text-left font-medium hover:text-accent">
                          <span aria-hidden="true" className={`mr-1.5 inline-block text-ink-2 transition-transform ${open ? "rotate-90" : ""}`}>›</span>
                          {unit.label}
                          <span className="block pl-3.5 text-xs font-normal text-ink-2 md:hidden">{unit.area}・{sourceLabel(unit.sourceType)}</span>
                        </button>
                      </td>
                      <td className="hidden whitespace-nowrap px-2 py-1.5 md:table-cell">{unit.area}</td>
                      <td className="hidden whitespace-nowrap px-2 py-1.5 text-ink-2 md:table-cell">{sourceLabel(unit.sourceType)}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{formatMw(published && unit.values.length ? (unit.values[slot] * 2) / 1000 : null)}</td>
                      <td className="hidden whitespace-nowrap px-2 py-1.5 text-right tabular-nums sm:table-cell">{formatMw(unit.peakMw)}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{numberFmt.format(Math.round(unit.dailyKwh / 1000))} MWh</td>
                    </tr>
                    {open ? (
                      <tr className="border-b border-line bg-sunken">
                        <td colSpan={6} className="p-3">
                          {unit.values.length ? (
                            <TimeChart label={`${unit.label}の出力推移`} height={180} option={buildUnitOption(unit.values, model.generationSlots, slot, isDark)} onSelectSlot={onSelectSlot} />
                          ) : <EmptyState>この日は30分ごとの値がありません。</EmptyState>}
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {visible.length > limit ? (
        <button type="button" className={`${CONTROL_CLASS} mt-3 w-full`} onClick={() => setLimit(limit + 50)}>
          さらに表示（残り{visible.length - limit}件）
        </button>
      ) : null}
    </Panel>
  );
}
