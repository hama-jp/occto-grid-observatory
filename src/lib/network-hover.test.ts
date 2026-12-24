import { describe, expect, it } from "vitest";
import type { FlowNetworkTopology } from "@/lib/network-flow-builder";
import { buildHoverLines, buildHoverSpots, buildPlantOutputs, describeHover, findHoverKey } from "@/lib/network-hover";

type LinesInput = Parameters<typeof buildHoverLines>[0];
type LinesModel = Parameters<typeof buildHoverLines>[1];
type PlantModel = Parameters<typeof buildPlantOutputs>[0];

const A = "station::東京::A";
const B = "station::東京::B";
const C = "station::東北::C";
const topology = {
  nodes: [
    { id: A, name: "A", area: "東京", nodeType: "ss", x: 0, y: 0, symbolSize: 6 },
    { id: "power::東京::P1", name: "P1", area: "東京", nodeType: "power", x: 0, y: 0, symbolSize: 8 },
    { id: B, name: "B", area: "東京", nodeType: "ss", x: 100, y: 0, symbolSize: 6 },
    { id: C, name: "C", area: "東北", nodeType: "converter", x: 0, y: 100, symbolSize: 8 },
    { id: "power::東京::P2", name: "P2", area: "東京", nodeType: "power", x: 100, y: 100, symbolSize: 6 },
    { id: "__anchor", name: "", x: 50, y: 50, symbolSize: 0 },
  ],
} as unknown as FlowNetworkTopology;

const intra = (lineName: string, source: string, target: string, mw: number, coords: Array<[number, number]>) => ({
  kind: "intra" as const, source, target, value: mw, absAvgMw: Math.abs(mw), area: "東京", lineName, voltageKv: "500", peakAbsMw: 400, coords,
});
const straight: Array<[number, number]> = [[0, 0], [50, 0], [100, 0]];
const input: LinesInput = {
  intra: [intra("甲線", A, B, 100, straight), intra("乙線", B, A, -50, [[100, 0], [50, 4], [0, 0]])],
  interties: [{ from: C, to: A, sourceArea: "東北", targetArea: "東京", names: ["連系"], coords: [[0, 100], [0, 50], [0, 0]] }],
};
const model = { interties: { lines: [{ name: "連系", values: [300, null], peakAbsMw: 600 }] } } as unknown as LinesModel;
const plants = {
  generationSlots: 2,
  data: { generation: { plantSummaries: [
    { area: "東京", plantName: "P1", sourceType: "原子力", values: [1000, 2000, 0] },
    { area: "東京", plantName: "P2", sourceType: "水力", values: [0, 500, 0] },
  ] } },
} as unknown as PlantModel;

const spots = buildHoverSpots(topology);
const lines = buildHoverLines(input, model, 0);
const roam = { x: 10, y: 20, scaleX: 2, scaleY: 2 };
const keyAt = (x: number, y: number) => findHoverKey(spots, lines, roam, { x: x * 2 + 10, y: y * 2 + 20 });

describe("findHoverKey", () => {
  it("picks marks over lines, and lines within a few pixels", () => {
    expect(keyAt(1, 1)).toBe(spots[0].key);
    expect(describeHover(keyAt(50, -3)!, spots, lines, new Map())?.sections.map((section) => section.title)).toEqual(["甲線", "乙線"]);
    expect(keyAt(3, 50)).toBe(lines[2].key);
    expect(keyAt(50, 50)).toBeNull();
  });

  it("prefers the line under the pointer to a mark beside it", () => {
    // 点 P2 の縁から 2px 離れた位置を線が通る
    const beside = buildHoverLines({ intra: [intra("丙線", A, C, 10, [[0, 97.5], [50, 97.5], [200, 97.5]])], interties: [] }, model, 0);
    const at = (y: number) => findHoverKey(spots, beside, roam, { x: 210, y: y * 2 + 20 });
    expect(at(97.5)).toBe(beside[0].key);
    expect(at(99)).toBe(spots.at(-1)!.key);
    expect(at(103)).toBe(spots.at(-1)!.key);
  });
});

describe("describeHover", () => {
  it("lists every facility at the same position with values for the slot", () => {
    const detail = describeHover(spots[0].key, spots, lines, buildPlantOutputs(plants, 1))!;
    expect(detail.sections.map((section) => section.title)).toEqual(["A", "P1"]);
    expect(detail.sections[0].rows).toEqual([
      { label: "流入の合計", value: "350 MW" },
      { label: "流出の合計", value: "100 MW" },
      { label: "← C（連系）", value: "300 MW" },
      { label: "→ B（甲線）", value: "100 MW" },
      { label: "← B（乙線）", value: "50 MW" },
    ]);
    expect(detail.sections[1].rows[0]).toEqual({ label: "出力", value: "4 MW" });
    expect(detail.highlightPaths).toHaveLength(3);
  });

  it("does not show unpublished values as zero", () => {
    const later = buildHoverLines(input, model, 1);
    expect(describeHover(later[2].key, spots, later, new Map())!.sections[0].rows[0].value).toBe("未公表");
    expect(describeHover(spots[0].key, spots, later, buildPlantOutputs(plants, 2))!.sections.map((section) => section.rows[0].value))
      .toEqual(["一部未公表", "未公表"]);
  });

  it("keeps the same key when the flow reverses", () => {
    const reversed = buildHoverLines({ ...input, intra: [intra("甲線", B, A, -80, straight)] }, model, 0);
    expect(reversed[0].key).toBe(lines[0].key);
    expect(describeHover(lines[0].key, spots, reversed, new Map())!.sections[0].rows[0]).toEqual({ label: "B → A", value: "80 MW" });
  });
});
