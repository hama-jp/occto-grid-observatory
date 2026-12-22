/**
 * Data extraction and link/node processing for the network flow visualization.
 *
 * Separated from network-flow-builder.ts to isolate data processing logic
 * from chart option assembly.
 */

import type { DashboardData } from "@/lib/dashboard-types";
import { roundTo, clamp, compareAreaOrder } from "@/lib/formatters";
import {
  parseDirection,
  buildStationNodeId,
  buildPowerNodeId,
  isPseudoAreaNodeName,
  isLineLikeNodeName,
  isCompositeFacilityNodeName,
  isVirtualBranchNodeName,
  isConverterStationName,
  clampPointToMapBounds,
} from "@/lib/geo-coordinates";
import { INTERTIE_STATION_ENDPOINTS } from "@/lib/geo-hints";
import { AREA_ANCHORS, buildStationLayout, resolvePlantGeoBase } from "@/lib/geo-area";
import {
  buildLinkCurvenessMap,
  buildCurvedLineCoords,
  buildSvgQuadraticPath,
} from "@/lib/geo-svg";
import { buildAreaBridgeEndpoints } from "@/lib/geo-area";
import type { NetworkAnimationPath } from "@/lib/geo-viewport";
import { decimalFmt } from "@/lib/formatters";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type NetworkLink = {
  kind: "intra";
  source: string;
  target: string;
  value: number;
  absAvgMw: number;
  area?: string;
  lineName?: string;
  voltageKv?: string;
  positiveDirection?: string;
  peakAbsMw?: number;
};

export type IntertieFacility = {
  sourceNodeId: string;
  targetNodeId: string;
  sourceArea: string;
  targetArea: string;
  absMw: number;
  peakAbsMw: number;
  intertieNames: Set<string>;
  currentType: "ac" | "dc";
};

export type IntertieBridge = {
  sourceArea: string;
  targetArea: string;
  value: number;
  absMw: number;
  peakAbsMw: number;
  intertieNames: Set<string>;
};

export type NetworkPowerPlant = {
  area: string;
  plantName: string;
  sourceType: string;
  dailyKwh: number;
  avgOutputMw: number;
  maxOutputManKw: number;
};

// ---------------------------------------------------------------------------
// Intra-area link extraction
// ---------------------------------------------------------------------------

export function extractIntraAreaLinks(
  lineSeries: DashboardData["flows"]["lineSeries"],
  clampedNetworkFlowSlotIndex: number,
): {
  links: NetworkLink[];
  visibleAreas: Set<string>;
  stationsByArea: Map<string, Set<string>>;
  nodeDegree: Map<string, number>;
} {
  const visibleAreas = new Set<string>();
  const stationsByArea = new Map<string, Set<string>>();
  const nodeDegree = new Map<string, number>();
  const links: NetworkLink[] = [];

  lineSeries.forEach((line) => {
    const direction = parseDirection(line.positiveDirection);
    if (!direction) {
      return;
    }
    visibleAreas.add(line.area);
    const slotMw = line.values[clampedNetworkFlowSlotIndex] ?? line.avgMw ?? 0;

    const sourceName = slotMw >= 0 ? direction.source : direction.target;
    const targetName = slotMw >= 0 ? direction.target : direction.source;
    if (
      isPseudoAreaNodeName(sourceName) ||
      isPseudoAreaNodeName(targetName) ||
      isLineLikeNodeName(sourceName) ||
      isLineLikeNodeName(targetName) ||
      isVirtualBranchNodeName(sourceName) ||
      isVirtualBranchNodeName(targetName) ||
      isCompositeFacilityNodeName(sourceName) ||
      isCompositeFacilityNodeName(targetName)
    ) {
      return;
    }
    const source = buildStationNodeId(line.area, sourceName);
    const target = buildStationNodeId(line.area, targetName);

    const stationSet = stationsByArea.get(line.area) ?? new Set<string>();
    stationSet.add(sourceName);
    stationSet.add(targetName);
    stationsByArea.set(line.area, stationSet);

    nodeDegree.set(source, (nodeDegree.get(source) ?? 0) + 1);
    nodeDegree.set(target, (nodeDegree.get(target) ?? 0) + 1);

    links.push({
      kind: "intra",
      source,
      target,
      value: slotMw,
      absAvgMw: Math.abs(slotMw),
      area: line.area,
      lineName: line.lineName,
      voltageKv: line.voltageKv,
      positiveDirection: line.positiveDirection,
      peakAbsMw: line.peakAbsMw,
    });
  });

  return { links, visibleAreas, stationsByArea, nodeDegree };
}

