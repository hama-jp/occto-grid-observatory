/**
 * 送電網マップで、指した位置にある設備を探し、選択中のコマの値をまとめる。
 *
 * 線は細く、点は小さいため、見た目より広い範囲で当たりを判定する。
 * 同じ位置に重なる設備や、同じ区間を並走する線は、1 件に絞らずまとめて返す。
 */

import { formatMw } from "@/lib/chart-options/shared";
import { sourceLabel, type DashboardModel } from "@/lib/dashboard-computations";
import { formatVoltageKv } from "@/lib/formatters";
import { buildPowerNodeId } from "@/lib/geo-coordinates";
import { buildSvgQuadraticPath } from "@/lib/geo-svg";
import type { NetworkOverlayTransformPart } from "@/lib/geo-viewport";
import type { FlowNetworkResult, FlowNetworkTopology } from "@/lib/network-flow-builder";

type Point = { x: number; y: number };

export type HoverStation = { id: string; name: string; area: string; kind: "station" | "converter" };
export type HoverPlant = { id: string; name: string; area: string };

/** 同じ位置にある変電所・発電所のまとまり */
export type HoverSpot = Point & { key: string; radius: number; stations: HoverStation[]; plants: HoverPlant[] };

export type HoverLine = {
  /** 流れの向きによらず同じ値になる、区間の識別子 */
  key: string;
  name: string;
  area: string;
  voltage: string;
  /** 潮流の向きに並べた両端 */
  from: { id: string; name: string };
  to: { id: string; name: string };
  /** 未公表なら null */
  absMw: number | null;
  peakAbsMw: number | null;
  d: string;
  points: Point[];
};

export type HoverRow = { label: string; value: string };
export type HoverSection = { title: string; subtitle: string; rows: HoverRow[]; more?: string };

const CURVE_SEGMENTS = 12;
const MAX_ROWS = 8;
const MAX_ROWS_WHEN_SHARED = 4;

const roundKey = (value: number) => value.toFixed(2);

/** 点の位置は時刻によらないため、データごとに一度だけ作る */
export function buildHoverSpots(topology: FlowNetworkTopology): HoverSpot[] {
  const spots = new Map<string, HoverSpot>();
  topology.nodes.forEach((node) => {
    if (!node.nodeType) return; // 表示範囲を固定するための見えない点
    const [x, y] = [Number(node.x), Number(node.y)];
    const key = `spot::${roundKey(x)},${roundKey(y)}`;
    const spot = spots.get(key) ?? { key, x, y, radius: 0, stations: [], plants: [] };
    spot.radius = Math.max(spot.radius, Number(node.symbolSize) / 2);
    const item = { id: String(node.id), name: String(node.name), area: String(node.area) };
    if (node.nodeType === "power") spot.plants.push(item);
    else spot.stations.push({ ...item, kind: node.nodeType === "converter" ? "converter" : "station" });
    spots.set(key, spot);
  });
  return Array.from(spots.values());
}

function sampleCurve(coords: Array<[number, number]>): Point[] {
  const [start, control, end] = coords;
  return Array.from({ length: CURVE_SEGMENTS + 1 }, (_, index) => {
    const t = index / CURVE_SEGMENTS;
    const [a, b, c] = [(1 - t) ** 2, 2 * (1 - t) * t, t ** 2];
    return { x: a * start[0] + b * control[0] + c * end[0], y: a * start[1] + b * control[1] + c * end[1] };
  });
}

const pairKey = (a: string, b: string) => `line::${[a, b].sort().join("|")}`;

