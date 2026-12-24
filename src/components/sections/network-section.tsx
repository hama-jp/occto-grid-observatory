"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState, Legend, Panel } from "@/components/ui/dashboard-ui";
import { FlowOverlay, type FlowOverlayHandle } from "@/components/ui/flow-overlay";
import { MapHover, type MapHoverHandle } from "@/components/ui/map-hover";
import { ResponsiveECharts } from "@/components/ui/responsive-echarts";
import { flowRampColor, formatMw } from "@/lib/chart-options/shared";
import { formatSlotRange, type DashboardModel } from "@/lib/dashboard-computations";
import {
  attachNetworkFlowChartRoamHook,
  fitNetworkChartToMainland,
  isNetworkPowerPlantSource,
  readNetworkOverlayViewport,
  type NetworkFlowChartHostElement,
} from "@/lib/geo";
import { buildFlowNetworkOption, buildFlowNetworkTopology } from "@/lib/network-flow-builder";
import { buildHoverLines, buildHoverSpots, buildPlantOutputs } from "@/lib/network-hover";

/** 点と灰色の線は作り直しに時間がかかるため、時刻の操作が落ち着いてから更新する */
const CHART_UPDATE_DELAY_MS = 250;
const INTERTIE_COLOR = "#f47230";

export const GridMap = memo(function GridMap({ model, slot, isDark }: { model: DashboardModel; slot: number; isDark: boolean }) {
  const hostRef = useRef<NetworkFlowChartHostElement | null>(null);
  const overlayRef = useRef<FlowOverlayHandle | null>(null);
  const hoverRef = useRef<MapHoverHandle | null>(null);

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
  const { option, majorFlowAnimationPaths, intertieAnimationPaths, hoverLines } = useMemo(
    () => buildFlowNetworkOption(topology, {
      lineSeries,
      filteredIntertieSeries: interties,
      clampedNetworkFlowSlotIndex: slot,
      isDark,
    }),
    [topology, lineSeries, interties, slot, isDark],
  );

  const spots = useMemo(() => buildHoverSpots(topology), [topology]);
  const lines = useMemo(() => buildHoverLines(hoverLines, model, slot), [hoverLines, model, slot]);
  const outputs = useMemo(() => buildPlantOutputs(model, slot), [model, slot]);

  const [chartOption, setChartOption] = useState(option);
  useEffect(() => {
    const timer = setTimeout(() => setChartOption(option), CHART_UPDATE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [option]);

  const flowPaths = useMemo(
    () => [...majorFlowAnimationPaths, ...intertieAnimationPaths].map((path) => ({
      id: path.id,
      d: path.d,
      width: path.strokeWidth,
      color: path.kind === "intertie" ? INTERTIE_COLOR : flowRampColor(path.magnitude, isDark),
    })),
    [majorFlowAnimationPaths, intertieAnimationPaths, isDark],
  );

  const register = useCallback((chart: unknown) => {
    attachNetworkFlowChartRoamHook(chart, hostRef.current);
    const next = readNetworkOverlayViewport(chart);
    if (!next) return;
    overlayRef.current?.setViewport(next);
    hoverRef.current?.setViewport(next);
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
      note="両端の変電所を特定できた線だけを描いています。位置は概略です。発電所がどの変電所につながるかは公開データで確定できないため、線では結んでいません。設備や線を指すと、選択中の時刻の値を表示します（タッチ画面ではタップ）。変電所の流入・流出は、この図に描いた線だけの合計です。ドラッグで移動、ホイールで拡大できます。本土と系統がつながっていない沖縄は、地図を右上へドラッグすると見られます。"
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
              option={chartOption}
              style={{ height: "100%" }}
              onChartReady={(chart) => { fitNetworkChartToMainland(chart); register(chart); }}
              onEvents={{
                rendered: (_event: unknown, chart: unknown) => register(chart),
                graphRoam: (_event: unknown, chart: unknown) => register(chart),
              }}
            />
            <FlowOverlay ref={overlayRef} paths={flowPaths} />
            <MapHover ref={hoverRef} hostRef={hostRef} spots={spots} lines={lines} outputs={outputs} timeLabel={formatSlotRange(slot)} />
          </div>
        </>
      )}
    </Panel>
  );
});