// ---------------------------------------------------------------------------
// Intertie data extraction
// ---------------------------------------------------------------------------

export function extractIntertieData(
  filteredIntertieSeries: Array<{
    intertieName: string;
    sourceArea: string;
    targetArea: string;
    avgMw: number;
    peakAbsMw: number;
    values: number[];
  }>,
  clampedNetworkFlowSlotIndex: number,
  visibleAreas: Set<string>,
  stationsByArea: Map<string, Set<string>>,
  nodeDegree: Map<string, number>,
): {
  intertieFacilityMap: Map<string, IntertieFacility>;
  intertieBridgeMap: Map<string, IntertieBridge>;
} {
  const intertieFacilityMap = new Map<string, IntertieFacility>();
  const intertieBridgeMap = new Map<string, IntertieBridge>();

  filteredIntertieSeries.forEach((row) => {
    visibleAreas.add(row.sourceArea);
    visibleAreas.add(row.targetArea);
    const slotMw = row.values[clampedNetworkFlowSlotIndex] ?? row.avgMw ?? 0;
    const explicitEndpoints = INTERTIE_STATION_ENDPOINTS[row.intertieName];
    if (explicitEndpoints) {
      const flowSourceArea = slotMw >= 0 ? explicitEndpoints.sourceArea : explicitEndpoints.targetArea;
      const flowSourceStation = slotMw >= 0 ? explicitEndpoints.sourceStation : explicitEndpoints.targetStation;
      const flowTargetArea = slotMw >= 0 ? explicitEndpoints.targetArea : explicitEndpoints.sourceArea;
      const flowTargetStation = slotMw >= 0 ? explicitEndpoints.targetStation : explicitEndpoints.sourceStation;
      const sourceNodeId = buildStationNodeId(flowSourceArea, flowSourceStation);
      const targetNodeId = buildStationNodeId(flowTargetArea, flowTargetStation);

      const sourceStationSet = stationsByArea.get(flowSourceArea) ?? new Set<string>();
      sourceStationSet.add(flowSourceStation);
      stationsByArea.set(flowSourceArea, sourceStationSet);

      const targetStationSet = stationsByArea.get(flowTargetArea) ?? new Set<string>();
      targetStationSet.add(flowTargetStation);
      stationsByArea.set(flowTargetArea, targetStationSet);

      nodeDegree.set(sourceNodeId, (nodeDegree.get(sourceNodeId) ?? 0) + 1);
      nodeDegree.set(targetNodeId, (nodeDegree.get(targetNodeId) ?? 0) + 1);

      const key = `${sourceNodeId}=>${targetNodeId}`;
      const current = intertieFacilityMap.get(key) ?? {
        sourceNodeId,
        targetNodeId,
        sourceArea: flowSourceArea,
        targetArea: flowTargetArea,
        absMw: 0,
        peakAbsMw: 0,
        intertieNames: new Set<string>(),
        currentType: explicitEndpoints.currentType,
      };
      current.absMw += Math.abs(slotMw);
      current.peakAbsMw = Math.max(current.peakAbsMw, row.peakAbsMw ?? 0);
      current.intertieNames.add(row.intertieName);
      intertieFacilityMap.set(key, current);
      return;
    }

    const sourceArea = slotMw >= 0 ? row.sourceArea : row.targetArea;
    const targetArea = slotMw >= 0 ? row.targetArea : row.sourceArea;
    const key = `${sourceArea}=>${targetArea}`;
    const current = intertieBridgeMap.get(key) ?? {
      sourceArea,
      targetArea,
      value: 0,
      absMw: 0,
      peakAbsMw: 0,
      intertieNames: new Set<string>(),
    };
    current.value += Math.abs(slotMw);
    current.absMw += Math.abs(slotMw);
    current.peakAbsMw = Math.max(current.peakAbsMw, row.peakAbsMw ?? 0);
    current.intertieNames.add(row.intertieName);
    intertieBridgeMap.set(key, current);
  });

  return { intertieFacilityMap, intertieBridgeMap };
}

