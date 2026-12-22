import type { ReactNode } from "react";
import { ScopeBadge, ReserveRate } from "@/components/ui/dashboard-ui";
import { formatMw } from "@/lib/chart-options/shared";
import {
  ALL_AREAS,
  buildAreaSnapshot,
  buildReserveBlocks,
  describeFlow,
  type DashboardModel,
} from "@/lib/dashboard-computations";

function Kpi({ label, value, detail, slot }: { label: string; value: ReactNode; detail: ReactNode; slot: number }) {
  return (
    <div className="min-w-0 bg-surface p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h2 className="text-[13px] text-ink-2">{label}</h2>
        <span className="hidden xl:block"><ScopeBadge slot={slot} /></span>
      </div>
      <p className="mt-1 text-xl font-bold leading-tight md:text-[26px]">{value}</p>
      <p className="mt-1.5 text-xs text-ink-2 md:text-[13px]">{detail}</p>
    </div>
  );
}

export function SummaryCards({ model, area, slot }: { model: DashboardModel; area: string; slot: number }) {
  const snapshot = buildAreaSnapshot(model, area, slot);
  const isAll = area === ALL_AREAS;
  const lowestBlock = buildReserveBlocks(model, slot)[0];
  const busiest = model.interties.lines
    .flatMap((line) => {
      const value = line.values[slot];
      return value == null ? [] : [{ line, flow: describeFlow(line, value) }];
    })
    .sort((a, b) => b.flow.absMw - a.flow.absMw)[0];
  const net = snapshot.netImport;

  return (
    <div data-testid="summary" className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line xl:grid-cols-4">
      <Kpi
        slot={slot}
        label={isAll ? "全国の需要" : `${area}の需要`}
        value={formatMw(snapshot.demandMw)}
        detail={isAll ? "10エリアの合計" : `供給力 ${formatMw(snapshot.supplyMw)}`}
      />
      <Kpi
        slot={slot}
        label={isAll ? "最も低い広域予備率" : "広域予備率"}
        value={<ReserveRate rate={isAll ? (lowestBlock?.rate ?? null) : snapshot.blockReserveRate} />}
        detail={isAll ? (lowestBlock?.areas.join("・") ?? "データなし") : `エリア単独では ${snapshot.areaReserveRate?.toFixed(1) ?? "—"}%`}
      />
      <Kpi
        slot={slot}
        label="公開対象ユニットの出力"
        value={formatMw(snapshot.generationMw)}
        detail={snapshot.generationToDemand === null
          ? "未公表の時間帯です"
          : `需要の${Math.round(snapshot.generationToDemand)}%に相当。太陽光・風力や小規模電源は含まない`}
      />
      {isAll ? (
        <Kpi
          slot={slot}
          label="潮流が最も大きい連系線"
          value={busiest ? `${busiest.flow.from} → ${busiest.flow.to}` : "—"}
          detail={busiest ? `${busiest.line.shortName} ${formatMw(busiest.flow.absMw)}` : "連系線データなし"}
        />
      ) : (
        <Kpi
          slot={slot}
          label="連系線の差引"
          value={net.valueMw === null ? "算出不可" : formatMw(Math.abs(net.valueMw))}
          detail={net.valueMw === null ? net.reason : net.valueMw >= 0 ? "他エリアから受電超過" : "他エリアへ送電超過"}
        />
      )}
    </div>
  );
}
