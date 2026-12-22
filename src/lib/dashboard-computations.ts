/**
 * 画面表示用の計算をまとめたモジュール。
 *
 * 方針:
 * - 「値がない」と「0」を区別する。算出できない値は 0 ではなく null を返す。
 * - 時刻は 30 分コマの index で統一し、表示は「17:00–17:30」の範囲で行う。
 * - 日量は必ず 30 分値の合計と一致させる。
 */

import type { AreaReserveSeries, DashboardData, UnitSeries } from "@/lib/dashboard-types";
import {
  AREA_DISPLAY_ORDER,
  INTERTIE_DEFINITIONS,
  INTERTIE_FENCE_NAMES,
  SOURCE_STYLES,
  type IntertieDefinition,
} from "@/lib/constants";
import { compareAreaOrder } from "@/lib/formatters";

export const ALL_AREAS = "全エリア";
export const SLOT_COUNT = 48;

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);

// ---------------------------------------------------------------------------
// 時刻
// ---------------------------------------------------------------------------

function minutesToLabel(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** 各コマの開始時刻（00:00, 00:30, …）。全チャート共通の横軸。 */
export const SLOT_START_LABELS = Array.from({ length: SLOT_COUNT }, (_, index) => minutesToLabel(index * 30));

/** コマの範囲表示（例: 17:00–17:30） */
export function formatSlotRange(slot: number): string {
  return `${minutesToLabel(slot * 30)}–${minutesToLabel(slot * 30 + 30)}`;
}

// ---------------------------------------------------------------------------
// 正規化
// ---------------------------------------------------------------------------

export type NormalizedDashboard = {
  data: DashboardData;
  /** 公表日量が 30 分値の合計と合わず、合計で置き換えたユニット */
  correctedUnits: string[];
  /** データが公表されている末尾のコマ数（当日分の途中経過では 48 未満） */
  generationSlots: number;
  flowSlots: number;
  intertieSlots: number;
  reserveSlots: number;
};

/** 末尾に全系統ゼロが続くコマは「未公表」とみなし、公表済みコマ数を返す。 */
export function countPublishedSlots(seriesList: number[][]): number {
  for (let slot = SLOT_COUNT - 1; slot >= 0; slot -= 1) {
    if (seriesList.some((series) => (series[slot] ?? 0) !== 0)) {
      return slot + 1;
    }
  }
  return 0;
}

export function normalizeDashboard(raw: DashboardData): NormalizedDashboard {
  const correctedUnits: string[] = [];
  const unitSeries = (raw.generation.unitSeries ?? []).map((unit) => {
    if (unit.values.length === 0) return unit;
    const slotTotal = sum(unit.values);
    if (Math.abs(slotTotal - unit.dailyKwh) <= Math.max(100, slotTotal * 0.005)) return unit;
    correctedUnits.push(buildUnitLabel(unit.plantName, unit.unitName));
    return { ...unit, dailyKwh: slotTotal };
  });

  const totalsOf = (points: Array<{ values: Record<string, number> }>): Array<[string, number]> => {
    const totals = new Map<string, number>();
    points.forEach((point) =>
      Object.entries(point.values).forEach(([key, value]) => totals.set(key, (totals.get(key) ?? 0) + value)),
    );
    return Array.from(totals.entries()).sort((a, b) => b[1] - a[1]);
  };

  const data: DashboardData = {
    ...raw,
    generation: {
      ...raw.generation,
      unitSeries: unitSeries.sort((a, b) => b.dailyKwh - a.dailyKwh),
      areaTotals: totalsOf(raw.generation.hourlyTotalByArea).map(([area, totalKwh]) => ({ area, totalKwh })),
      sourceTotals: totalsOf(raw.generation.hourlyBySource).map(([source, totalKwh]) => ({ source, totalKwh })),
      plantSummaries: raw.generation.plantSummaries?.map((plant) =>
        plant.values?.length ? { ...plant, dailyKwh: sum(plant.values) } : plant,
      ),
    },
  };

  return {
    data,
    correctedUnits,
    generationSlots: countPublishedSlots(
      [raw.generation.hourlyTotalByArea.map((point) => sum(Object.values(point.values)))],
    ),
    flowSlots: countPublishedSlots(raw.flows.lineSeries.map((line) => line.values)),
    intertieSlots: countPublishedSlots((raw.flows.intertieSeries ?? []).map((line) => line.values)),
    reserveSlots: countPublishedSlots((raw.reserves?.areaSeries ?? []).map((row) => row.demandMw)),
  };
}

// ---------------------------------------------------------------------------
// 連系線
// ---------------------------------------------------------------------------

export type IntertieStatus =
  | "ok"
  /** その日のデータが取得できていない */
  | "missing"
  /** 公表値がない。OCCTO の CSV では終日空欄で、正規化時に 0 になっている */
  | "allZero";

export type IntertieLine = IntertieDefinition & {
  status: IntertieStatus;
  /** 正: sourceArea → targetArea。未公表コマは null */
  values: Array<number | null>;
  /** 30 分平均ベースの当日最大（絶対値） */
  peakAbsMw: number | null;
};

export type IntertieFence = { name: string; values: Array<number | null> };

export type IntertieModel = { lines: IntertieLine[]; fences: IntertieFence[]; missingNames: string[] };

export function buildIntertieModel({ data, intertieSlots }: NormalizedDashboard): IntertieModel {
  const byName = new Map((data.flows.intertieSeries ?? []).map((row) => [row.intertieName, row]));
  const mask = (values: number[]) =>
    Array.from({ length: SLOT_COUNT }, (_, slot) => (slot < intertieSlots ? (values[slot] ?? null) : null));

  const lines = INTERTIE_DEFINITIONS.map((definition): IntertieLine => {
    const row = byName.get(definition.name);
    if (!row) return { ...definition, status: "missing", values: mask([]).fill(null), peakAbsMw: null };
    if (row.values.every((value) => value === 0)) {
      return { ...definition, status: "allZero", values: mask([]).fill(null), peakAbsMw: null };
    }
    return {
      ...definition,
      status: "ok",
      values: mask(row.values),
      peakAbsMw: Math.max(...row.values.map(Math.abs)),
    };
  });
  const fences = INTERTIE_FENCE_NAMES.flatMap((name) => {
    const row = byName.get(name);
    return row ? [{ name, values: mask(row.values) }] : [];
  });
  const missingNames = [
    ...lines.filter((line) => line.status === "missing").map((line) => line.shortName),
    ...INTERTIE_FENCE_NAMES.filter((name) => !byName.has(name)),
  ];
  return { lines, fences, missingNames };
}

/** 符号付きの値を「どこからどこへ何MW」に直す */
export function describeFlow(line: IntertieDefinition, valueMw: number): { from: string; to: string; absMw: number } {
  return valueMw >= 0
    ? { from: line.sourceArea, to: line.targetArea, absMw: valueMw }
    : { from: line.targetArea, to: line.sourceArea, absMw: -valueMw };
}

export type NetImport = { valueMw: number; reason: null } | { valueMw: null; reason: string };

/** エリアの連系線純受電。関係する線が 1 本でも欠けていれば合計せず、理由を返す。 */
export function computeNetImport(lines: IntertieLine[], area: string, slot: number): NetImport {
  const related = lines.filter((line) => line.sourceArea === area || line.targetArea === area);
  if (related.length === 0) return { valueMw: null, reason: "連系線なし" };
  if (related.some((line) => line.status === "missing")) return { valueMw: null, reason: "連系線データ欠測" };
  if (related.some((line) => line.status === "allZero")) return { valueMw: null, reason: "一部の線が公表値なし" };
  let total = 0;
  for (const line of related) {
    const value = line.values[slot];
    if (value == null) return { valueMw: null, reason: "未公表" };
    total += line.targetArea === area ? value : -value;
  }
  return { valueMw: total, reason: null };
}

// ---------------------------------------------------------------------------
// 需給
// ---------------------------------------------------------------------------

export type AreaSnapshot = {
  area: string;
  demandMw: number | null;
  supplyMw: number | null;
  areaReserveRate: number | null;
  blockReserveRate: number | null;
  generationMw: number | null;
  /** 公開対象ユニット出力 ÷ 需要（%） */
  generationToDemand: number | null;
  netImport: NetImport;
};

export type DashboardModel = NormalizedDashboard & {
  interties: IntertieModel;
  areas: string[];
  reserveByArea: Map<string, AreaReserveSeries>;
  /** 全国需要が最大のコマ */
  peakDemandSlot: number;
};

export function buildDashboardModel(raw: DashboardData): DashboardModel {
  const normalized = normalizeDashboard(raw);
  const reserveSeries = normalized.data.reserves?.areaSeries ?? [];
  const areas = new Set<string>(AREA_DISPLAY_ORDER);
  normalized.data.generation.areaTotals.forEach((row) => areas.add(row.area));
  const model = {
    ...normalized,
    interties: buildIntertieModel(normalized),
    areas: Array.from(areas).sort(compareAreaOrder),
    reserveByArea: new Map(reserveSeries.map((row) => [row.area, row])),
    peakDemandSlot: 34,
  };
  const demand = buildDemandSeries(model, ALL_AREAS);
  const peak = Math.max(...demand.map((value) => value ?? 0));
  if (peak > 0) model.peakDemandSlot = demand.indexOf(peak);
  return model;
}

/** 需要の推移（MW）。全国はエリア値がすべて揃うコマだけ合計する。 */
export function buildDemandSeries(
  model: Pick<DashboardModel, "reserveByArea" | "reserveSlots">,
  area: string,
): Array<number | null> {
  const rows = area === ALL_AREAS
    ? Array.from(model.reserveByArea.values())
    : [model.reserveByArea.get(area)].filter((row) => row !== undefined);
  return Array.from({ length: SLOT_COUNT }, (_, slot) => {
    if (rows.length === 0 || slot >= model.reserveSlots) return null;
    const values = rows.map((row) => row.demandMw[slot]);
    return values.every((value) => value !== undefined) ? sum(values) : null;
  });
}

export function sourceLabel(source: string): string {
  return source.trim() === "" ? "種別記載なし" : source;
}

export function compareSourceOrder(a: string, b: string): number {
  const rank = (source: string) => {
    const index = SOURCE_STYLES.findIndex((style) => style.source === source);
    return index === -1 ? SOURCE_STYLES.length : index;
  };
  return rank(a) - rank(b) || a.localeCompare(b, "ja-JP");
}

/** 電源別の平均出力（MW）推移。30 分値 kWh を 2 倍して MW に換算する。 */
export function buildSourceSeries(
  model: Pick<DashboardModel, "data" | "generationSlots">,
  area: string,
): Array<{ source: string; values: Array<number | null>; totalKwh: number }> {
  const points = area === ALL_AREAS
    ? model.data.generation.hourlyBySource
    : (model.data.generation.hourlyBySourceByArea?.[area] ?? []);
  return Object.keys(points[0]?.values ?? {})
    .map((source) => ({
      source,
      values: points.map((point, slot) =>
        slot < model.generationSlots ? ((point.values[source] ?? 0) * 2) / 1000 : null,
      ),
      totalKwh: sum(points.map((point) => point.values[source] ?? 0)),
    }))
    .filter((series) => series.totalKwh > 0)
    .sort((a, b) => compareSourceOrder(a.source, b.source));
}

export function buildAreaSnapshot(model: DashboardModel, area: string, slot: number): AreaSnapshot {
  const reserve = slot < model.reserveSlots ? model.reserveByArea.get(area) : undefined;
  const point = model.data.generation.hourlyTotalByArea[slot]?.values;
  const generationKwh = slot < model.generationSlots && point
    ? (area === ALL_AREAS ? sum(Object.values(point)) : (point[area] ?? null))
    : null;
  const generationMw = generationKwh === null ? null : (generationKwh * 2) / 1000;
  const demandMw = area === ALL_AREAS ? buildDemandSeries(model, area)[slot] : (reserve?.demandMw[slot] ?? null);
  return {
    area,
    demandMw,
    supplyMw: reserve?.supplyMw[slot] ?? null,
    areaReserveRate: reserve?.reserveRate[slot] ?? null,
    blockReserveRate: reserve?.blockReserveRate[slot] ?? null,
    generationMw,
    generationToDemand: generationMw !== null && demandMw ? (generationMw / demandMw) * 100 : null,
    netImport: computeNetImport(model.interties.lines, area, slot),
  };
}

export type ReserveBlock = { areas: string[]; rate: number };

/** 広域予備率が同じ（＝同一ブロックとして計算された）エリアをまとめ、低い順に返す。 */
export function buildReserveBlocks(model: DashboardModel, slot: number): ReserveBlock[] {
  if (slot >= model.reserveSlots) return [];
  const blocks = new Map<string, ReserveBlock>();
  model.areas.forEach((area) => {
    const row = model.reserveByArea.get(area);
    const rate = row?.blockReserveRate[slot];
    if (!row || rate === undefined) return;
    const key = `${rate}|${row.blockDemandMw[slot]}`;
    const block = blocks.get(key) ?? { areas: [], rate };
    block.areas.push(area);
    blocks.set(key, block);
  });
  return Array.from(blocks.values()).sort((a, b) => a.rate - b.rate);
}

export type ReserveLevel = { key: "critical" | "serious" | "warning" | "good"; label: string };

export function reserveLevel(rate: number): ReserveLevel {
  if (rate < 3) return { key: "critical", label: "3%未満" };
  if (rate < 5) return { key: "serious", label: "3〜5%" };
  if (rate < 8) return { key: "warning", label: "5〜8%" };
  return { key: "good", label: "8%以上" };
}

// ---------------------------------------------------------------------------
// ユニット
// ---------------------------------------------------------------------------

/** 発電所名にユニット番号が含まれる場合は重複させない */
export function buildUnitLabel(plantName: string, unitName: string): string {
  if (!unitName || /[０-９0-9][号]/.test(plantName)) return plantName;
  return `${plantName} ${unitName}`;
}

/** 当日 30 分値の最大（MW）。定格出力ではない。 */
export function unitPeakMw(unit: Pick<UnitSeries, "values">): number | null {
  return unit.values.length > 0 ? (Math.max(...unit.values) * 2) / 1000 : null;
}
