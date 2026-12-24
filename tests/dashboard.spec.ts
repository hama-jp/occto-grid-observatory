import { expect, test, type Page } from "@playwright/test";
import {
  AREA_ORDER,
  buildMockDashboardDatePayload,
  expectLocatorToContainChartSignal,
  expectLocatorToContainMotion,
  getSelectOptions,
  openView,
  waitForChartSurface,
  waitForDashboardReady,
} from "./helpers/dashboard";

const heading = (page: Page, name: string | RegExp) => page.getByRole("heading", { level: 2, name });

test("each view renders its key panels", async ({ page }) => {
  await waitForDashboardReady(page);
  await expect(page.getByTestId("summary")).toBeVisible();
  await expect(page.getByTestId("area-map")).toBeVisible();
  await expect(page.getByTestId("area-table")).toBeVisible();

  await openView(page, "需給");
  await waitForChartSurface(page.getByTestId("reserve-heatmap"));
  await waitForChartSurface(page.getByTestId("supply-panel"));

  await openView(page, "発電");
  await waitForChartSurface(page.getByTestId("generation-trend-chart"));
  await expect(page.getByTestId("source-mix-panel")).toBeVisible();
  await expect(page.getByTestId("unit-panel")).toBeVisible();

  await openView(page, "連系線");
  await expect(page.getByTestId("intertie-panel")).toBeVisible();

  await openView(page, "送電網");
  await waitForChartSurface(page.getByTestId("network-flow-chart"));
  await waitForChartSurface(page.getByTestId("line-heatmap"));
  await expect(page.getByTestId("line-table-panel")).toBeVisible();

  await openView(page, "データ");
  await expect(heading(page, "数値の読み方")).toBeVisible();
});

test("area selector and table use utility-area ordering", async ({ page }) => {
  await waitForDashboardReady(page);
  expect(await getSelectOptions(page.getByLabel("エリア", { exact: true }))).toEqual(["全国", ...AREA_ORDER]);
  expect(await page.getByTestId("area-table").locator("tbody tr td:first-child").allInnerTexts()).toEqual([...AREA_ORDER]);
});

test("area selection is shared by every view and kept in the URL", async ({ page }) => {
  await waitForDashboardReady(page);
  await page.getByTestId("area-map").getByRole("button", { name: /^九州 / }).click();
  await expect(page.getByLabel("エリア", { exact: true })).toHaveValue("九州");
  await expect(page.getByTestId("summary")).toContainText("九州の需要");

  await openView(page, "発電");
  await expect(heading(page, "発電ユニット（九州）")).toBeVisible();
  await expect.poll(() => new URL(page.url()).searchParams.get("area")).toBe("九州");

  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("発電");
  await expect(heading(page, "発電ユニット（九州）")).toBeVisible();
});

test("time slider updates every time-scoped panel", async ({ page }) => {
  await waitForDashboardReady(page);
  const slider = page.getByLabel("表示時刻", { exact: true });
  await expect(slider).toHaveAttribute("max", "47");

  await slider.focus();
  await page.keyboard.press("Home");
  await expect(page.getByTestId("selected-slot")).toHaveText("00:00–00:30");
  await expect(page.getByTestId("area-map-panel")).toContainText("00:00–00:30");

  await page.keyboard.press("End");
  await expect(page.getByTestId("selected-slot")).toHaveText("23:30–24:00");
  await expect(page.getByTestId("area-map-panel")).toContainText("23:30–24:00");
  await expect(page.getByTestId("area-table")).toContainText("23:30–24:00");
  await waitForChartSurface(page.getByTestId("generation-trend-chart"));
});

test("clicking a chart selects the time at that position", async ({ page }) => {
  await waitForDashboardReady(page, "?time=0000");
  const chart = page.getByTestId("generation-trend-chart");
  const box = await chart.boundingBox();
  if (!box) throw new Error("chart has no box");
  await expect(async () => {
    await chart.click({ position: { x: box.width * 0.6, y: box.height * 0.5 } });
    await expect(page.getByTestId("selected-slot")).not.toHaveText("00:00–00:30", { timeout: 1000 });
  }).toPass();
});

test("chart panels offer the same values as a table", async ({ page }) => {
  await waitForDashboardReady(page);
  const panel = page.getByTestId("generation-trend-panel");
  await panel.getByRole("button", { name: "表で見る" }).click();
  await expect(panel.locator("tbody tr")).toHaveCount(48);
  await panel.getByRole("button", { name: "グラフで見る" }).click();
  await waitForChartSurface(page.getByTestId("generation-trend-chart"));
});

