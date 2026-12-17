import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, expect } from "@playwright/test";
import { setupApiMocks } from "../../helpers/mock-api.js";

// Load test exposure records and the baseline exposures payload template from shared fixtures.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturesDir = path.resolve(__dirname, "../../mocks/fixtures");

const exposures = JSON.parse(
  fs.readFileSync(
    path.join(fixturesDir, "observing-conditions-exposures.json"),
    "utf8",
  ),
);
const defaultExposuresPayload = JSON.parse(
  fs.readFileSync(path.join(fixturesDir, "exposures.json"), "utf8"),
);

test.describe("Observing Conditions — Context Feed Right-Click Navigation", () => {
  test("right-clicking a point opens context feed centered with a 10-minute window", async ({
    page,
  }) => {
    // Mock backend routes so unmocked endpoints do not fall back to HTML, and
    // merge the test exposure records into the expected exposures response shape.
    await setupApiMocks(page, {
      exposures: {
        ...defaultExposuresPayload,
        exposures,
        exposures_count: exposures.length,
        on_sky_exposures_count: exposures.length,
      },
    });

    await page.goto(
      "/?startDayobs=20260101&endDayobs=20260101&telescope=Simonyi",
    );

    // Wait for Observing Conditions to render and locate the main chart container.
    const title = page
      .getByText("Observing Conditions", { exact: true })
      .first();
    await expect(title).toBeVisible();

    const wrappers = page.locator(".recharts-wrapper");
    await expect(wrappers.first()).toBeVisible({ timeout: 10_000 });

    const count = await wrappers.count();
    let chartWrapper = null;

    for (let i = 0; i < count; i++) {
      const candidate = wrappers.nth(i);
      const box = await candidate.boundingBox();
      if (box && box.width > 200 && box.height > 100) {
        chartWrapper = candidate;
        break;
      }
    }

    expect(
      chartWrapper,
      "Expected to find the Observing Conditions chart wrapper",
    ).not.toBeNull();

    await chartWrapper.scrollIntoViewIfNeeded();

    // Hover non-empty rendered chart marks until CustomTooltip becomes visible.
    const tooltipLocator = page.getByText(/Obs Start:/i).first();
    const contextFeedOption = page
      .getByRole("menuitem", { name: /view context feed/i })
      .first();

    const marks = chartWrapper.locator(
      ".recharts-layer circle, .recharts-layer path",
    );
    const markCount = await marks.count();
    let activeMark = null;

    for (let i = 0; i < markCount; i++) {
      const candidate = marks.nth(i);
      const box = await candidate.boundingBox();
      if (!box || box.width === 0 || box.height === 0) continue;

      await candidate.hover();
      if (await tooltipLocator.isVisible().catch(() => false)) {
        activeMark = candidate;
        break;
      }
    }

    expect(
      activeMark,
      "Expected hovering a rendered plot mark to display CustomTooltip",
    ).not.toBeNull();

    // Right-click the hovered mark, choose View Context Feed, and wait for navigation.
    await activeMark.click({ button: "right" });
    await expect(contextFeedOption).toBeVisible();

    await Promise.all([
      page.waitForURL(/\/context-feed/),
      contextFeedOption.click(),
    ]);

    // Verify query parameters, a 10-minute (600,000 ms) window, and
    // selectedTime centered at the midpoint in microseconds.
    const url = new URL(page.url());
    expect(url.pathname).toContain("/context-feed");
    expect(url.searchParams.get("startDayobs")).toBe("20260101");
    expect(url.searchParams.get("endDayobs")).toBe("20260101");
    expect(url.searchParams.get("telescope")).toBe("Simonyi");

    const selectedTime = Number(url.searchParams.get("selectedTime"));
    const startTime = Number(url.searchParams.get("startTime"));
    const endTime = Number(url.searchParams.get("endTime"));

    expect(Number.isFinite(selectedTime)).toBe(true);
    expect(Number.isFinite(startTime)).toBe(true);
    expect(Number.isFinite(endTime)).toBe(true);
    expect(endTime - startTime).toBe(600_000);
    expect(selectedTime).toBe(((startTime + endTime) / 2) * 1000);
  });
});
