"use client";

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref, type RefObject } from "react";
import { formatSvgMatrixTransform, type NetworkOverlayViewport } from "@/lib/geo";
import { describeHover, findHoverKey, type HoverLine, type HoverSpot, type PlantOutput } from "@/lib/network-hover";

export type MapHoverHandle = { setViewport: (viewport: NetworkOverlayViewport) => void };

const POINTER_GAP = 14;
const TOUCH_TOLERANCE = 18;
const TAP_MOVE_LIMIT = 8;

/**
 * 指した設備の、選択中のコマの値を示す。
 * 指したまま時刻を動かすと、その場で値が変わる。地図本体は再描画しない。
 */
export function MapHover({ hostRef, spots, lines, outputs, timeLabel, ref }: {
  hostRef: RefObject<HTMLElement | null>;
  spots: HoverSpot[];
  lines: HoverLine[];
  outputs: Map<string, PlantOutput>;
  timeLabel: string;
  ref: Ref<MapHoverHandle>;
}) {
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const groupRef = useRef<SVGGElement>(null);
  const viewportRef = useRef<NetworkOverlayViewport | null>(null);
  const pointerRef = useRef<{ x: number; y: number; tolerance?: number } | null>(null);
  const targetsRef = useRef({ spots, lines });

  const placeTooltip = useCallback(() => {
    const [tooltip, host, pointer] = [tooltipRef.current, hostRef.current, pointerRef.current];
    if (!tooltip || !host || !pointer) return;
    const { offsetWidth: width, offsetHeight: height } = tooltip;
    // 右下に出し、はみ出すときは反対側へ回す
    const place = (at: number, size: number, limit: number) =>
      Math.max(4, Math.min(at + POINTER_GAP + size <= limit ? at + POINTER_GAP : at - POINTER_GAP - size, limit - size - 4));
    tooltip.style.transform = `translate(${place(pointer.x, width, host.clientWidth)}px, ${place(pointer.y, height, host.clientHeight)}px)`;
  }, [hostRef]);

  const refresh = useCallback(() => {
    const [pointer, viewport] = [pointerRef.current, viewportRef.current];
    setHoverKey(pointer && viewport
      ? findHoverKey(targetsRef.current.spots, targetsRef.current.lines, viewport.roam, pointer, pointer.tolerance)
      : null);
    placeTooltip();
  }, [placeTooltip]);

  useImperativeHandle(ref, () => ({
    setViewport: (viewport) => {
      const previous = viewportRef.current?.roam;
      const { roam } = viewport;
      if (previous && previous.x === roam.x && previous.y === roam.y && previous.scaleX === roam.scaleX) return;
      viewportRef.current = viewport;
      groupRef.current?.setAttribute("transform", formatSvgMatrixTransform(roam));
      refresh();
    },
  }), [refresh]);

  useEffect(() => { targetsRef.current = { spots, lines }; }, [spots, lines]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let pressed: { x: number; y: number } | null = null;
    const locate = (event: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const clear = () => { pointerRef.current = null; refresh(); };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      // 地図をドラッグしている間は出さない
      if (event.buttons !== 0) { clear(); return; }
      pointerRef.current = locate(event);
      refresh();
    };
    const onDown = (event: PointerEvent) => { pressed = locate(event); clear(); };
    const onUp = (event: PointerEvent) => {
      const at = locate(event);
      const tapped = pressed && Math.hypot(at.x - pressed.x, at.y - pressed.y) <= TAP_MOVE_LIMIT;
      pressed = null;
      const touch = event.pointerType === "touch";
      if (touch && !tapped) return;
      pointerRef.current = touch ? { ...at, tolerance: TOUCH_TOLERANCE } : at;
      refresh();
    };
    // タッチでは指を離した直後にも届くため、タップで出した表示を消さない
    const onLeave = (event: PointerEvent) => { if (event.pointerType !== "touch") clear(); };
    host.addEventListener("pointermove", onMove);
    host.addEventListener("pointerdown", onDown);
    host.addEventListener("pointerup", onUp);
    host.addEventListener("pointerleave", onLeave);
    return () => {
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerdown", onDown);
      host.removeEventListener("pointerup", onUp);
      host.removeEventListener("pointerleave", onLeave);
    };
  }, [hostRef, refresh]);

  const detail = useMemo(
    () => (hoverKey ? describeHover(hoverKey, spots, lines, outputs) : null),
    [hoverKey, spots, lines, outputs],
  );
  // 内容で大きさが変わるため、描画のたびに位置を合わせ直す
  useLayoutEffect(placeTooltip, [detail, placeTooltip]);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <svg className="absolute inset-0 h-full w-full" fill="none" strokeLinecap="round" aria-hidden="true">
        <g ref={groupRef} stroke="var(--ink)">
          {detail?.highlightPaths.map((d) => (
            <path key={d} d={d} strokeOpacity={0.5} strokeWidth={detail.spot ? 3 : 5} vectorEffect="non-scaling-stroke" />
          ))}
          {/* 長さ 0 の線は、拡大率によらず一定の大きさの丸になる */}
          {detail?.spot ? (
            <path d={`M ${detail.spot.x} ${detail.spot.y} h 0.001`} strokeOpacity={0.35} strokeWidth={detail.spot.radius * 2 + 12} vectorEffect="non-scaling-stroke" />
          ) : null}
        </g>
      </svg>
      {detail ? (
        <div
          ref={tooltipRef}
          role="tooltip"
          data-testid="grid-map-tooltip"
          className="absolute left-0 top-0 w-max max-w-[min(22rem,calc(100%-8px))] rounded-lg border border-line bg-surface px-3 py-2 text-xs leading-5 text-ink shadow-lg"
        >
          <div className="tabular-nums text-ink-2">{timeLabel}</div>
          {detail.sections.map((section, index) => (
            <div key={index} className={index > 0 ? "mt-1.5 border-t border-line pt-1.5" : ""}>
              <div className="font-bold">{section.title}</div>
              <div className="text-ink-2">{section.subtitle}</div>
              {section.rows.map((row, rowIndex) => (
                <div key={rowIndex} className="flex justify-between gap-4">
                  <span className="min-w-0">{row.label}</span>
                  <span className={`shrink-0 tabular-nums ${rowIndex === 0 ? "font-bold" : ""}`}>{row.value}</span>
                </div>
              ))}
              {section.more ? <div className="text-ink-2">{section.more}</div> : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