test("unit list can be searched and expanded", async ({ page }) => {
  await waitForDashboardReady(page, "?view=generation");
  const panel = page.getByTestId("unit-panel");
  await panel.getByLabel("発電所を検索").fill("玄海");
  const rows = panel.locator("tbody button");
  await expect(rows.first()).toContainText("玄海");
  await rows.first().click();
  await waitForChartSurface(panel.getByRole("img"));
});

test("charts follow their containers when the viewport is resized", async ({ page }) => {
  await waitForDashboardReady(page);
  const chart = page.getByTestId("generation-trend-chart");

  await page.setViewportSize({ width: 900, height: 900 });
  await expect.poll(() => chart.evaluate((node) => {
    const surface = node.querySelector("canvas, svg");
    if (!surface) return Number.POSITIVE_INFINITY;
    return Math.abs(surface.getBoundingClientRect().width - node.getBoundingClientRect().width);
  })).toBeLessThanOrEqual(1);

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect.poll(() => chart.evaluate((node) => {
    const surface = node.querySelector("canvas, svg");
    if (!surface) return Number.POSITIVE_INFINITY;
    return Math.abs(surface.getBoundingClientRect().width - node.getBoundingClientRect().width);
  })).toBeLessThanOrEqual(1);
});

test("network flow chart keeps visible motion on major lines", async ({ page }) => {
  await waitForDashboardReady(page);
  await openView(page, "送電網");

  const chart = page.getByTestId("network-flow-chart");
  await waitForChartSurface(chart);
  await expectLocatorToContainMotion(chart, 0.0025);
});

test("grid map fills its panel and keeps map marks small when zoomed", async ({ page }) => {
  await waitForDashboardReady(page);
  await openView(page, "送電網");
  const chart = page.getByTestId("network-flow-chart");
  await waitForChartSurface(chart);
  const [panelBox, chartBox] = [await page.getByTestId("grid-map-panel").boundingBox(), await chart.boundingBox()];
  expect(chartBox!.width).toBeGreaterThan(panelBox!.width * 0.9);
  const unscaled = await page.getByTestId("network-flow-overlay-roam").locator("path").evaluateAll(
    (nodes) => nodes.filter((node) => node.getAttribute("vector-effect") !== "non-scaling-stroke").length,
  );
  expect(unscaled).toBe(0);
});

test("network overlay tracks graph roam transforms", async ({ page }) => {
  await waitForDashboardReady(page);
  await openView(page, "送電網");

  const chart = page.getByTestId("network-flow-chart");
  const overlayRoam = page.getByTestId("network-flow-overlay-roam");

  await waitForChartSurface(chart);
  await expect(overlayRoam).toBeVisible();
  await page.waitForTimeout(1200);

  const beforePanTransform = await overlayRoam.getAttribute("transform");
  expect(beforePanTransform).toBeTruthy();

  await chart.evaluate((node) => {
    const chartNode = node as HTMLDivElement & {
      __occtoDispatchGraphRoam?: (payload: {
        dx?: number;
        dy?: number;
        zoom?: number;
        originX?: number;
        originY?: number;
      }) => void;
    };
    chartNode.__occtoDispatchGraphRoam?.({ dx: 96, dy: -42 });
  });

  await expect.poll(async () => await overlayRoam.getAttribute("transform")).not.toBe(beforePanTransform);
  const beforeZoomTransform = await overlayRoam.getAttribute("transform");

  await chart.evaluate((node) => {
    const chartNode = node as HTMLDivElement & {
      __occtoDispatchGraphRoam?: (payload: {
        dx?: number;
        dy?: number;
        zoom?: number;
        originX?: number;
        originY?: number;
      }) => void;
    };
    const rect = chartNode.getBoundingClientRect();
    chartNode.__occtoDispatchGraphRoam?.({
      zoom: 1.12,
      originX: rect.width / 2,
      originY: rect.height / 2,
    });
  });

  await expect.poll(async () => await overlayRoam.getAttribute("transform")).not.toBe(beforeZoomTransform);

  // 時刻を変えても、利用者が動かした位置と倍率を保つ
  await page.waitForTimeout(600);
  const roamed = await overlayRoam.getAttribute("transform");
  const slotLabel = await page.getByTestId("selected-slot").innerText();
  await page.getByRole("slider").press("ArrowLeft");
  await expect(page.getByTestId("selected-slot")).not.toHaveText(slotLabel);
  await page.waitForTimeout(800);
  expect(await overlayRoam.getAttribute("transform")).toBe(roamed);
});

