"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState, Legend, Panel } from "@/components/ui/dashboard-ui";
import { ResponsiveECharts } from "@/components/ui/responsive-echarts";
import { SOUTHWEST_ISLANDS_INSET } from "@/lib/constants";
import { flowRampColor, formatMw } from "@/lib/chart-options/shared";
import { formatSlotRange, type DashboardModel } from "@/lib/dashboard-computations";
import {
  areNetworkOverlayViewportsEqual,
  attachNetworkFlowChartRoamHook,
  buildJapanGuideSvgPaths,
  DEFAULT_NETWORK_OVERLAY_VIEWPORT,
  formatSvgMatrixTransform,
  geoToCanvas,
  isNetworkPowerPlantSource,
  readNetworkOverlayViewport,
  type NetworkFlowChartHostElement,
  type NetworkOverlayViewport,
} from "@/lib/geo";
import { buildFlowNetworkOption, buildFlowNetworkTopology } from "@/lib/network-flow-builder";

const JAPAN_PATHS = buildJapanGuideSvgPaths();
const INTERTIE_COLOR = "#f47230";
const INSET_TOP_LEFT = geoToCanvas(SOUTHWEST_ISLANDS_INSET.frame.latMax, SOUTHWEST_ISLANDS_INSET.frame.lonMin);
const INSET_BOTTOM_RIGHT = geoToCanvas(SOUTHWEST_ISLANDS_INSET.frame.latMin, SOUTHWEST_ISLANDS_INSET.frame.lonMax);

export function GridMap({ model, slot, isDark }: { model: DashboardModel; slot: number; isDark: boolean }) {
  const hostRef = useRef<NetworkFlowChartHostElement | null>(null);
  const [viewport, setViewport] = useState<NetworkOverlayViewport>(DEFAULT_NETWORK_OVERLAY_VIEWPORT);

  const { data } = model;
  const published = slot < model.flowSlots;
  const lineSeries = data.flows.lineSeries;
  const interties = useMemo(
    () => model.interties.lines
      .filter((line) => line.status === "ok")
      .map((line) => ({
        intertieName: line.name,
        sourceArea: line.sourceArea,
        targetArea: line.targetArea,
        avgMw: 0,
        peakAbsMw: line.peakAbsMw ?? 0,
        values: line.values.map((value) => value ?? 0),
      })),
    [model],
  );
  const topology = useMemo(
    () => buildFlowNetworkTopology({
      areaSummaries: data.flows.areaSummaries,
      filteredIntertieSeries: interties,
      lineSeries,
      networkPowerPlants: (data.generation.plantSummaries ?? [])
        .filter((plant) => isNetworkPowerPlantSource(plant.sourceType))
        .map((plant) => ({ ...plant, avgOutputMw: plant.dailyKwh / 24 / 1000 })),
    }),
    [data, interties, lineSeries],
  );
  const { option, majorFlowAnimationPaths, intertieAnimationPaths } = useMemo(
    () => buildFlowNetworkOption(topology, {
      lineSeries,
      filteredIntertieSeries: interties,
      clampedNetworkFlowSlotIndex: slot,
      selectedFlowDateTimeLabel: formatSlotRange(slot),
      isDark,
    }),
    [topology, lineSeries, interties, slot, isDark],
  );

  const register = useCallback((chart: unknown) => {
    attachNetworkFlowChartRoamHook(chart, hostRef.current);
    const next = readNetworkOverlayViewport(chart);
    if (next) setViewport((current) => (areNetworkOverlayViewportsEqual(current, next) ? current : next));
  }, []);
  useEffect(() => {
    const host = hostRef.current;
    return () => { if (host) delete host.__occtoDispatchGraphRoam; };
  }, []);

  const maxLineMw = Math.max(...lineSeries.map((line) => line.peakAbsMw), 1);

  return (
    <Panel
      title="送電網マップ"
      slot={slot}
      testId="grid-map-panel"
      note="両端の変電所を特定できた線だけを描いています。位置は概略で、南西諸島は左上の枠内に移して描いています。発電所がどの変電所につながるかは公開データで確定できないため、線では結んでいません。ドラッグで移動、ホイールで拡大できます。"
    >
      {!published ? <EmptyState>この時刻の潮流は、まだ公表されていません。</EmptyState> : (
        <>
          <Legend items={[
            { label: "地内送電線（小）", color: flowRampColor(0, isDark), line: true },
            { label: `地内送電線（当日最大 ${formatMw(maxLineMw)}）`, color: flowRampColor(1, isDark), line: true },
            { label: "エリア間の連系線", color: INTERTIE_COLOR, line: true },
            { label: "変電所", color: "#7c838e" },
            { label: "変換所", color: "#6a4ce2" },
            { label: "発電所（大きさは日量）", color: "#f2a600" },
          ]} />
          <div data-testid="network-flow-chart" role="img" aria-label="送電網の潮流マップ" className="relative aspect-[9/10] overflow-hidden rounded-lg bg-canvas md:aspect-auto md:h-[clamp(480px,calc(100dvh-13rem),1100px)]" ref={hostRef}>
            <ResponsiveECharts
              option={option}
              style={{ height: "100%" }}
              onChartReady={register}
              onEvents={{
                finished: (_event: unknown, chart: unknown) => register(chart),
                graphRoam: (_event: unknown, chart: unknown) => register(chart),
              }}
            />
            <svg
              className="pointer-events-none absolute inset-0"
              viewBox={`0 0 ${viewport.width} ${viewport.height}`}
              preserveAspectRatio="xMidYMid meet"
              aria-hidden="true"
              fill="none"
              strokeLinecap="round"
            >
              <g data-testid="network-flow-overlay-roam" transform={formatSvgMatrixTransform(viewport.roam)}>
                {JAPAN_PATHS.map((island) => (
                  <path key={island.name} d={island.d} fill="var(--ink-2)" fillOpacity={0.07} stroke="var(--ink-2)" strokeOpacity={0.3} vectorEffect="non-scaling-stroke" />
                ))}
                <rect
                  data-testid="southwest-islands-inset"
                  x={INSET_TOP_LEFT.x}
                  y={INSET_TOP_LEFT.y}
                  width={INSET_BOTTOM_RIGHT.x - INSET_TOP_LEFT.x}
                  height={INSET_BOTTOM_RIGHT.y - INSET_TOP_LEFT.y}
                  stroke="var(--ink-2)"
                  strokeOpacity={0.3}
                  vectorEffect="non-scaling-stroke"
                />
                {[...majorFlowAnimationPaths, ...intertieAnimationPaths].map((path) => {
                  const color = path.kind === "intertie" ? INTERTIE_COLOR : flowRampColor(path.magnitude, isDark);
                  return (
                    <g key={path.id} stroke={color}>
                      <path d={path.d} vectorEffect="non-scaling-stroke" strokeOpacity={0.35} strokeWidth={path.strokeWidth + 1} />
                      <path d={path.d} vectorEffect="non-scaling-stroke" strokeWidth={path.strokeWidth} strokeDasharray="14 13" className="flow-dash" />
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>
        </>
      )}
    </Panel>
  );
}