/** 選択中のコマの線。連系線は合算せず、1 本ずつの公表値に戻して持つ。 */
export function buildHoverLines(
  lines: FlowNetworkResult["hoverLines"],
  model: Pick<DashboardModel, "interties">,
  slot: number,
): HoverLine[] {
  const nodeName = (id: string) => id.split("::").at(-1) ?? id;
  const intertieByName = new Map(model.interties.lines.map((line) => [line.name, line]));
  return [
    ...lines.intra.map((line): HoverLine => ({
      key: pairKey(line.source, line.target),
      name: line.lineName ?? "",
      area: line.area ?? "",
      voltage: formatVoltageKv(line.voltageKv),
      from: { id: line.source, name: nodeName(line.source) },
      to: { id: line.target, name: nodeName(line.target) },
      absMw: line.absAvgMw,
      peakAbsMw: line.peakAbsMw ?? null,
      d: buildSvgQuadraticPath(line.coords),
      points: sampleCurve(line.coords),
    })),
    ...lines.interties.flatMap((group) => {
      const shape = { d: buildSvgQuadraticPath(group.coords), points: sampleCurve(group.coords) };
      return group.names.map((name): HoverLine => {
        const line = intertieByName.get(name);
        const value = line?.values[slot] ?? null;
        return {
          key: pairKey(group.from, group.to),
          name,
          area: `連系線 ${group.sourceArea}→${group.targetArea}`,
          voltage: "",
          from: { id: group.from, name: nodeName(group.from) },
          to: { id: group.to, name: nodeName(group.to) },
          absMw: value === null ? null : Math.abs(value),
          peakAbsMw: line?.peakAbsMw ?? null,
          ...shape,
        };
      });
    }),
  ];
}

function distanceToSegment(px: number, py: number, a: Point, b: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, ((px - a.x) * dx + (py - a.y) * dy) / lengthSquared));
  return Math.hypot(px - a.x - t * dx, py - a.y - t * dy);
}

/**
 * 画面上の位置（px）に最も近い設備の key を返す。
 * 点の上なら点を選ぶ。点から外れていれば、線と点のうち近いほうを選ぶ。
 * 外れた点を優先すると、線を指しているのに隣の変電所の線が強調され、位置がずれて見える。
 */
export function findHoverKey(
  spots: HoverSpot[],
  lines: HoverLine[],
  roam: NetworkOverlayTransformPart,
  pointer: Point,
  tolerance = 8,
): string | null {
  const scale = roam.scaleX;
  if (!(scale > 0)) return null;
  const px = (pointer.x - roam.x) / scale;
  const py = (pointer.y - roam.y) / roam.scaleY;

  let spot: HoverSpot | null = null;
  let spotGap = Infinity; // 点の縁からの距離
  for (const candidate of spots) {
    const gap = Math.hypot(candidate.x - px, candidate.y - py) * scale - candidate.radius;
    if (gap < spotGap) [spot, spotGap] = [candidate, gap];
  }
  if (spot && spotGap <= 0) return spot.key;

  let line: HoverLine | null = null;
  let lineGap = Infinity;
  for (const candidate of lines) {
    for (let index = 1; index < candidate.points.length; index += 1) {
      const gap = distanceToSegment(px, py, candidate.points[index - 1], candidate.points[index]) * scale;
      if (gap < lineGap) [line, lineGap] = [candidate, gap];
    }
  }
  if (Math.min(lineGap, spotGap) > tolerance) return null;
  return (lineGap <= spotGap ? line?.key : spot?.key) ?? null;
}

const limitRows = (rows: HoverRow[], max: number, unit: string): Pick<HoverSection, "rows" | "more"> =>
  rows.length <= max ? { rows } : { rows: rows.slice(0, max), more: `ほか ${rows.length - max} ${unit}` };

const shareRow = (value: number | null | undefined, peak: number | null | undefined): HoverRow[] =>
  value != null && peak ? [{ label: "当日最大に対する割合", value: `${Math.round((value / peak) * 100)}%` }] : [];

function describeLine(line: HoverLine): HoverSection {
  return {
    title: line.name,
    subtitle: [line.area, line.voltage].filter(Boolean).join("・"),
    rows: [
      line.absMw
        ? { label: `${line.from.name} → ${line.to.name}`, value: formatMw(line.absMw) }
        : { label: `${line.from.name} – ${line.to.name}`, value: line.absMw === null ? "未公表" : "0 MW" },
      { label: "当日最大", value: formatMw(line.peakAbsMw) },
      ...shareRow(line.absMw, line.peakAbsMw),
    ],
  };
}