// ---------------------------------------------------------------------------
// Node building
// ---------------------------------------------------------------------------

export function buildNetworkNodes(
  stationsByArea: Map<string, Set<string>>,
  nodeDegree: Map<string, number>,
  stationPositions: Map<string, { x: number; y: number }>,
  categoryIndex: Map<string, number>,
  networkPowerPlants: NetworkPowerPlant[],
  areaScope: Set<string>,
): Array<Record<string, unknown>> {
  const stationLabelIds = new Set(
    Array.from(nodeDegree.entries())
      .filter(([nodeId, degree]) => nodeId.startsWith("station::") && degree >= 3)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 70)
      .map(([nodeId]) => nodeId),
  );

  const nodes: Array<Record<string, unknown>> = [];

  stationsByArea.forEach((stationSet, area) => {
    Array.from(stationSet)
      .sort((a, b) => a.localeCompare(b, "ja-JP"))
      .forEach((station) => {
        const stationNodeId = buildStationNodeId(area, station);
        const degree = nodeDegree.get(stationNodeId) ?? 0;
        const anchor = AREA_ANCHORS[area] ?? AREA_ANCHORS.default;
        const position = stationPositions.get(stationNodeId) ?? anchor;
        nodes.push({
          id: stationNodeId,
          name: station,
          area,
          category: categoryIndex.get(area) ?? 0,
          value: degree,
          nodeType: isConverterStationName(station) ? "converter" : "ss",
          ...(stationLabelIds.has(stationNodeId) ? { label: { show: true, formatter: "{b}" } } : {}),
          x: position.x,
          y: position.y,
          symbolSize: isConverterStationName(station) ? 8 : 6,
          symbol: isConverterStationName(station) ? "diamond" : "circle",
          itemStyle: {
            color: isConverterStationName(station) ? "#6a4ce2" : "#7c838e",
            borderColor: "#ffffff",
            borderWidth: 1,
          },
        });
      });
  });

  const scopedPowerPlants = networkPowerPlants
    .filter((plant) => areaScope.has(plant.area))
    .sort((a, b) => b.dailyKwh - a.dailyKwh);
  const maxPlantDaily = Math.max(...scopedPowerPlants.map((item) => item.dailyKwh), 1);

  scopedPowerPlants.forEach((plant) => {
    const base =
      resolvePlantGeoBase(plant.area, plant.plantName) ?? clampPointToMapBounds(AREA_ANCHORS[plant.area] ?? AREA_ANCHORS.default);
    const ratio = plant.dailyKwh / maxPlantDaily;
    const powerNodeId = buildPowerNodeId(plant.area, plant.plantName);
    nodes.push({
      id: powerNodeId,
      name: plant.plantName,
      area: plant.area,
      category: categoryIndex.get(plant.area) ?? 0,
      value: roundTo(plant.avgOutputMw, 1),
      nodeType: "power",
      sourceType: plant.sourceType,
      dailyKwh: plant.dailyKwh,
      maxOutputManKw: roundTo(plant.maxOutputManKw, 2),
      ...(ratio >= 0.5 ? { label: { show: true, formatter: "{b}" } } : {}),
      x: base.x,
      y: base.y,
      symbol: "rect",
      symbolSize: 4.2 + ratio * 7.4,
      itemStyle: {
        color: "#f2a600",
        borderColor: "#ffffff",
        borderWidth: 1,
      },
    });
  });

  return nodes;
}

