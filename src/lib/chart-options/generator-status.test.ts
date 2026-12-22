import { describe, expect, test } from "vitest";
import { buildUnitOption } from "./generator-status";
import { formatMw } from "./shared";

describe("unit output chart", () => {
  test("converts 30-minute kWh to average MW and leaves unpublished slots empty", () => {
    const option = buildUnitOption([500_000, 250_000, 0], 2, 0, false);
    expect(option.series[0].data).toEqual([1000, 500, null]);
  });

  test("shows a dash, not zero, for missing values", () => {
    expect(formatMw(null)).toBe("—");
    expect(formatMw(0)).toBe("0 MW");
    expect(formatMw(-0.2)).toBe("0 MW");
  });
});
