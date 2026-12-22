"use client";

import { formatMw } from "@/lib/chart-options/shared";
import { buildAreaSnapshot, describeFlow, reserveLevel, type DashboardModel } from "@/lib/dashboard-computations";

type Layout = {
  width: number;
  height: number;
  box: [number, number];
  nameSize: number;
  textSize: number;
  points: Record<string, [number, number]>;
  loopLabel: [number, number];
};

const WIDE: Layout = {
  width: 760,
  height: 560,
  box: [128, 66],
  nameSize: 16,
  textSize: 13,
  points: {
    北海道: [670, 45], 東北: [670, 180], 東京: [670, 330], 中部: [475, 480], 北陸: [450, 215], 関西: [345, 368],
    中国: [160, 245], 四国: [275, 512], 九州: [75, 400], 沖縄: [75, 512],
  },
  loopLabel: [448, 348],
};

const COMPACT: Layout = {
  width: 390,
  height: 560,
  box: [92, 58],
  nameSize: 14,
  textSize: 11.5,
  points: {
    北海道: [335, 35], 東北: [335, 150], 東京: [335, 275], 中部: [280, 395], 北陸: [205, 200], 関西: [170, 320],
    中国: [55, 225], 四国: [170, 480], 九州: [55, 402], 沖縄: [55, 520],
  },
  loopLabel: [222, 262],
};

const LEVEL_COLORS = { critical: "#dc3c3d", serious: "#f18a59", warning: "#fbb315", good: "#0aac23" } as const;

/** 線ごとの値が公表されない、中部・北陸・関西の3エリア */
const LOOP_AREAS = ["北陸", "中部", "関西"];

/** 箱の中心同士を結ぶ線を、箱の縁で切り取る */
function clipToBoxes(from: [number, number], to: [number, number], [boxWidth, boxHeight]: [number, number]) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const ratio = Math.min(
    dx === 0 ? Infinity : (boxWidth / 2 + 3) / Math.abs(dx),
    dy === 0 ? Infinity : (boxHeight / 2 + 3) / Math.abs(dy),
  );
  return {
    start: [from[0] + dx * ratio, from[1] + dy * ratio],
    end: [to[0] - dx * ratio, to[1] - dy * ratio],
  };
}

export function AreaMap({
  model,
  slot,
  selectedArea,
  onSelectArea,
  compact,
}: {
  model: DashboardModel;
  slot: number;
  selectedArea: string;
  onSelectArea: (area: string) => void;
  compact: boolean;
}) {
  const layout = compact ? COMPACT : WIDE;
  const [boxWidth, boxHeight] = layout.box;
  const scaleMax = Math.max(...model.interties.lines.map((line) => line.peakAbsMw ?? 0), 1);
  const loop = LOOP_AREAS.map((area) => layout.points[area].join(",")).join(" ");

  return (
    <svg
      data-testid="area-map"
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      className="h-auto w-full"
      role="group"
      aria-label="エリアの需要・広域予備率と連系線の潮流"
    >
      <defs>
        <marker id="flow-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="13" markerHeight="13" markerUnits="userSpaceOnUse" orient="auto">
          <path d="M0 0L10 5L0 10z" fill="var(--accent)" />
        </marker>
      </defs>

      <polygon points={loop} fill="var(--sunken)" stroke="var(--sunken)" strokeWidth={compact ? 28 : 44} strokeLinejoin="round" />
      <text x={layout.loopLabel[0]} y={layout.loopLabel[1]} textAnchor="middle" fontSize={layout.textSize - 1} fill="var(--ink-2)">
        <tspan x={layout.loopLabel[0]}>線ごとの</tspan>
        <tspan x={layout.loopLabel[0]} dy="1.4em">実績なし</tspan>
      </text>

      {model.interties.lines.map((line) => {
        const value = line.values[slot];
        if (line.status === "allZero" || (LOOP_AREAS.includes(line.sourceArea) && LOOP_AREAS.includes(line.targetArea))) return null;
        const flow = describeFlow(line, value ?? 0);
        const { start, end } = clipToBoxes(layout.points[flow.from], layout.points[flow.to], layout.box);
        const middle = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
        const path = `M${start[0]} ${start[1]}L${end[0]} ${end[1]}`;
        const text = value == null ? "データなし" : formatMw(flow.absMw);
        const labelWidth = text.length * layout.textSize * (value == null ? 1.05 : 0.62) + 8;
        return (
          <g key={line.name}>
            <title>{`${line.shortName}: ${value == null ? text : `${flow.from} → ${flow.to} ${text}`}`}</title>
            {value == null ? (
              <path d={path} stroke="var(--line)" strokeWidth={2} strokeDasharray="3 5" />
            ) : (
              <>
                <path d={path} stroke="var(--accent)" strokeOpacity={0.3} strokeWidth={2 + (flow.absMw / scaleMax) * 9} />
                <path d={path} stroke="var(--accent)" strokeWidth={2} strokeDasharray="14 13" className="flow-dash" markerEnd="url(#flow-arrow)" />
              </>
            )}
            <rect x={middle[0] - labelWidth / 2} y={middle[1] - layout.textSize * 0.8} width={labelWidth} height={layout.textSize * 1.6} rx={4} fill="var(--surface)" />
            <text x={middle[0]} y={middle[1] + layout.textSize * 0.36} textAnchor="middle" fontSize={layout.textSize} fontWeight={value == null ? 400 : 700} fill={value == null ? "var(--ink-2)" : "var(--ink)"}>
              {text}
            </text>
          </g>
        );
      })}

      {model.areas.filter((area) => layout.points[area]).map((area) => {
        const [x, y] = layout.points[area];
        const snapshot = buildAreaSnapshot(model, area, slot);
        const selected = area === selectedArea;
        const rate = snapshot.blockReserveRate;
        return (
          <g
            key={area}
            role="button"
            tabIndex={0}
            aria-pressed={selected}
            aria-label={`${area} 需要 ${formatMw(snapshot.demandMw)} 広域予備率 ${rate?.toFixed(1) ?? "不明"}%`}
            className="cursor-pointer"
            transform={`translate(${x - boxWidth / 2} ${y - boxHeight / 2})`}
            onClick={() => onSelectArea(area)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSelectArea(area);
              }
            }}
          >
            <rect width={boxWidth} height={boxHeight} rx={9} fill={selected ? "var(--accent-soft)" : "var(--surface)"} stroke={selected ? "var(--accent)" : "var(--line)"} strokeWidth={selected ? 2 : 1.25} />
            <text x={10} y={boxHeight * 0.33} fontSize={layout.nameSize} fontWeight={700} fill="var(--ink)">{area}</text>
            <text x={10} y={boxHeight * 0.61} fontSize={layout.textSize} fill="var(--ink)">{formatMw(snapshot.demandMw)}</text>
            {rate === null ? null : (
              <>
                <circle cx={14} cy={boxHeight * 0.82} r={3.5} fill={LEVEL_COLORS[reserveLevel(rate).key]} />
                <text x={22} y={boxHeight * 0.88} fontSize={layout.textSize - 1} fill="var(--ink-2)">予備率 {rate.toFixed(1)}%</text>
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
}