function describeStation(station: HoverStation, lines: HoverLine[], maxRows: number): HoverSection {
  const connected = lines
    .filter((line) => line.from.id === station.id || line.to.id === station.id)
    .sort((a, b) => (b.absMw ?? -1) - (a.absMw ?? -1));
  const total = (list: HoverLine[]) =>
    list.some((line) => line.absMw === null) ? "一部未公表" : formatMw(list.reduce((sum, line) => sum + (line.absMw ?? 0), 0));
  const list = limitRows(
    connected.map((line) => {
      const incoming = line.to.id === station.id;
      const mark = !line.absMw ? "–" : incoming ? "←" : "→";
      return {
        label: `${mark} ${incoming ? line.from.name : line.to.name}（${line.name}）`,
        value: line.absMw === null ? "未公表" : formatMw(line.absMw),
      };
    }),
    maxRows,
    "本",
  );
  return {
    title: station.name,
    subtitle: `${station.area}・${station.kind === "converter" ? "変換所" : "変電所"}・図の線 ${connected.length} 本`,
    rows: [
      { label: "流入の合計", value: total(connected.filter((line) => line.to.id === station.id)) },
      { label: "流出の合計", value: total(connected.filter((line) => line.from.id === station.id)) },
      ...list.rows,
    ],
    more: list.more,
  };
}

export type PlantOutput = { sourceType: string; outputMw: number | null; peakMw: number | null };

/** 発電所ごとの、選択中のコマの出力（30 分値 kWh を MW に換算） */
export function buildPlantOutputs(
  model: Pick<DashboardModel, "data" | "generationSlots">,
  slot: number,
): Map<string, PlantOutput> {
  return new Map((model.data.generation.plantSummaries ?? []).map((plant) => {
    const kwh = slot < model.generationSlots ? plant.values?.[slot] : undefined;
    return [buildPowerNodeId(plant.area, plant.plantName), {
      sourceType: sourceLabel(plant.sourceType),
      outputMw: kwh === undefined ? null : (kwh * 2) / 1000,
      peakMw: plant.values?.length ? (Math.max(...plant.values) * 2) / 1000 : null,
    }];
  }));
}

function describePlants(plants: HoverPlant[], outputs: Map<string, PlantOutput>, maxRows: number): HoverSection {
  const items = plants
    .map((plant) => ({ ...plant, output: outputs.get(plant.id) }))
    .sort((a, b) => (b.output?.outputMw ?? -1) - (a.output?.outputMw ?? -1));
  const text = (value: number | null | undefined) => (value == null ? "未公表" : formatMw(value));
  if (items.length === 1) {
    const { name, area, output } = items[0];
    return {
      title: name,
      subtitle: `${area}・発電所・${output?.sourceType ?? "種別記載なし"}`,
      rows: [
        { label: "出力", value: text(output?.outputMw) },
        { label: "当日最大（定格ではない）", value: formatMw(output?.peakMw) },
        ...shareRow(output?.outputMw, output?.peakMw),
      ],
    };
  }
  const missing = items.some((item) => item.output?.outputMw == null);
  const list = limitRows(items.map((item) => ({ label: item.name, value: text(item.output?.outputMw) })), maxRows, "か所");
  return {
    title: `発電所 ${items.length} か所`,
    subtitle: Array.from(new Set(items.map((item) => item.area))).join("・"),
    rows: [
      { label: "出力の合計", value: missing ? "一部未公表" : formatMw(items.reduce((sum, item) => sum + (item.output?.outputMw ?? 0), 0)) },
      ...list.rows,
    ],
    more: list.more,
  };
}

export type HoverDetail = {
  sections: HoverSection[];
  /** 強調する線（変電所なら、つながる線すべて） */
  highlightPaths: string[];
  spot: HoverSpot | null;
};

export function describeHover(
  key: string,
  spots: HoverSpot[],
  lines: HoverLine[],
  outputs: Map<string, PlantOutput>,
): HoverDetail | null {
  const uniquePaths = (list: HoverLine[]) => Array.from(new Set(list.map((line) => line.d)));
  const spot = spots.find((item) => item.key === key);
  if (spot) {
    const stationIds = new Set(spot.stations.map((station) => station.id));
    const maxRows = spot.stations.length + (spot.plants.length > 0 ? 1 : 0) > 1 ? MAX_ROWS_WHEN_SHARED : MAX_ROWS;
    return {
      sections: [
        ...spot.stations.map((station) => describeStation(station, lines, maxRows)),
        ...(spot.plants.length > 0 ? [describePlants(spot.plants, outputs, maxRows)] : []),
      ],
      highlightPaths: uniquePaths(lines.filter((line) => stationIds.has(line.from.id) || stationIds.has(line.to.id))),
      spot,
    };
  }
  const matched = lines.filter((line) => line.key === key);
  return matched.length > 0
    ? { sections: matched.map(describeLine), highlightPaths: uniquePaths(matched), spot: null }
    : null;
}
