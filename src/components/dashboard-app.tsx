"use client";

import { useCallback, useDeferredValue, useSyncExternalStore } from "react";
import type { DashboardData } from "@/lib/dashboard-types";
import { ALL_AREAS, SLOT_COUNT } from "@/lib/dashboard-computations";
import { toInputDateValue, toDisplayDateValue } from "@/lib/formatters";
import { useDashboardData } from "@/hooks/use-dashboard-data";
import { useUrlState } from "@/hooks/use-url-state";
import { useViewport } from "@/hooks/use-viewport";
import { Notice, Panel } from "@/components/ui/dashboard-ui";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { AppNav, ControlBar, VIEWS, type ViewId } from "@/components/sections/dashboard-header";
import { SummaryCards } from "@/components/sections/summary-cards-section";
import { AreaMap } from "@/components/sections/area-map-section";
import { AreaSupplyCharts, AreaTable, ReserveHeatmap } from "@/components/sections/area-cards-section";
import { AreaGenerationPanel, SourceMixPanel, SupplyDemandPanel } from "@/components/sections/generation-section";
import { UnitExplorer } from "@/components/sections/generator-status-section";
import { IntertieSection } from "@/components/sections/congestion-section";
import { GridMap } from "@/components/sections/network-section";
import { LineExplorer } from "@/components/sections/rankings-section";
import { JepxPanel } from "@/components/sections/jepx-market-section";
import { DataNotes } from "@/components/sections/data-notes-section";

const STALE_AFTER_DAYS = 3;

function subscribeTheme(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}
const readIsDark = () => document.documentElement.classList.contains("dark");

const noSubscription = () => () => {};
/** 日本時間の今日（日単位の通し番号）。静的書き出し時は null。 */
const readTodayJst = () => Math.floor((Date.now() + 9 * 3600_000) / 86_400_000);

