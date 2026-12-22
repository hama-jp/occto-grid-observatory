import { describe, expect, it } from "vitest";
import type { AreaReserveSeries, DashboardData } from "./dashboard-types";
import {
  ALL_AREAS,
  buildAreaSnapshot,
  buildDashboardModel,
  buildReserveBlocks,
  buildUnitLabel,
  computeNetImport,
  countPublishedSlots,
  describeFlow,
  formatSlotRange,
  reserveLevel,
} from "./dashboard-computations";
import { INTERTIE_DEFINITIONS } from "./constants";

const flat = (value: number) => new Array<number>(48).fill(value);

function reserve(area: string, demand: number, blockRate: number): AreaReserveSeries {
  return {
    area,
    demandMw: flat(demand),
    supplyMw: flat(demand * 1.1),
    reserveMw: flat(demand * 0.1),
    reserveRate: flat(10),
    usageRate: flat(90),
    blockDemandMw: flat(blockRate * 100),
    blockSupplyMw: flat(0),
    blockReserveMw: flat(0),
    blockReserveRate: flat(blockRate),
    blockUsageRate: flat(0),
  };
}

function fixture(interties: Record<string, number[]>, generationKwh = flat(500_000)): DashboardData {
  const points = generationKwh.map((value) => ({ time: "", values: { 四国: value } }));
  return {
    meta: {
      targetDate: "2026/11/08",
      fetchedAt: "",
      generationRows: 1,
      flowRows: 0,
      slotCount: 48,
      slotLabels: { generation: [], flow: [] },
      sources: { generationCsv: "", flowCsv: "" },
    },
    generation: {
      areaTotals: [{ area: "四国", totalKwh: 0 }],
      sourceTotals: [],
      hourlyBySource: generationKwh.map((value) => ({ time: "", values: { 水力: value } })),
      hourlyTotalByArea: points,
      topUnits: [],
      unitSeries: [
        { area: "四国", plantName: "A発電所", unitName: "1号機", sourceType: "水力", dailyKwh: 0, values: generationKwh },
      ],
    },
    reserves: { areaSeries: [reserve("四国", 2000, 20), reserve("九州", 8000, 12), reserve("中国", 5000, 12)] },
    flows: {
      areaSummaries: [],
      hourlyAbsByArea: [],
      hourlyAbsStats: [],
      lineSeries: [],
      intertieSeries: Object.entries(interties).map(([intertieName, values]) => ({
        intertieName, sourceArea: "", targetArea: "", peakAbsMw: 0, avgMw: 0, avgAbsMw: 0, values,
      })),
    },
    insights: { areaBalance: [] },
  };
}

const complete = Object.fromEntries(INTERTIE_DEFINITIONS.map((line) => [line.name, flat(100)]));

describe("normalization", () => {
  it("replaces a published daily total that contradicts the 30-minute values", () => {
    const model = buildDashboardModel(fixture(complete));
    expect(model.correctedUnits).toEqual(["A発電所 1号機"]);
    expect(model.data.generation.unitSeries?.[0].dailyKwh).toBe(24_000_000);
    expect(model.data.generation.areaTotals).toEqual([{ area: "四国", totalKwh: 24_000_000 }]);
  });

  it("treats trailing all-zero slots as unpublished, not as zero output", () => {
    const partial = flat(500_000).map((value, slot) => (slot < 20 ? value : 0));
    expect(countPublishedSlots([partial, flat(0)])).toBe(20);
    const model = buildDashboardModel(fixture(complete, partial));
    expect(buildAreaSnapshot(model, "四国", 19).generationMw).toBe(1000);
    expect(buildAreaSnapshot(model, "四国", 20).generationMw).toBeNull();
  });
});

describe("computeNetImport", () => {
  it("sums imports with the sign convention source → target", () => {
    const { interties } = buildDashboardModel(fixture({ ...complete, 本四連系線: flat(-900) }));
    expect(computeNetImport(interties.lines, "四国", 0)).toEqual({ valueMw: -800, reason: null });
  });

  it("refuses to total an area when a line is missing", () => {
    const partial = { ...complete };
    delete (partial as Record<string, number[]>)["本四連系線"];
    const { interties } = buildDashboardModel(fixture(partial));
    expect(interties.missingNames).toContain("本四連系線");
    expect(computeNetImport(interties.lines, "四国", 0).valueMw).toBeNull();
    expect(computeNetImport(interties.lines, "九州", 0).valueMw).toBe(100);
  });

  it("refuses to total an area when a line is published as zero all day", () => {
    const { interties } = buildDashboardModel(fixture({ ...complete, 三重東近江線: flat(0) }));
    expect(computeNetImport(interties.lines, "中部", 0).valueMw).toBeNull();
    expect(computeNetImport(interties.lines, "関西", 0).valueMw).toBeNull();
  });

  it("reports areas without interties separately from missing data", () => {
    const { interties } = buildDashboardModel(fixture(complete));
    expect(computeNetImport(interties.lines, "沖縄", 0).reason).toBe("連系線なし");
  });
});

describe("snapshots and labels", () => {
  it("compares generation with demand in the same unit", () => {
    const model = buildDashboardModel(fixture(complete));
    expect(buildAreaSnapshot(model, "四国", 0)).toMatchObject({ demandMw: 2000, generationMw: 1000, generationToDemand: 50 });
    expect(buildAreaSnapshot(model, ALL_AREAS, 0).demandMw).toBe(15_000);
  });

  it("groups areas that share a wide-area reserve block, lowest first", () => {
    const blocks = buildReserveBlocks(buildDashboardModel(fixture(complete)), 0);
    expect(blocks).toEqual([{ areas: ["中国", "九州"], rate: 12 }, { areas: ["四国"], rate: 20 }]);
  });

  it("describes the actual direction of a reversed flow", () => {
    const kanmon = INTERTIE_DEFINITIONS.find((line) => line.name === "関門連系線")!;
    expect(describeFlow(kanmon, -1400)).toEqual({ from: "九州", to: "中国", absMw: 1400 });
  });

  it("formats slots as ranges and classifies reserve rates at the boundaries", () => {
    expect(formatSlotRange(0)).toBe("00:00–00:30");
    expect(formatSlotRange(47)).toBe("23:30–24:00");
    expect([2.9, 3, 5, 8].map((rate) => reserveLevel(rate).key)).toEqual(["critical", "serious", "warning", "good"]);
  });

  it("does not repeat the unit number", () => {
    expect(buildUnitLabel("柏崎刈羽6号機", "6号機")).toBe("柏崎刈羽6号機");
    expect(buildUnitLabel("坂出発電所", "1号機")).toBe("坂出発電所 1号機");
  });
});