test("grid map marks stay aligned with the coastline while playing and zooming", async ({ page }) => {
  await waitForDashboardReady(page);
  await openView(page, "送電網");
  const chart = page.getByTestId("network-flow-chart");
  await waitForChartSurface(chart);
  await chart.scrollIntoViewIfNeeded();
  const box = (await chart.boundingBox())!;
  await page.getByRole("button", { name: /再生/ }).first().click();
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.6);

  // 点（ECharts）と海岸線・潮流の線（SVG）の変換を、描画の途中も含めて比べる
  const maxGap = () => chart.evaluate((host) => {
    type Transform = { x: number; y: number; scaleX: number };
    type Series = { subType: string };
    type Chart = { getModel: () => { getSeries: () => Series[] }; getViewOfSeriesModel: (series: Series) => { _mainGroup: Transform } };
    type Fiber = { return: Fiber | null; stateNode: { echarts?: { getInstanceByDom: (node: Element) => Chart } } | null };
    const element = host.querySelector("[_echarts_instance_]")!;
    const key = Object.keys(element).find((name) => name.startsWith("__reactFiber"))!;
    let fiber: Fiber | null = (element as unknown as Record<string, Fiber>)[key];
    while (fiber && !fiber.stateNode?.echarts) fiber = fiber.return;
    const instance = fiber!.stateNode!.echarts!.getInstanceByDom(element);
    const graph = instance.getModel().getSeries().find((series) => series.subType === "graph")!;
    const group = instance.getViewOfSeriesModel(graph)._mainGroup;
    const matrix = (host.querySelector('[data-testid="network-flow-overlay-roam"]') as SVGGElement).getScreenCTM()!;
    const rect = host.getBoundingClientRect();
    return Math.hypot(
      group.x + group.scaleX * 300 - (matrix.a * 300 + matrix.e - rect.x),
      group.y + group.scaleX * 500 - (matrix.d * 500 + matrix.f - rect.y),
    );
  });
  for (let step = 0; step < 12; step += 1) {
    await page.mouse.wheel(0, -60);
    await page.waitForTimeout(120);
    expect(await maxGap()).toBeLessThan(1);
  }
});

test("hovering the grid map shows values for the selected time", async ({ page }) => {
  await waitForDashboardReady(page, "?view=grid&time=1200");
  const chart = page.getByTestId("network-flow-chart");
  const tooltip = page.getByTestId("grid-map-tooltip");
  await waitForChartSurface(chart);
  await chart.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1200);

  // 線の中点から少しずらした位置でも、値が出る
  const target = await chart.evaluate((host) => {
    const rect = host.getBoundingClientRect();
    const paths = Array.from(host.querySelectorAll<SVGPathElement>('[data-testid="network-flow-overlay-roam"] path[d*="Q"]'));
    const longest = paths.sort((a, b) => b.getTotalLength() - a.getTotalLength())[0];
    const middle = longest.getPointAtLength(longest.getTotalLength() / 2).matrixTransform(longest.getScreenCTM()!);
    return { x: middle.x, y: middle.y + 4, left: rect.left, bottom: rect.bottom };
  });
  await page.mouse.move(target.x, target.y);
  await expect(tooltip).toContainText("12:00–12:30");
  await expect(tooltip).toContainText("MW");

  // 指したまま時刻を変えると、その時刻の表示に変わる
  await page.getByRole("slider").press("ArrowRight");
  await expect(tooltip).toContainText("12:30–13:00");

  await page.mouse.move(target.left + 5, target.bottom - 5);
  await expect(tooltip).toHaveCount(0);
});

