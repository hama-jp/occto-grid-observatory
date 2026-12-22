import type { ReactNode } from "react";
import { DataTable, Panel } from "@/components/ui/dashboard-ui";
import type { DashboardModel } from "@/lib/dashboard-computations";
import { formatJstDateTime, numberFmt } from "@/lib/formatters";
import { LINK_CLASS } from "@/lib/styles";

const slots = (count: number) => (count === 0 ? "データなし" : count === 48 ? "24時間分" : `${count / 2}時間分（途中まで）`);

const TERMS: Array<[string, ReactNode]> = [
  ["公開対象ユニット", "ユニット別発電実績公開システムで公表される、10万kW以上の発電所のユニットです。全国の発電量のすべてではなく、太陽光・風力や小規模な電源は含まれません。"],
  ["需要・供給力・予備率", "広域予備率Web公表システムの公表値です。計画や見込みにもとづく値を含むため、確定した需要実績とは異なる場合があります。"],
  ["広域予備率", "エリア間で電気を融通できる範囲を1ブロックとみなした予備率です。ブロックの組み合わせは時刻ごとに変わります。目安は8%以上で、5%・3%を下回ると、ひっ迫の注意報・警報の検討対象になる水準です。"],
  ["時刻", "すべて30分間の範囲で表示します。発電実績は終了時刻、潮流は開始時刻で公表されているため、同じ30分間がそろうように合わせています。"],
  ["単位", "出力・潮流はMW（1,000 MW = 100万kW）の30分平均、日量はMWhまたはGWhです。"],
  ["連系線の年間代表容量", "OCCTO「2025〜2034年度の連系線の運用容量」から選んだ固定値です。当日の運用容量ではありません。"],
  ["「—」と0の違い", "「—」は未公表または取得できなかった値です。0は、0と公表された値です。終日値がない連系線は「公表値がない線」にまとめています。"],
];

export function DataNotes({ model }: { model: DashboardModel }) {
  const { data, interties, correctedUnits } = model;
  const intertieTotal = interties.lines.length + 3;
  return (
    <>
      <Panel title={`${data.meta.targetDate} のデータ`} scope={false} testId="data-status" note={`取得日時: ${formatJstDateTime(data.meta.fetchedAt)}（日本時間）`}>
        <DataTable
          columns={[{ label: "データ" }, { label: "範囲" }, { label: "件数", numeric: true }]}
          rows={[
            ["発電実績（ユニット別）", slots(model.generationSlots), `${numberFmt.format(data.meta.generationRows)}ユニット`],
            ["需要・予備率", slots(model.reserveSlots), `${model.reserveByArea.size}エリア`],
            ["地域間連系線", slots(model.intertieSlots), `${intertieTotal - interties.missingNames.length} / ${intertieTotal}区分`],
            ["地内送電線", slots(model.flowSlots), `${numberFmt.format(data.meta.flowRows)}線`],
          ]}
        />
        {interties.missingNames.length > 0 ? <p className="mt-3 text-sm"><b>取得できなかった連系線:</b> {interties.missingNames.join("、")}</p> : null}
        {correctedUnits.length > 0 ? (
          <p className="mt-3 text-sm"><b>補正したユニット:</b> {correctedUnits.join("、")}。公表された日量が30分値の合計と合わないため、合計値を使っています。</p>
        ) : null}
      </Panel>
      <Panel title="数値の読み方" scope={false}>
        <dl className="divide-y divide-line">
          {TERMS.map(([term, description]) => (
            <div key={term} className="grid gap-1 py-3 first:pt-0 last:pb-0 md:grid-cols-[12rem_minmax(0,1fr)] md:gap-6">
              <dt className="font-bold">{term}</dt>
              <dd className="max-w-[72ch] text-ink-2">{description}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      <Panel title="出典" scope={false}>
        <p className="max-w-[72ch]">
          <a className={LINK_CLASS} href="https://www.occto.or.jp/" target="_blank" rel="noopener noreferrer">電力広域的運営推進機関（OCCTO）</a>
          の公開データをもとにした、非公式の可視化です。正確な情報は公式ページで確認してください。
        </p>
      </Panel>
    </>
  );
}