export function DashboardApp({ initialData, availableDates }: { initialData: DashboardData; availableDates: string[] }) {
  const { isMobileViewport } = useViewport();
  const isDark = useSyncExternalStore(subscribeTheme, readIsDark, () => false);
  const today = useSyncExternalStore<number | null>(noSubscription, readTodayJst, () => null);
  const { params, update } = useUrlState();

  const dateParam = params.get("date");
  const { model, dates, latestDate, isLoading, error } = useDashboardData(
    initialData,
    availableDates,
    dateParam && toInputDateValue(dateParam) ? toDisplayDateValue(dateParam) : null,
  );

  const view = VIEWS.find((item) => item.id === params.get("view")) ?? VIEWS[0];
  const areaParam = params.get("area");
  const area = areaParam && model.areas.includes(areaParam) ? areaParam : ALL_AREAS;
  const timeMatch = params.get("time")?.match(/^([01]\d|2[0-3]):?([03])0$/);
  const slot = timeMatch ? Number(timeMatch[1]) * 2 + (timeMatch[2] === "3" ? 1 : 0) : model.peakDemandSlot;
  // 重い描画は遅らせ、スライダーの追従性を優先する
  const deferredSlot = useDeferredValue(slot);

  const setSlot = useCallback((next: number) => {
    const clamped = Math.min(SLOT_COUNT - 1, Math.max(0, next));
    update({ time: `${String(Math.floor(clamped / 2)).padStart(2, "0")}${clamped % 2 ? "30" : "00"}` });
  }, [update]);
  const setArea = useCallback((next: string) => update({ area: next === ALL_AREAS ? null : next }), [update]);
  const toggleArea = useCallback((next: string) => setArea(next === area ? ALL_AREAS : next), [area, setArea]);
  const setView = useCallback((next: ViewId) => {
    update({ view: next === "overview" ? null : next });
    window.scrollTo({ top: 0 });
  }, [update]);

  const targetDate = model.data.meta.targetDate;
  const latestDay = Math.floor(Date.parse(`${toInputDateValue(latestDate)}T00:00:00Z`) / 86_400_000);
  const ageDays = today === null ? 0 : today - latestDay;
  const common = { model, area, slot: deferredSlot, isDark, onSelectSlot: setSlot };

  return (
    <div className="lg:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2">
        本文へ移動
      </a>
      <AppNav view={view.id} onChange={setView} />
      <main id="main" className="mx-auto min-w-0 max-w-[1480px] flex-1 px-3 pb-24 md:px-6 lg:pb-10">
        <header className="flex items-center justify-between gap-3 pt-4 lg:pt-5">
          <h1 className="text-lg font-bold md:text-xl">
            {view.id === "about" ? "データについて" : view.label}
            <span className="ml-3 text-sm font-normal tabular-nums text-ink-2">{targetDate}</span>
          </h1>
          <div className="sm:hidden"><ThemeToggle /></div>
        </header>
        <ControlBar
          shownDate={targetDate}
          dates={dates}
          isLoading={isLoading}
          onDateChange={(date) => update({ date: date === initialData.meta.targetDate ? null : toInputDateValue(date) })}
          area={area}
          areas={model.areas}
          onAreaChange={setArea}
          showTime={view.id !== "about"}
          slot={slot}
          peakDemandSlot={model.peakDemandSlot}
          onSlotChange={setSlot}
        />
        <div className={`mt-4 flex flex-col gap-4 transition-opacity ${isLoading ? "opacity-50" : ""}`} aria-busy={isLoading}>
          {error ? <Notice>{error}</Notice> : null}
          {ageDays > STALE_AFTER_DAYS ? (
            <Notice>最新データは {latestDate}（{ageDays}日前）です。現在の需給状況ではありません。</Notice>
          ) : null}
          {model.interties.missingNames.length > 0 && (view.id === "overview" || view.id === "intertie") ? (
            <Notice>
              この日は連系線データの一部を取得できていません（{model.interties.missingNames.length}区分）。影響するエリアの差引は表示しません。
            </Notice>
          ) : null}

          {view.id === "overview" ? (
            <>
              <SummaryCards model={model} area={area} slot={deferredSlot} />
              <div className="grid items-start gap-4 xl:grid-cols-2">
                <Panel title="エリア間の流れ" slot={deferredSlot} testId="area-map-panel" note="箱の数値は需要と広域予備率です。エリアを選ぶと、ほかの表示も絞り込まれます。">
                  <AreaMap model={model} slot={deferredSlot} selectedArea={area} onSelectArea={toggleArea} compact={isMobileViewport} />
                </Panel>
                <div className="flex min-w-0 flex-col gap-4">
                  <SupplyDemandPanel {...common} />
                  {model.data.jepx?.spot ? <JepxPanel spot={model.data.jepx.spot} area={area} slot={deferredSlot} isDark={isDark} onSelectSlot={setSlot} /> : null}
                </div>
              </div>
              <AreaTable model={model} area={area} slot={deferredSlot} onSelectArea={toggleArea} />
            </>
          ) : null}
          {view.id === "supply" ? (
            <>
              <AreaTable model={model} area={area} slot={deferredSlot} onSelectArea={toggleArea} />
              <ReserveHeatmap {...common} />
              <AreaSupplyCharts {...common} onSelectArea={toggleArea} />
            </>
          ) : null}
          {view.id === "generation" ? (
            <>
              <SupplyDemandPanel {...common} />
              <div className="grid items-start gap-4 xl:grid-cols-2">
                <SourceMixPanel model={model} area={area} isDark={isDark} />
                <AreaGenerationPanel model={model} area={area} isDark={isDark} />
              </div>
              <UnitExplorer {...common} />
            </>
          ) : null}
          {view.id === "intertie" ? <IntertieSection {...common} /> : null}
          {view.id === "grid" ? (
            <>
              <GridMap model={model} slot={deferredSlot} isDark={isDark} />
              <LineExplorer {...common} isMobile={isMobileViewport} />
            </>
          ) : null}
          {view.id === "about" ? <DataNotes model={model} /> : null}
          <footer className="py-4 text-xs text-ink-2">
            OCCTOの公開データをもとにした非公式の可視化です。
            <button type="button" className="ml-1 text-accent underline underline-offset-2" onClick={() => setView("about")}>数値の読み方</button>
          </footer>
        </div>
      </main>
    </div>
  );
}