// ---------------------------------------------------------------------------
// Animation path building
// ---------------------------------------------------------------------------

export function buildFlowAnimationPaths(
  renderedLinks: Array<NetworkLink & { lineStyle: { width: number; curveness: number } }>,
  nodePointById: Map<string, { x: number; y: number }>,
  maxAnimatedFlowLinesPerArea: number,
  scaleMaxMw: number,
): NetworkAnimationPath[] {
  const animatedFlowLines = Array.from(
    renderedLinks.reduce((lineGroups, line) => {
      const area = line.area ?? "不明";
      const group = lineGroups.get(area) ?? [];
      group.push(line);
      lineGroups.set(area, group);
      return lineGroups;
    }, new Map<string, typeof renderedLinks>()),
  )
    .sort(([leftArea], [rightArea]) => compareAreaOrder(leftArea, rightArea))
    .flatMap(([, linesByArea]) =>
      linesByArea
        .sort((a, b) => b.absAvgMw - a.absAvgMw)
        .slice(0, maxAnimatedFlowLinesPerArea),
    )
    .map((line) => {
      const from = nodePointById.get(String(line.source));
      const to = nodePointById.get(String(line.target));
      if (!from || !to) {
        return null;
      }
      return {
        coords: buildCurvedLineCoords(from, to, line.lineStyle.curveness),
        absAvgMw: line.absAvgMw,
        lineStyle: {
          color: "rgba(125,211,252,0.42)",
          width: Math.max(0.9, line.lineStyle.width * 0.45),
          opacity: 0.34,
        },
      };
    })
    .filter((item) => item !== null);

  return animatedFlowLines.map((line, index) => ({
    id: `major-flow-${index}`,
    d: buildSvgQuadraticPath(line.coords),
    strokeWidth: Math.max(1.3, line.lineStyle.width + 0.2),
    durationSeconds: roundTo(1.7 + (index % 4) * 0.18, 2),
    delaySeconds: roundTo((index % 5) * 0.12, 2),
    magnitude: clamp(line.absAvgMw / scaleMaxMw, 0, 1),
  }));
}

export function buildIntertieAnimationPaths(
  intertieFacilityLines: Array<IntertieFacility & { coords: Array<[number, number]>; lineStyle: { width: number } }>,
  intertieBridgeLines: Array<IntertieBridge & { coords: Array<[number, number]>; lineStyle?: { width: number } }>,
  scaleMaxMw: number,
): NetworkAnimationPath[] {
  return [
    ...intertieFacilityLines.map((line, index) => ({
      id: `intertie-facility-${index}`,
      d: buildSvgQuadraticPath(line.coords),
      strokeWidth: Math.max(2.6, line.lineStyle.width + 0.5),
      durationSeconds: roundTo(2.2 + (index % 3) * 0.22, 2),
      delaySeconds: roundTo((index % 4) * 0.15, 2),
      magnitude: clamp(line.absMw / scaleMaxMw, 0, 1),
      kind: "intertie" as const,
      currentType: line.currentType,
      label: `${Array.from(line.intertieNames).join("/")} ${decimalFmt.format(line.absMw)}MW`,
    })),
    ...intertieBridgeLines.map((line, index) => ({
      id: `intertie-bridge-${index}`,
      d: buildSvgQuadraticPath(line.coords),
      strokeWidth: Math.max(2.4, (line.lineStyle?.width ?? 2) + 0.4),
      durationSeconds: roundTo(2.4 + (index % 3) * 0.2, 2),
      delaySeconds: roundTo((index % 4) * 0.18, 2),
      magnitude: clamp(line.absMw / scaleMaxMw, 0, 1),
      kind: "intertie" as const,
      currentType: undefined,
      label: `${Array.from(line.intertieNames).join("/")} ${decimalFmt.format(line.absMw)}MW`,
    })),
  ];
}

