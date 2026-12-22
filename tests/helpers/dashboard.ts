import { expect, type Locator, type Page } from "@playwright/test";
import { PNG } from "pngjs";
import { readFileSync } from "node:fs";
import path from "node:path";
import { AREA_DISPLAY_ORDER } from "../../src/lib/constants";

export const AREA_ORDER = AREA_DISPLAY_ORDER;

const FIXTURE_FILE = path.join(process.cwd(), "data", "normalized", "dashboard-latest.json");

type DashboardFixture = {
  meta: {
    targetDate: string;
    fetchedAt: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
};

export async function getSelectOptions(locator: Locator): Promise<string[]> {
  return locator.locator("option").evaluateAll((options) =>
    options.map((option) => (option.textContent ?? "").trim()).filter(Boolean),
  );
}

export async function waitForChartSurface(locator: Locator): Promise<void> {
  const surface = locator.locator("canvas, svg").first();
  await expect(surface).toBeVisible();
}

export type ViewName = "概要" | "需給" | "発電" | "連系線" | "送電網" | "データ";

export async function waitForDashboardReady(page: Page, search = ""): Promise<void> {
  await page.goto(`./${search}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "表示切替" })).toBeVisible();
  if (!search.includes("view=")) {
    await waitForChartSurface(page.getByTestId("generation-trend-chart"));
  }
}

export async function openView(page: Page, name: ViewName): Promise<void> {
  const button = page.getByRole("navigation", { name: "表示切替" }).getByRole("button", { name, exact: true });
  await button.click();
  await expect(button).toHaveAttribute("aria-current", "page");
}

export async function expectLocatorToContainChartSignal(locator: Locator, minimumSignalRatio: number): Promise<void> {
  const image = PNG.sync.read(await locator.screenshot({ animations: "disabled" }));
  const totalPixels = image.width * image.height;
  let signalPixels = 0;

  for (let offset = 0; offset < image.data.length; offset += 4) {
    const red = image.data[offset];
    const green = image.data[offset + 1];
    const blue = image.data[offset + 2];
    const alpha = image.data[offset + 3];
    const brightest = Math.max(red, green, blue);
    const darkest = Math.min(red, green, blue);
    const hasColorContrast = brightest - darkest > 20;
    const isNotNearWhite = brightest < 242;

    if (alpha > 0 && (hasColorContrast || isNotNearWhite)) {
      signalPixels += 1;
    }
  }

  expect(signalPixels / totalPixels).toBeGreaterThan(minimumSignalRatio);
}

function changedPixelRatio(first: PNG, second: PNG): number {
  expect(first.width).toBe(second.width);
  expect(first.height).toBe(second.height);

  let changed = 0;
  for (let offset = 0; offset < first.data.length; offset += 4) {
    const colorDiff =
      Math.abs(first.data[offset] - second.data[offset]) +
      Math.abs(first.data[offset + 1] - second.data[offset + 1]) +
      Math.abs(first.data[offset + 2] - second.data[offset + 2]);
    if (Math.max(first.data[offset + 3], second.data[offset + 3]) > 0 && colorDiff > 42) {
      changed += 1;
    }
  }
  return changed / (first.width * first.height);
}

/**
 * 破線は一定周期で同じ見た目に戻る。撮影間隔が周期と重なると差が出ないため、
 * 間隔を変えた複数のフレームを最初のフレームと比べ、最も大きい差で判定する。
 */
export async function expectLocatorToContainMotion(locator: Locator, minimumMotionRatio: number): Promise<void> {
  const page = locator.page();
  const capture = async () => PNG.sync.read(await locator.screenshot({ animations: "allow" }));

  await page.waitForTimeout(1600);
  const firstFrame = await capture();
  let largestRatio = 0;
  for (const delayMs of [100, 350, 200, 500, 300]) {
    await page.waitForTimeout(delayMs);
    largestRatio = Math.max(largestRatio, changedPixelRatio(firstFrame, await capture()));
    if (largestRatio > minimumMotionRatio) break;
  }

  expect(largestRatio).toBeGreaterThan(minimumMotionRatio);
}

export function buildMockDashboardDatePayload(
  targetDate: string,
  mutate: (fixture: DashboardFixture) => void = () => undefined,
): string {
  const fixture = JSON.parse(readFileSync(FIXTURE_FILE, "utf-8")) as DashboardFixture;
  const dateStamp = targetDate.replaceAll("/", "-");
  fixture.meta = {
    ...fixture.meta,
    targetDate,
    fetchedAt: `${dateStamp}T12:00:00+09:00`,
  };
  mutate(fixture);
  return JSON.stringify(fixture);
}