test("flow dashes keep the chart scale and the chart recovers from a stale size", async ({ page }) => {
  await waitForDashboardReady(page);
  await openView(page, "送電網");
  const chart = page.getByTestId("network-flow-chart");
  await waitForChartSurface(chart);

  // グラフの大きさが枠とずれた状態を作り、破線が伸縮しないことと、元の大きさに戻ることを確かめる
  const result = await chart.evaluate(async (host) => {
    type Chart = { getWidth: () => number; getHeight: () => number; resize: (size: { width: number; height: number }) => void };
    type Fiber = { return: Fiber | null; stateNode: { echarts?: { getInstanceByDom: (node: Element) => Chart } } | null };
    const element = host.querySelector("[_echarts_instance_]")!;
    const key = Object.keys(element).find((name) => name.startsWith("__reactFiber"))!;
    let fiber: Fiber | null = (element as unknown as Record<string, Fiber>)[key];
    while (fiber && !fiber.stateNode?.echarts) fiber = fiber.return;
    const instance = fiber!.stateNode!.echarts!.getInstanceByDom(element);
    instance.resize({ width: host.clientWidth + 19, height: host.clientHeight + 42 });

    const canvas = Array.from(host.querySelectorAll("canvas")).at(-1)!;
    let worst = 0;
    for (let frame = 0; frame < 40; frame += 1) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const rect = canvas.getBoundingClientRect();
      const ratio = window.devicePixelRatio;
      worst = Math.max(worst, Math.abs((rect.width * ratio) / canvas.width - 1), Math.abs((rect.height * ratio) / canvas.height - 1));
    }
    return { worst, widthGap: instance.getWidth() - host.clientWidth, heightGap: instance.getHeight() - host.clientHeight };
  });
  expect(result.worst).toBeLessThan(0.002);
  expect(result.widthGap).toBe(0);
  expect(result.heightGap).toBe(0);
});

test("chart panels keep visible signal", async ({ page }) => {
  await waitForDashboardReady(page);
  await expectLocatorToContainChartSignal(page.getByTestId("generation-trend-chart"), 0.1);
  await openView(page, "発電");
  await expectLocatorToContainChartSignal(page.getByTestId("source-mix-panel"), 0.035);
  await expectLocatorToContainChartSignal(page.getByTestId("area-generation-panel"), 0.035);
});

test("date selector reloads dashboard data for another day", async ({ page }) => {
  await page.route("**/data/normalized/dashboard-20260325.json", (route) => route.fulfill({
    contentType: "application/json; charset=utf-8",
    body: buildMockDashboardDatePayload("2026/03/25"),
  }));
  await waitForDashboardReady(page);
  const dateInput = page.getByLabel("対象日", { exact: true });
  await dateInput.fill("2026-03-25");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("2026/03/25");
  await expect(dateInput).toHaveValue("2026-03-25");
  await expect(page.getByText("読み込み中…")).toHaveCount(0);
  await expect(page.getByTestId("area-map")).toBeVisible();
});

test("an unavailable day keeps the shown date and says so", async ({ page }) => {
  await waitForDashboardReady(page, "?date=2029-12-31");
  await expect(page.getByText(/2029\/12\/31 のデータはありません。\d{4}\/\d{2}\/\d{2} を表示しています。/)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).not.toContainText("2029/12/31");
});

test("missing interties are not shown as zero flow", async ({ page }) => {
  await page.route("**/data/normalized/dashboard-20260325.json", (route) => route.fulfill({
    contentType: "application/json; charset=utf-8",
    body: buildMockDashboardDatePayload("2026/03/25", (fixture) => {
      (fixture.flows as { intertieSeries: unknown[] }).intertieSeries = [];
    }),
  }));
  await waitForDashboardReady(page, "?date=2026-03-25");
  await expect(page.getByText(/連系線データの一部を取得できていません/)).toBeVisible();
  await expect(page.getByTestId("area-table").getByRole("row", { name: /^九州/ })).toContainText("連系線データ欠測");
});

test("interties without published values are listed separately", async ({ page }) => {
  await page.route("**/data/normalized/dashboard-20260325.json", (route) => route.fulfill({
    contentType: "application/json; charset=utf-8",
    body: buildMockDashboardDatePayload("2026/03/25", (fixture) => {
      const { intertieSeries } = fixture.flows as { intertieSeries: Array<{ intertieName: string; values: number[]; peakAbsMw: number; avgMw: number }> };
      const line = intertieSeries.find((item) => item.intertieName.includes("越前嶺南"));
      if (!line) throw new Error("fixture has no 越前嶺南線");
      Object.assign(line, { values: line.values.map(() => 0), peakAbsMw: 0, avgMw: 0 });
    }),
  }));
  await waitForDashboardReady(page, "?date=2026-03-25&view=intertie");
  const panel = page.getByTestId("intertie-panel");
  await expect(panel.getByText(/公表値がない線/)).toBeVisible();
  await expect(panel.getByRole("heading", { level: 3, name: "越前嶺南線" })).toHaveCount(0);
});

test("old data is labelled as not current", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2030-01-01T00:00:00Z"));
  await page.goto("./");
  await expect(page.getByText(/現在の需給状況ではありません/)).toBeVisible();
});
