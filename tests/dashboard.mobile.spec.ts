import { expect, test } from "@playwright/test";
import { openView, waitForChartSurface, waitForDashboardReady, type ViewName } from "./helpers/dashboard";

const VIEWS: ViewName[] = ["概要", "需給", "発電", "連系線", "送電網", "データ"];

test("mobile layout keeps controls and charts usable @mobile", async ({ page }) => {
  await waitForDashboardReady(page);

  await expect(page.getByLabel("対象日", { exact: true })).toBeVisible();
  await expect(page.getByLabel("エリア", { exact: true })).toBeVisible();
  await expect(page.getByLabel("表示時刻", { exact: true })).toBeVisible();
  await expect(page.getByTestId("area-map")).toBeVisible();
  await waitForChartSurface(page.getByTestId("generation-trend-chart"));
});

test("mobile views do not overflow horizontally @mobile", async ({ page }) => {
  await waitForDashboardReady(page);
  for (const view of VIEWS) {
    await openView(page, view);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, view).toBeLessThanOrEqual(8);
  }
});
