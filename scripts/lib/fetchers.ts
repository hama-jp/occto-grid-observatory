/**
 * Data fetchers — download CSV/JSON files from OCCTO and related sources.
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Download, type Page } from "playwright";
import {
  HKS_BASE,
  OCCTO_LOGIN_URL,
  FLOW_AREAS,
  NoDataAvailableError,
  sanitizeFilePart,
  sleep,
  type DownloadResult,
} from "./constants";

export async function downloadCsvFiles(targetDate: string, rawDir: string): Promise<DownloadResult> {
  const generationCsv = await downloadGenerationCsv(targetDate, rawDir);
  const flowCsvByArea = await downloadFlowCsvByArea(targetDate, rawDir);
  const intertieCsvByLine = await downloadIntertieCsvByLine(targetDate, rawDir);
  const reserveJson = await downloadReserveJson(targetDate, rawDir);
  return { generationCsv, flowCsvByArea, intertieCsvByLine, reserveJson };
}

async function downloadGenerationCsv(targetDate: string, rawDir: string): Promise<string> {
  return retryOperation(`generation ${targetDate}`, async () => {
    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();

    try {
      await page.goto(`${HKS_BASE}/disclaimer-agree`, { waitUntil: "domcontentloaded" });

      const agreedCheckbox = page.locator("#agreed");
      if (await agreedCheckbox.isVisible()) {
        await agreedCheckbox.check();
        await Promise.all([
          page.waitForURL("**/info/home", { timeout: 60_000 }),
          page.locator("#next").click(),
        ]);
      }

      await page.goto(`${HKS_BASE}/info/hks`, { waitUntil: "domcontentloaded" });
      await page.fill('input[name="tgtDateDateFrom"]', targetDate);
      await page.fill('input[name="tgtDateDateTo"]', targetDate);

      await page.locator("#search_btn").click();
      await waitForGenerationCsvAvailability(page, targetDate);

      const download = await captureDownload(page, async () => {
        await page.locator("#csv_btn").click();
      });

      const outputPath = path.join(rawDir, `generation-${targetDate.replaceAll("/", "")}.csv`);
      await download.saveAs(outputPath);
      return outputPath;
    } finally {
      await context.close();
      await browser.close();
    }
  });
}

async function downloadFlowCsvByArea(targetDate: string, rawDir: string): Promise<string[]> {
  const outputFiles: string[] = [];
  for (const area of FLOW_AREAS) {
    const outputPath = await retryOperation(`flow ${targetDate} ${area.name}`, async () =>
      downloadFlowCsvForSingleArea(targetDate, rawDir, area.code, area.name),
    );
    outputFiles.push(outputPath);
    console.log(`[ingest] downloaded flow csv for ${area.name}`);
  }
  return outputFiles;
}

async function downloadFlowCsvForSingleArea(
  targetDate: string,
  rawDir: string,
  areaCode: string,
  areaName: string,
): Promise<string> {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();

  try {
    await page.goto(OCCTO_LOGIN_URL, { waitUntil: "domcontentloaded" });
    await page.locator("#menu1-2").click();

    const popupPromise = context.waitForEvent("page");
    await page.locator("#menu1-2-2-1").click();
    const flowPage = await popupPromise;
    await flowPage.waitForLoadState("domcontentloaded");

    await flowPage.fill("#tgtNngp", targetDate);
    await flowPage.selectOption("#areaCdAreaSumNon", areaCode);
    await flowPage.locator("#searchBtn").click();
    await flowPage.waitForSelector("#csvBtn:not([disabled])", { timeout: 120_000 });

    const download = await captureDownload(flowPage, async () => {
      await flowPage.locator("#csvBtn").click();
      await flowPage.getByRole("button", { name: "OK" }).click();
    });

    const outputPath = path.join(
      rawDir,
      `flow-${targetDate.replaceAll("/", "")}-${areaCode}-${areaName}.csv`,
    );
    await download.saveAs(outputPath);
    return outputPath;
  } finally {
    await context.close();
    await browser.close();
  }
}

type IntertieOption = { value: string; label: string; index: number };

const INTERTIE_MAX_ROUNDS = 3;

async function openIntertiePage(browser: Browser): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ acceptDownloads: true });
  try {
    const page = await context.newPage();
    await page.goto(OCCTO_LOGIN_URL, { waitUntil: "domcontentloaded" });
    await page.locator("#menu1-1").click();

    const popupPromise = context.waitForEvent("page");
    await page.locator("#menu1-1-3-1").click();
    const intertiePage = await popupPromise;
    await intertiePage.waitForLoadState("domcontentloaded");
    await intertiePage.waitForSelector("#tgtRkl", { timeout: 60_000 });
    return { context, page: intertiePage };
  } catch (error: unknown) {
    await context.close();
    throw error;
  }
}

