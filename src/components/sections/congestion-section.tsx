"use client";

import { EmptyState, Panel, TimeChart, slotTable } from "@/components/ui/dashboard-ui";
import { buildFenceOption, buildIntertieOption } from "@/lib/chart-options/congestion";
import { formatMw } from "@/lib/chart-options/shared";
import { ALL_AREAS, describeFlow, type DashboardModel, type IntertieLine } from "@/lib/dashboard-computations";

function IntertieCard({ line, slot, isDark, onSelectSlot }: { line: IntertieLine; slot: number; isDark: boolean; onSelectSlot: (slot: number) => void }) {
  const value = line.values[slot];
  const flow = value == null ? null : describeFlow(line, value);
  const ratio = flow ? (flow.absMw / line.referenceCapacityMw) * 100 : null;
  return (
    <article className="min-w-0">
      <h3 className="text-sm font-bold">{line.shortName}</h3>
      <p className="text-lg font-bold leading-snug">
        {flow ? <>{flow.from} → {flow.to} <span className="tabular-nums">{formatMw(flow.absMw)}</span></> : "未公表"}
      </p>
      <p className="mb-1 text-xs tabular-nums text-ink-2">
        {ratio === null ? "" : `年間代表容量 ${formatMw(line.referenceCapacityMw)} の ${Math.round(ratio)}%（参考）`}
      </p>
      <p className="text-[11px] text-ink-2">↑ {line.sourceArea} → {line.targetArea}</p>
      <TimeChart label={`${line.shortName}の潮流推移`} height={140} option={buildIntertieOption(line, slot, isDark)} onSelectSlot={onSelectSlot} />
      <p className="text-[11px] text-ink-2">↓ {line.targetArea} → {line.sourceArea}</p>
    </article>
  );
}

export function IntertieSection({ model, area, slot, isDark, onSelectSlot }: {
  model: DashboardModel;
  area: string;
  slot: number;
  isDark: boolean;
  onSelectSlot: (slot: number) => void;
}) {
  const inScope = (line: IntertieLine) => area === ALL_AREAS || line.sourceArea === area || line.targetArea === area;
  const scoped = model.interties.lines.filter(inScope);
  const measured = scoped.filter((line) => line.status === "ok");
  const allZero = scoped.filter((line) => line.status === "allZero");
  const missing = scoped.filter((line) => line.status === "missing");

  return (
    <>
      <Panel
        title={`連系線の潮流（${area === ALL_AREAS ? "全国" : `${area}に接続する線`}）`}
        slot={slot}
        testId="intertie-panel"
        note="グラフの縦軸は年間代表容量に合わせています。実際の運用容量は日・時間帯・方向で変わるため、割合から混雑の有無は判断できません。"
        table={() => slotTable(measured.map((line) => ({ name: `${line.shortName}（正: ${line.sourceArea}→${line.targetArea}）`, values: line.values })), formatMw)}
      >
        {measured.length === 0 ? (
          <EmptyState>{scoped.length === 0 ? `${area}には、エリア間の連系線がありません。` : "表示できる連系線データがありません。"}</EmptyState>
        ) : (
          <div className="grid gap-x-8 gap-y-7 sm:grid-cols-2 xl:grid-cols-3">
            {measured.map((line) => <IntertieCard key={line.name} line={line} slot={slot} isDark={isDark} onSelectSlot={onSelectSlot} />)}
          </div>
        )}
        {missing.length > 0 ? (
          <p className="mt-5 border-t border-line pt-3 text-sm"><b>取得できなかった線:</b> {missing.map((line) => line.shortName).join("、")}</p>
        ) : null}
        {allZero.length > 0 ? (
          <p className="mt-5 border-t border-line pt-3 text-sm">
            <b>公表値が終日0の線:</b> {allZero.map((line) => `${line.shortName}（${line.sourceArea}・${line.targetArea}間）`).join("、")}
            <span className="block text-[13px] text-ink-2">停止中なのか、この区分では計測していないのかを公開データから区別できないため、「0 MWの潮流」としては扱いません。</span>
          </p>
        ) : null}
      </Panel>
      {model.interties.fences.length > 0 && (area === ALL_AREAS || ["中部", "北陸", "関西"].includes(area)) ? (
        <Panel
          title="中部・北陸・関西のフェンス潮流"
          slot={slot}
          testId="fence-panel"
          note="フェンスは、複数の送電線をまとめた断面の合計です。公開データだけでは正負の向きと相手エリアを確定できないため、公表値をそのまま示し、エリアの差引や容量比には使っていません。"
          table={() => slotTable(model.interties.fences, formatMw)}
        >
          <div className="grid gap-x-8 gap-y-6 sm:grid-cols-3">
            {model.interties.fences.map((fence) => (
              <article key={fence.name} className="min-w-0">
                <h3 className="text-sm font-bold">{fence.name}</h3>
                <p className="text-lg font-bold tabular-nums">{formatMw(fence.values[slot])}</p>
                <TimeChart label={`${fence.name}の公表値の推移`} height={130} option={buildFenceOption(fence, slot, isDark)} onSelectSlot={onSelectSlot} />
              </article>
            ))}
          </div>
        </Panel>
      ) : null}
    </>
  );
}
