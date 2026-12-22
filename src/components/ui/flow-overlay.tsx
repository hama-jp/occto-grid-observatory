"use client";

import { useEffect, useRef, type Ref, useImperativeHandle } from "react";
import { buildJapanGuideSvgPaths, DEFAULT_NETWORK_OVERLAY_VIEWPORT, areNetworkOverlayViewportsEqual, formatSvgMatrixTransform, type NetworkOverlayViewport } from "@/lib/geo";

export type FlowPath = { id: string; d: string; color: string; width: number };
export type FlowOverlayHandle = { setViewport: (viewport: NetworkOverlayViewport) => void };

const JAPAN_PATHS = buildJapanGuideSvgPaths();
const DASH = [14, 13];
const DASH_SPEED = 15; // px / 秒
const FRAME_INTERVAL_MS = 50;

/**
 * 海岸線と潮流の線。地図の移動・拡大のたびに React を再描画しないよう、変換は DOM へ直接書き込む。
 * 流れる破線は本数が多く、SVG のアニメーションでは負荷が高いため canvas に描く。
 */
export function FlowOverlay({ paths, ref }: { paths: FlowPath[]; ref: Ref<FlowOverlayHandle> }) {
  const groupRef = useRef<SVGGElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef(DEFAULT_NETWORK_OVERLAY_VIEWPORT);
  const drawRef = useRef(() => {});

  useImperativeHandle(ref, () => ({
    setViewport: (viewport) => {
      if (areNetworkOverlayViewportsEqual(viewportRef.current, viewport)) return;
      viewportRef.current = viewport;
      groupRef.current?.setAttribute("transform", formatSvgMatrixTransform(viewport.roam));
      drawRef.current();
    },
  }), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const shapes = paths.map((path) => ({ ...path, shape: new Path2D(path.d) }));

    const draw = () => {
      const { width, height, roam } = viewportRef.current;
      const ratio = window.devicePixelRatio || 1;
      const [pixelWidth, pixelHeight] = [Math.round(width * ratio), Math.round(height * ratio)];
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      // 枠に合わせて伸縮させると点や海岸線とずれるため、表示上の大きさもグラフの座標に固定する
      canvas.style.width = `${pixelWidth / ratio}px`;
      canvas.style.height = `${pixelHeight / ratio}px`;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, pixelWidth, pixelHeight);
      context.setTransform(roam.scaleX * ratio, 0, 0, roam.scaleY * ratio, roam.x * ratio, roam.y * ratio);
      // 線の太さと破線の間隔は、拡大率によらず画面上で一定にする
      context.lineCap = "round";
      context.setLineDash(DASH.map((length) => length / roam.scaleX));
      context.lineDashOffset = -((performance.now() / 1000) * DASH_SPEED % (DASH[0] + DASH[1])) / roam.scaleX;
      for (const { shape, color, width: lineWidth } of shapes) {
        context.strokeStyle = color;
        context.lineWidth = lineWidth / roam.scaleX;
        context.stroke(shape);
      }
    };
    drawRef.current = draw;
    draw();

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer = 0;
    let frame = 0;
    const tick = () => {
      draw();
      timer = window.setTimeout(() => { frame = requestAnimationFrame(tick); }, FRAME_INTERVAL_MS - 8);
    };
    const stop = () => { window.clearTimeout(timer); cancelAnimationFrame(frame); };
    // 画面外では止める
    const observer = new IntersectionObserver(([entry]) => {
      stop();
      if (entry.isIntersecting) tick();
    });
    observer.observe(canvas);
    return () => { observer.disconnect(); stop(); };
  }, [paths]);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <svg className="absolute inset-0 h-full w-full" fill="none" strokeLinecap="round">
        <g ref={groupRef} data-testid="network-flow-overlay-roam">
          {JAPAN_PATHS.map((island) => (
            <path key={island.name} d={island.d} fill="var(--ink-2)" fillOpacity={0.07} stroke="var(--ink-2)" strokeOpacity={0.3} vectorEffect="non-scaling-stroke" />
          ))}
          {paths.map((path) => (
            <path key={path.id} d={path.d} stroke={path.color} strokeOpacity={0.35} strokeWidth={path.width + 1} vectorEffect="non-scaling-stroke" />
          ))}
        </g>
      </svg>
      <canvas ref={canvasRef} className="absolute left-0 top-0 max-w-none" />
    </div>
  );
}