export async function downloadIntertieCsvByLine(targetDate: string, rawDir: string): Promise<string[]> {
  return retryOperation(`intertie ${targetDate}`, async () => {
    const browser = await chromium.launch({ headless: true });
    const outputFiles = new Map<number, string>();

    try {
      let session = await openIntertiePage(browser);
      const options: IntertieOption[] = await session.page.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLSelectElement>("#tgtRkl option"))
          .map((option) => ({
            value: option.value.trim(),
            label: option.textContent?.trim() ?? "",
          }))
          .filter((option) => option.value.length > 0)
          .map((option, index) => ({ ...option, index })),
      );

      let pending = options;
      for (let round = 1; round <= INTERTIE_MAX_ROUNDS && pending.length > 0; round += 1) {
        if (round > 1) {
          console.warn(
            `[ingest] retry ${round}/${INTERTIE_MAX_ROUNDS}: intertie ${targetDate} (${pending.map((option) => option.label).join(", ")})`,
          );
        }
        const unresolved: IntertieOption[] = [];

        for (const option of pending) {
          try {
            const outputPath = await downloadIntertieCsvForLine(session.page, targetDate, rawDir, option);
            if (outputPath) {
              outputFiles.set(option.index, outputPath);
              console.log(`[ingest] downloaded intertie csv for ${option.label}`);
            } else {
              console.log(`[ingest] intertie csv not available: ${option.label}`);
              unresolved.push(option);
            }
            await session.page.waitForTimeout(800);
          } catch (error: unknown) {
            const detail = error instanceof Error ? error.message : String(error);
            console.warn(`[ingest] intertie csv failed for ${option.label}: ${detail}`);
            unresolved.push(option);
            // 失敗後は確認ダイアログが残って以降の操作を塞ぐため、画面を開き直す。
            await session.context.close();
            session = await openIntertiePage(browser);
          }
        }

        pending = unresolved;
        // 2回続けて1区分も取れなければ未公表とみなし、それ以上は再試行しない。
        if (outputFiles.size === 0 && round > 1) {
          break;
        }
      }

      if (pending.length > 0) {
        console.warn(
          `[ingest] intertie incomplete for ${targetDate}: ${outputFiles.size}/${options.length} (missing: ${pending.map((option) => option.label).join(", ")})`,
        );
      }

      return Array.from(outputFiles.entries())
        .sort(([left], [right]) => left - right)
        .map(([, outputPath]) => outputPath);
    } finally {
      await browser.close();
    }
  });
}

/** 1区分のCSVを保存する。CSVボタンが有効にならない（データなし）場合は null。 */
async function downloadIntertieCsvForLine(
  page: Page,
  targetDate: string,
  rawDir: string,
  option: IntertieOption,
): Promise<string | null> {
  await page.fill("#spcDay", targetDate);
  await page.selectOption("#tgtRkl", option.value);
  await page.locator("#searchBtn").click();
  await page.waitForLoadState("networkidle").catch(() => {});

  const csvButton = page.locator("#csvBtn");
  await page.waitForTimeout(700);
  if (!(await csvButton.isEnabled())) {
    return null;
  }

  const download = await captureDownload(
    page,
    async () => {
      await csvButton.click();
      const okButton = page.locator('.ui-dialog-buttonset button:has-text("OK")').first();
      await okButton.click({ timeout: 10_000 }).catch(() => {});
      await page.locator(".ui-widget-overlay").first().waitFor({ state: "hidden" }).catch(() => {});
    },
    30_000,
  );

  const outputPath = path.join(
    rawDir,
    `intertie-${targetDate.replaceAll("/", "")}-${String(option.index + 1).padStart(2, "0")}-${sanitizeFilePart(option.label)}.csv`,
  );
  await download.saveAs(outputPath);
  return outputPath;
}

async function downloadReserveJson(targetDate: string, rawDir: string): Promise<string> {
  return retryOperation(`reserve ${targetDate}`, async () => {
    const encodedDate = encodeURIComponent(targetDate);
    const response = await fetch(`https://web-kohyo.occto.or.jp/kks-web-public/home/dailyData?inputDate=${encodedDate}`, {
      headers: {
        accept: "application/json, text/plain, */*",
      },
    });
    if (!response.ok) {
      throw new Error(`reserve endpoint returned ${response.status}`);
    }

    const text = await response.text();
    const outputPath = path.join(rawDir, `reserve-${targetDate.replaceAll("/", "")}.json`);
    await fs.writeFile(outputPath, text, "utf-8");
    return outputPath;
  });
}

async function captureDownload(
  page: Page,
  trigger: () => Promise<void>,
  timeoutMs = 120_000,
): Promise<Download> {
  const downloadPromise = page.waitForEvent("download", { timeout: timeoutMs });
  // Prevent unhandled rejection if trigger() throws before downloadPromise settles.
  downloadPromise.catch(() => {});
  await trigger();
  return downloadPromise;
}

async function waitForGenerationCsvAvailability(page: Page, targetDate: string): Promise<void> {
  const stateHandle = await page.waitForFunction(() => {
    const csvButton = document.querySelector("#csv_btn");
    const bodyText = document.body.innerText;
    const isCsvReady =
      csvButton instanceof HTMLButtonElement
        ? !csvButton.disabled
        : !!csvButton && !csvButton.hasAttribute("disabled");

    if (isCsvReady) {
      return { status: "ready" as const };
    }
    if (/対象データがありません。?/.test(bodyText)) {
      return { status: "no-data" as const };
    }
    return false;
  }, { timeout: 120_000 });

  const state = (await stateHandle.jsonValue()) as { status: "ready" | "no-data" };
  if (state.status === "no-data") {
    throw new NoDataAvailableError("generation", targetDate, `generation data is not published yet for ${targetDate}`);
  }
}

async function retryOperation<T>(label: string, action: () => Promise<T>, attempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      if (attempt > 1) {
        console.warn(`[ingest] retry ${attempt}/${attempts}: ${label}`);
      }
      return await action();
    } catch (error: unknown) {
      lastError = error;
      if (error instanceof NoDataAvailableError) {
        throw error;
      }
      if (attempt === attempts) {
        throw error;
      }
      await sleep(5000 * attempt);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`failed: ${label}`);
}