// ---------------------------------------------------------------------------
// Rendered link / intertie line builders
// ---------------------------------------------------------------------------

export function buildRenderedLinks(
  links: NetworkLink[],
  stationPositions: Map<string, { x: number; y: number }>,
  scaleMaxMw: number,
): Array<NetworkLink & { lineStyle: { width: number; opacity: number; curveness: number; color: string }; z: number }> {
  const linkCurveness = buildLinkCurvenessMap(links, stationPositions);

  return links.map((line) => {
    const ratio = line.absAvgMw / scaleMaxMw;
    const curveness = linkCurveness.get(`${line.source}=>${line.target}`) ?? 0.04;
    return {
      ...line,
      lineStyle: {
        width: 0.7 + ratio * 2.8,
        opacity: 0.58,
        curveness,
        color: "#8a929e",
      },
      z: 2,
    };
  });
}

export function buildIntertieBridgeLines(
  intertieBridgeMap: Map<string, IntertieBridge>,
  scaleMaxMw: number,
) {
  return Array.from(intertieBridgeMap.values())
    .map((bridge) => {
      const endpoints = buildAreaBridgeEndpoints(bridge.sourceArea, bridge.targetArea);
      if (!endpoints) {
        return null;
      }
      const ratio = bridge.absMw / scaleMaxMw;
      const bridgeLabelText = `${Array.from(bridge.intertieNames).join("/")} ${decimalFmt.format(bridge.absMw)} MW`;
      return {
        ...bridge,
        name: bridgeLabelText,
        coords: buildCurvedLineCoords(endpoints.from, endpoints.to, endpoints.curveness),
        lineStyle: {
          width: 1.2 + ratio * 3.2,
          opacity: 0.46,
          color: "#f47230",
          type: "solid" as const,
        },
        label: {
          show: true,
          formatter: bridgeLabelText,
          position: "middle" as const,
          fontSize: 9,
          color: "#334155",
          backgroundColor: "rgba(255,255,255,0.82)",
          borderRadius: 3,
          padding: [1, 4] as [number, number],
        },
      };
    })
    .filter((item) => item !== null);
}

export function buildIntertieFacilityLines(
  intertieFacilityMap: Map<string, IntertieFacility>,
  nodePointById: Map<string, { x: number; y: number }>,
  scaleMaxMw: number,
) {
  return Array.from(intertieFacilityMap.values())
    .map((line) => {
      const from = nodePointById.get(line.sourceNodeId);
      const to = nodePointById.get(line.targetNodeId);
      if (!from || !to) {
        return null;
      }
      const ratio = line.absMw / scaleMaxMw;
      const labelText = `${Array.from(line.intertieNames).join("/")} ${decimalFmt.format(line.absMw)} MW`;
      return {
        ...line,
        name: labelText,
        coords: buildCurvedLineCoords(from, to, line.currentType === "dc" ? 0.08 : 0.05),
        lineStyle: {
          width: 1.5 + ratio * 3.2,
          opacity: 0.72,
          color: "#f47230",
          type: (line.currentType === "dc" ? "dashed" : "solid") as "dashed" | "solid",
        },
        label: {
          show: true,
          formatter: labelText,
          position: "middle" as const,
          fontSize: 9,
          color: "#334155",
          backgroundColor: "rgba(255,255,255,0.82)",
          borderRadius: 3,
          padding: [1, 4] as [number, number],
        },
      };
    })
    .filter((item) => item !== null);
}

export { buildStationLayout, compareAreaOrder };
