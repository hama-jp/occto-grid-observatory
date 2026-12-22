"use client";

import { useState } from "react";
import { DataTable, EmptyState, Legend, Panel, ReserveRate, TimeChart, slotTable } from "@/components/ui/dashboard-ui";
import {
  buildAreaSupplyOption,
  buildReserveHeatmapOption,
  RESERVE_PIECES,
  reservePieceColor,
} from "@/lib/chart-options/reserves";
import { chartTheme, formatMw } from "@/lib/chart-options/shared";
import { ALL_AREAS, buildAreaSnapshot, formatSlotRange, type DashboardModel, type NetImport } from "@/lib/dashboard-computations";
import { CONTROL_CLASS } from "@/lib/styles";

type SectionProps = {
  model: DashboardModel;
  area: string;
  slot: number;
  isDark: boolean;
  onSelectArea: (area: string) => void;
  onSelectSlot: (slot: number) => void;
};

function NetImportCell({ net }: { net: NetImport }) {
  if (net.valueMw === null) return <span className="text-ink-2">{net.reason}</span>;
  return <>{net.valueMw >= 0 ? "受電" : "送電"} {formatMw(Math.abs(net.valueMw))}</>;
}

export function AreaTable({ model, area, slot, onSelectArea }: Pick<SectionProps, "model" | "area" | "slot" | "onSelectArea">) {
  return (
    <Panel title="エリア別の状況" slot={slot} testId="area-table">
      <DataTable
        columns={[
          { label: "エリア" },
          { label: "需要", numeric: true },
          { label: "供給力", numeric: true },
          { label: "広域予備率", numeric: true },
          { label: "エリア予備率", numeric: true },
          { label: "公開対象ユニット出力", numeric: true },
          { label: "需要比", numeric: true },
          { label: "連系線の差引", numeric: true },
        ]}
        rows={model.areas.map((name) => {
          const row = buildAreaSnapshot(model, name, slot);
          return [
            <button
              key="area"
              type="button"
              aria-pressed={name === area}
              onClick={() => onSelectArea(name)}
              className={`-mx-1 rounded px-1 py-0.5 hover:underline ${name === area ? "bg-accent-soft font-bold text-accent" : "font-medium"}`}
            >
              {name}
            </button>,
            formatMw(row.demandMw),
            formatMw(row.supplyMw),
            <ReserveRate key="block" rate={row.blockReserveRate} />,
            row.areaReserveRate === null ? "—" : `${row.areaReserveRate.toFixed(1)}%`,
            formatMw(row.generationMw),
            row.generationToDemand === null ? "—" : `${Math.round(row.generationToDemand)}%`,
            <NetImportCell key="net" net={row.netImport} />,
          ];
        })}
      />
    </Panel>
  );
}

export function ReserveHeatmap({ model, slot, isDark, onSelectSlot }: Pick<SectionProps, "model" | "slot" | "isDark" | "onSelectSlot">) {
  const [metric, setMetric] = useState<"block" | "area">("block");
  const rows = Array.from(model.reserveByArea.values());
  return (
    <Panel
      title="予備率の推移"
      testId="reserve-panel"
      note={metric === "block"
        ? "広域予備率は、連系線で融通し合えるエリアを1ブロックとして計算した値です。同じブロックのエリアは同じ値になります。需給のひっ迫は、こちらで判断します。"
        : "エリア予備率は、他エリアからの融通枠を考えずにエリア単独で計算した値です。低い、またはマイナスでも、直ちに供給不足を意味しません。"}
      actions={
        <select aria-label="予備率の種類" className={CONTROL_CLASS} value={metric} onChange={(event) => setMetric(event.target.value as "block" | "area")}>
          <option value="block">広域予備率</option>
          <option value="area">エリア予備率</option>
        </select>
      }
      table={() => ({
        columns: [{ label: "時刻" }, ...rows.map((row) => ({ label: row.area, numeric: true }))],
        rows: Array.from({ length: model.reserveSlots }, (_, index) => [
          formatSlotRange(index),
          ...rows.map((row) => `${((metric === "block" ? row.blockReserveRate : row.reserveRate)[index] ?? 0).toFixed(1)}%`),
        ]),
      })}
    >
      {rows.length === 0 ? <EmptyState>この日の予備率データはありません。</EmptyState> : (
        <>
          <Legend items={RESERVE_PIECES.map((piece) => ({ label: piece.label, color: reservePieceColor(piece, isDark) }))} />
          <TimeChart
            testId="reserve-heatmap"
            label={`${metric === "block" ? "広域予備率" : "エリア予備率"}のエリア別推移`}
            height={300}
            option={buildReserveHeatmapOption(rows, metric, model.reserveSlots, slot, isDark)}
            onSelectSlot={onSelectSlot}
          />
        </>
      )}
    </Panel>
  );
}

export function AreaSupplyCharts({ model, area, slot, isDark, onSelectSlot }: SectionProps) {
  const theme = chartTheme(isDark);
  const names = area === ALL_AREAS ? model.areas : [area];
  const rows = names.flatMap((name) => model.reserveByArea.get(name) ?? []);
  return (
    <Panel
      title="需要と供給力"
      testId="supply-panel"
      note="供給力は「供給できる上限」で、実際の発電量ではありません。縦軸の範囲はエリアごとに異なるため、エリア間の大小は上の表で比べてください。"
      table={() => slotTable(rows.flatMap((row) => [
        { name: `${row.area} 需要`, values: row.demandMw },
        { name: `${row.area} 供給力`, values: row.supplyMw },
      ]), formatMw)}
    >
      <Legend items={[{ label: "需要", color: theme.accent, line: true }, { label: "供給力", color: theme.muted, line: true }]} />
      {rows.length === 0 ? <EmptyState>この日の需給データはありません。</EmptyState> : (
        <div className={`grid gap-x-6 gap-y-5 ${rows.length > 1 ? "sm:grid-cols-2 xl:grid-cols-3" : ""}`}>
          {rows.map((row) => (
            <div key={row.area} className="min-w-0">
              <h3 className="text-sm font-bold">
                {row.area}
                <span className="ml-2 font-normal tabular-nums text-ink-2">{formatMw(row.demandMw[slot])}</span>
              </h3>
              <TimeChart
                label={`${row.area}の需要と供給力の推移`}
                height={rows.length > 1 ? 150 : 320}
                option={buildAreaSupplyOption(row, model.reserveSlots, slot, isDark)}
                onSelectSlot={onSelectSlot}
              />
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
