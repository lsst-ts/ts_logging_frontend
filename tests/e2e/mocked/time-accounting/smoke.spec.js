// @ts-check
import { test, expect } from "@playwright/test";
import { setupApiMocks } from "../../helpers/mock-api.js";
import { TIME_ACCOUNTING_URL } from "../../helpers/constants.js";
import { dragOn, getTimeParams } from "../../helpers/plots-helpers.js";
import { waitForTimeAccountingLoad } from "../../helpers/time-accounting-helpers.js";
import { downloadCsv } from "../../helpers/download-helpers.js";

test.describe("Time Accounting — loading state", () => {
  test.beforeEach(async ({ page }) => {
    await setupApiMocks(page);
    // Keep obs-status pending so the page stays in its loading state.
    await page.route("**/nightlydigest/api/obs-status*", () => {});
    await page.goto(TIME_ACCOUNTING_URL);
  });

  test("shows a skeleton while the observatory status data is loading", async ({
    page,
  }) => {
    // The timeline applet header is always rendered, so check its card title,
    // and confirm the chart itself is absent (still loading).
    await expect(
      page.getByText("Timeline of Observatory State Changes"),
    ).toBeVisible();
    await expect(page.locator('[data-slot="skeleton"]').first()).toBeVisible();
    await expect(page.locator('[data-slot="obs-status-timeline"]')).toHaveCount(
      0,
    );
  });
});

