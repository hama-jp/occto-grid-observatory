"use client";

import { useRef, useState, type ReactNode } from "react";
import type { EChartsType } from "echarts";
import { ChartErrorBoundary } from "@/components/ui/error-boundary";
import { ResponsiveECharts } from "@/components/ui/responsive-echarts";
import { formatSlotRange, reserveLevel, SLOT_COUNT } from "@/lib/dashboard-computations";

export type TableColumn = { label: string; numeric?: boolean };
export type TableData = { columns: TableColumn[]; rows: ReactNode[][] };

/** その数値が「どの時点・どの期間」のものかを示すラベル。全パネル・全 KPI に付ける。 */
export function ScopeBadge({ slot }: { slot?: number }) {
  return slot === undefined ? (
    <span className="whitespace-nowrap rounded-md bg-sunken px-1.5 py-0.5 text-xs text-ink-2">1日分</span>
  ) : (
    <span className="whitespace-nowrap rounded-md bg-accent-soft px-1.5 py-0.5 text-xs tabular-nums text-accent">
      {formatSlotRange(slot)}
    </span>
  );
}

export function Panel({
  title,
  slot,
  scope = true,
  note,
  actions,
  table,
  testId,
  className = "",
  children,
}: {
  title: string;
  /** 指定すると「選択時刻の値」、省略すると「1日分」と表示する */
  slot?: number;
  scope?: boolean;
  note?: ReactNode;
  actions?: ReactNode;
  /** チャートと同じ内容の表。指定すると切替ボタンが付く */
  table?: () => TableData;
  testId?: string;
  className?: string;
  children: ReactNode;
}) {
  const [showTable, setShowTable] = useState(false);
  return (
    <section data-testid={testId} className={`min-w-0 rounded-xl border border-line bg-surface p-4 md:p-5 ${className}`}>
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="text-base font-bold">{title}</h2>
        {scope ? <ScopeBadge slot={slot} /> : null}
        <div className="ml-auto flex items-center gap-2">
          {actions}
          {table ? (
            <button
              type="button"
              aria-pressed={showTable}
              onClick={() => setShowTable((value) => !value)}
              className="rounded-md px-2 py-1 text-xs text-accent hover:bg-accent-soft"
            >
              {showTable ? "グラフで見る" : "表で見る"}
            </button>
          ) : null}
        </div>
      </div>
      {note ? <p className="mb-3 max-w-[72ch] text-[13px] text-ink-2">{note}</p> : null}
      <ChartErrorBoundary sectionName={title}>
        {showTable && table ? <DataTable {...table()} maxHeight /> : children}
      </ChartErrorBoundary>
    </section>
  );
}

export function DataTable({ columns, rows, maxHeight = false }: TableData & { maxHeight?: boolean }) {
  return (
    <div className={`overflow-auto ${maxHeight ? "max-h-[420px]" : ""}`} tabIndex={0} role="group" aria-label="表">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-surface">
          <tr className="border-b border-line text-left text-xs text-ink-2">
            {columns.map((column) => (
              <th key={column.label} className={`whitespace-nowrap px-2 py-2 font-medium ${column.numeric ? "text-right" : ""}`}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="border-b border-line last:border-0">
              {row.map((cell, index) => (
                <td key={index} className={`whitespace-nowrap px-2 py-1.5 ${columns[index]?.numeric ? "text-right tabular-nums" : ""}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 時系列の表。各行が 30 分コマになる。 */
export function slotTable(
  series: Array<{ name: string; values: Array<number | null> }>,
  format: (value: number | null) => string,
): TableData {
  return {
    columns: [{ label: "時刻" }, ...series.map((item) => ({ label: item.name, numeric: true }))],
    rows: Array.from({ length: SLOT_COUNT }, (_, slot) => [
      formatSlotRange(slot),
      ...series.map((item) => format(item.values[slot] ?? null)),
    ]),
  };
}

/** 横軸が 30 分コマのチャート。クリックした位置の時刻を選択できる。 */
export function TimeChart({
  option,
  height,
  label,
  testId,
  onSelectSlot,
}: {
  option: Record<string, unknown>;
  height: number;
  label: string;
  testId?: string;
  onSelectSlot?: (slot: number) => void;
}) {
  const bound = useRef<EChartsType | null>(null);
  return (
    <div data-testid={testId} role="img" aria-label={label}>
      <ResponsiveECharts
        option={option}
        notMerge
        style={{ height }}
        onChartReady={(chart: EChartsType) => {
          if (!onSelectSlot || bound.current === chart) return;
          bound.current = chart;
          chart.getZr().on("click", (event: { offsetX: number; offsetY: number }) => {
            const point = [event.offsetX, event.offsetY];
            if (!chart.containPixel("grid", point)) return;
            const slot = Math.round(Number(chart.convertFromPixel({ gridIndex: 0 }, point)[0]));
            if (slot >= 0 && slot < SLOT_COUNT) onSelectSlot(slot);
          });
        }}
      />
    </div>
  );
}

export function Legend({ items }: { items: Array<{ label: string; color: string; line?: boolean }> }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
      {items.map((item) => (
        <li key={item.label} className="inline-flex items-center gap-1.5">
          <span
            className={item.line ? "h-[3px] w-4 rounded-full" : "h-2.5 w-2.5 rounded-sm"}
            style={{ backgroundColor: item.color }}
          />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

const LEVEL_COLORS = { critical: "#dc3c3d", serious: "#f18a59", warning: "#fbb315", good: "#0aac23" } as const;

/** 予備率。色だけに頼らず、8% を下回るときは区分名も併記する。 */
export function ReserveRate({ rate }: { rate: number | null }) {
  if (rate === null) return <span className="text-ink-2">—</span>;
  const level = reserveLevel(rate);
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ backgroundColor: LEVEL_COLORS[level.key] }} />
      {rate.toFixed(1)}%
      {level.key === "good" ? null : <span className="text-xs text-ink-2">（{level.label}）</span>}
    </span>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="rounded-lg bg-sunken px-4 py-8 text-center text-sm text-ink-2">{children}</p>;
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="rounded-lg bg-warning-soft px-4 py-2.5 text-sm text-warning">
      {children}
    </div>
  );
}