test.describe("Time Accounting — full availability", () => {
  test.beforeEach(async ({ page }) => {
    await setupApiMocks(page);
    await page.goto(TIME_ACCOUNTING_URL);
    await waitForTimeAccountingLoad(page);
  });

  test("renders the observatory status timeline applet", async ({ page }) => {
    await expect(
      page.getByText("Timeline of Observatory State Changes"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Hide Timeline" }),
    ).toBeVisible();
  });

  test("hides and restores the observatory timeline independently", async ({
    page,
  }) => {
    const card = page
      .getByTestId("applet-card")
      .filter({ hasText: "Timeline of Observatory State Changes" });
    const timeline = card.locator('[data-slot="obs-status-timeline"]');
    await expect(timeline).toBeVisible();
    await card
      .getByRole("button", { name: "Hide Timeline", exact: true })
      .click();
    await expect(timeline).toHaveCount(0);
    await expect(page.getByTestId("obs-status-cumulative-plot")).toHaveCount(2);
    await card
      .getByRole("button", { name: "Show Timeline", exact: true })
      .click();
    await expect(timeline).toBeVisible();
  });

  test("renders both observatory status cumulative plot applets", async ({
    page,
  }) => {
    await expect(
      page.getByText("Observatory Status - Single Night Accumulations"),
    ).toBeVisible();
    await expect(
      page.getByText("Observatory Status - Multi Night Accumulations"),
    ).toBeVisible();
    // Each applet shows a Hide Graph toggle.
    await expect(
      page.getByRole("button", { name: "Hide Graph" }).first(),
    ).toBeVisible();
  });

  // The cumulative applet reads the dayobs range and telescope from whichever
  // route it's on; a missing param would show up here as "undefined".
  for (const title of [
    "Observatory Status - Single Night Accumulations",
    "Observatory Status - Multi Night Accumulations",
  ]) {
    test(`"${title}" downloads the raw intervals as CSV`, async ({ page }) => {
      const button = page
        .locator("[data-slot='card']")
        .filter({ hasText: title })
        .getByRole("button", { name: "Download CSV" });

      const { filename, rows } = await downloadCsv(page, button);

      expect(filename).toBe(
        "nightlydigest_observatory-status-intervals_Simonyi_20260101-20260101.csv",
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].start_labels).toBe("OPERATIONAL");
    });
  }

  test("downloads the breakdown's state combinations as CSV", async ({
    page,
  }) => {
    const button = page
      .locator("[data-slot='card']")
      .filter({ hasText: "Detailed Breakdown of Observatory States" })
      .getByRole("button", { name: "Download CSV" });

    const { filename, headers, rows } = await downloadCsv(page, button);

    expect(filename).toBe(
      "nightlydigest_observatory-status-breakdown_Simonyi_20260101-20260101.csv",
    );
    // The almanac's dayobs 20260101 names the morning after the night.
    expect(headers).toEqual(["State", "Total", "20251231"]);

    const states = rows.map((row) => row.State);
    // Each combination once, then Unknown; no summary rows.
    expect(new Set(states).size).toBe(states.length);
    expect(states).not.toContain("Night Hours");
    expect(states).not.toContain("Dome Open");
    expect(states.at(-1)).toBe("Unknown");

    // The fixture's one interval is 02:00-05:00 UTC, Operational. Hours are
    // formatted as the table shows them.
    const operational = rows.find((row) => row.State === "Operational");
    expect(operational.Total).toBe("3.00");
    expect(operational["20251231"]).toBe("3.00");
  });

  test("renders the observatory status breakdown table", async ({ page }) => {
    const table = page.locator("#obs-status-breakdown-table");
    await expect(table).toBeVisible();
    // Summary rows are the first rows of the breakdown table.
    await expect(table).toContainText("Night Hours");
    await expect(table).toContainText("Dome Open");
  });

  test("breakdown defaults to active states only, all expanded", async ({
    page,
  }) => {
    const table = page.locator("#obs-status-breakdown-table");
    await expect(table).toBeVisible();
    // Show-only-active is on by default (button prompts to show all states).
    await expect(
      table.getByRole("button", { name: "Show All States" }),
    ).toBeVisible();
    // All rows are expanded by default.
    await expect(
      table.getByRole("button", { name: "Collapse All States" }),
    ).toBeVisible();
    // The active Operational state is present...
    await expect(
      table.getByText("Operational", { exact: true }).first(),
    ).toBeVisible();
    // ...while inactive states (e.g. Fault) are hidden.
    await expect(table.getByText("Fault", { exact: true })).toHaveCount(0);
  });

  test("breakdown toggle shows all states", async ({ page }) => {
    const table = page.locator("#obs-status-breakdown-table");
    await expect(table).toBeVisible();

    await table.getByRole("button", { name: "Show All States" }).click();
    await expect(
      table.getByRole("button", { name: "Show Only Active States" }),
    ).toBeVisible();
    // Inactive states now appear.
    await expect(
      table.getByText("Fault", { exact: true }).first(),
    ).toBeVisible();

    // Toggle back to active-only and confirm inactive states are hidden.
    await table
      .getByRole("button", { name: "Show Only Active States" })
      .click();
    await expect(
      table.getByRole("button", { name: "Show All States" }),
    ).toBeVisible();
    await expect(table.getByText("Fault", { exact: true })).toHaveCount(0);
  });

  test("dragging a breakdown column resize handle widens that column", async ({
    page,
  }) => {
    const table = page.locator("#obs-status-breakdown-table");
    await expect(table).toBeVisible();

    const totalHeader = table.locator("th", { hasText: "Total" });
    await expect(totalHeader).toBeVisible();
    await totalHeader.scrollIntoViewIfNeeded();
    const handle = totalHeader.locator(".cursor-col-resize");
    const before = (await totalHeader.boundingBox()).width;

    const hb = await handle.boundingBox();
    const x = hb.x + hb.width / 2;
    const y = hb.y + hb.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 80, y);
    await page.mouse.up();

    const after = (await totalHeader.boundingBox()).width;
    expect(after).toBeGreaterThan(before);
  });

  test("selecting on the timeline adds integer startTime and endTime to the URL", async ({
    page,
  }) => {
    const timeline = page.locator('[data-slot="obs-status-timeline"]').first();
    await expect(timeline).toBeVisible();

    await dragOn(page, timeline, {
      fromX: 0.25,
      toX: 0.75,
      fromY: 0.5,
      toY: 0.5,
    });

    await expect(page).toHaveURL(/startTime=/);
    const { startTime, endTime } = getTimeParams(page);
    expect(startTime).not.toBeNull();
    expect(endTime).not.toBeNull();
    expect(Number.isInteger(startTime)).toBe(true);
    expect(Number.isInteger(endTime)).toBe(true);
  });

  test("hides and shows each cumulative observatory status plot", async ({
    page,
  }) => {
    for (const mode of ["Single", "Multi"]) {
      const card = page.getByTestId("applet-card").filter({
        hasText: `Observatory Status - ${mode} Night Accumulations`,
      });
      const plot = card.getByTestId("obs-status-cumulative-plot");
      await expect(plot).toBeVisible();
      await card
        .getByRole("button", { name: "Hide Plot", exact: true })
        .click();
      await expect(plot).toHaveCount(0);
      await card
        .getByRole("button", { name: "Show Plot", exact: true })
        .click();
      await expect(plot).toBeVisible();
    }
  });

  test("shows and hides the timeline tips", async ({ page }) => {
    await page.getByRole("button", { name: "Show Tips" }).click();
    await expect(page.getByText("Timeline Tips")).toBeVisible();
    await expect(page.getByText(/blue lines are 12° twilights/)).toBeVisible();

    await page.getByRole("button", { name: "Hide Tips" }).click();
    await expect(page.getByText("Timeline Tips")).toHaveCount(0);
  });
});

test.describe("Time Accounting — fetch errors", () => {
  test("shows an error banner when the exposures request fails", async ({
    page,
  }) => {
    await setupApiMocks(page);
    // Registered after setupApiMocks so this failed route takes precedence.
    await page.route("**/nightlydigest/api/exposures*", (route) =>
      route.abort(),
    );
    await page.goto(TIME_ACCOUNTING_URL);
    await waitForTimeAccountingLoad(page);

    await expect(
      page.getByText("One or more data sources are unavailable."),
    ).toBeVisible({ timeout: 15000 });
    await expect(
      page.getByText(/Exposure data could not be fetched/),
    ).toBeVisible();
  });

  test("disables the breakdown download when observatory status fails", async ({
    page,
  }) => {
    await setupApiMocks(page);
    await page.route("**/nightlydigest/api/obs-status*", (route) =>
      route.abort(),
    );
    await page.goto(TIME_ACCOUNTING_URL);

    const card = page
      .getByTestId("applet-card")
      .filter({ hasText: "Detailed Breakdown of Observatory States" });
    await expect(
      card.getByText("Observatory Status data could not be fetched."),
    ).toBeVisible({ timeout: 15000 });
    await expect(
      card.getByRole("button", { name: "Download CSV" }),
    ).toBeDisabled();
  });
});

test.describe("Time Accounting — no availability", () => {
  test.beforeEach(async ({ page }) => {
    await setupApiMocks(page, {
      "obs-status": {
        entries: [],
        intervals: [],
        metrics: {},
        availability: { status: "none", available_from: null },
        totals: {},
      },
    });
    await page.goto(TIME_ACCOUNTING_URL);
    await expect(
      page
        .getByText(
          "Observatory Status data is only available from the supported dayobs range.",
        )
        .first(),
    ).toBeVisible({ timeout: 15000 });
  });

  test("renders compact no-data state for the full-width cumulative applets", async ({
    page,
  }) => {
    const singleNightCard = page
      .getByTestId("applet-card")
      .filter({ hasText: "Observatory Status - Single Night Accumulations" });
    await expect(singleNightCard).toBeVisible();

    // The full-width Time Accounting applets use a compact no-data state that
    // is much shorter than the data-populated 320px content (unlike the
    // Digest cards, which keep their full height so the grid stays even).
    const box = await singleNightCard.boundingBox();
    expect(box.height).toBeLessThan(250);

    // And it shows the availability warning rather than a plot.
    await expect(
      singleNightCard.getByText(
        "Observatory Status data is only available from the supported dayobs range.",
      ),
    ).toBeVisible();
    await expect(
      singleNightCard.getByTestId("obs-status-cumulative-plot"),
    ).toHaveCount(0);
  });
});
