// @ts-check
import { test, expect } from "@playwright/test";
import { setupApiMocks } from "../../helpers/mock-api.js";
import { generateExposureTimeAccountingMock } from "../../helpers/mock-generators.js";
import { downloadCsv } from "../../helpers/download-helpers.js";
import { TIME_ACCOUNTING_URL } from "../../helpers/constants.js";
import { tooltipForTrigger } from "../../helpers/digest-helpers.js";
import {
  exposureTimeAccountingCard,
  openExposureTimeAccountingInfo,
  waitForTimeAccountingLoad,
} from "../../helpers/time-accounting-helpers.js";

// On-sky time-accounting data so the applet has enough to render a real chart.
//
// The Exposure applet now derives its "Exposures" percentage from the
// twilight-clipped sum of the exposure rows (calculateSumExpTimeBetweenTwilights)
// rather than the backend total_on_sky_exposure_time. These rows all start
// within the almanac fixture's 01:00–09:00 UTC twilight window on 2026-01-01
// and sum to 14400 s (4 h) against the 8 h of elapsed twilight, yielding
// 50 % / 50 % for Exposures vs Not-exposures.
const ON_SKY_EXPOSURES = Array.from({ length: 16 }, (_, i) => ({
  day_obs: "20251231",
  can_see_sky: true,
  exp_time: 900,
  obs_start: new Date(Date.UTC(2026, 0, 1, 2, 0, i)).toISOString(),
}));

const TIME_ACCOUNTING_EXPOSURES = (overrides = {}) =>
  generateExposureTimeAccountingMock({
    exposures: ON_SKY_EXPOSURES,
    nightOnSkyAccounting: {
      sum_visit_gap_without_filter_change: 0.5,
      sum_overhead_without_filter_change: 0.5,
      sum_visit_gap_with_filter_change: 0.25,
      sum_overhead_with_filter_change: 0.25,
    },
    dayObsOpenDomeHours: {
      20260101: { night_hours: 8, open_hours: 6, closed_hours: 2 },
    },
    ...overrides,
  });

// The gap bar has a positive value in this fixture.
const expectChartRendered = async (page) => {
  await expect(
    exposureTimeAccountingCard(page).getByTestId(
      "exposure-accounting-bar-Gaps",
    ),
  ).toBeVisible({ timeout: 15000 });
};

test.describe("Exposure Time Accounting — populated data", () => {
  test.beforeEach(async ({ page }) => {
    await setupApiMocks(page, { exposures: TIME_ACCOUNTING_EXPOSURES() });
    await page.goto(TIME_ACCOUNTING_URL);
    await waitForTimeAccountingLoad(page);
  });

  test("renders the exposure percentage split and the bar chart", async ({
    page,
  }) => {
    const card = exposureTimeAccountingCard(page);
    await expectChartRendered(page);

    await expect(card.getByText("Exposures", { exact: true })).toBeVisible();
    await expect(card.getByText("Not exposures")).toBeVisible();
    // 4 h exposing out of 8 h observable time -> 50 % / 50 %.
    await expect(card.getByText("50 %")).toHaveCount(2);
    await expect(card.getByText("Observable time")).toBeVisible();
    await expect(card.getByText("Time not exposing")).toBeVisible();
  });

  test("bar tooltips show the calculated hours rather than just chart presence", async ({
    page,
  }) => {
    const card = exposureTimeAccountingCard(page);
    for (const [name, label, hours] of [
      ["Gaps", "Inter-exposure time (same filter)", "0.50"],
      [
        "Overhead (Filter)",
        "Calculated overhead (slew, settle and filter change time)",
        "0.25",
      ],
      ["Fault (calculated)", "Calculated fault time", "2.75"],
      ["Closed Dome", "Closed dome so far during the night", "2.00"],
    ]) {
      const bar = card.getByTestId(`exposure-accounting-bar-${name}`);
      await expect(bar).toBeVisible();
      await bar.hover();
      await expect(card.getByText(label, { exact: true })).toBeVisible();
      await expect(
        card.getByText(`Hours: ${hours}`, { exact: true }),
      ).toBeVisible();
    }
  });

  test("hides and shows the graph with the toggle", async ({ page }) => {
    const card = exposureTimeAccountingCard(page);
    await expectChartRendered(page);

    await card.getByRole("button", { name: "Hide Graph" }).click();
    await expect(card.getByTestId(/^exposure-accounting-bar-/)).toHaveCount(0);

    await card.getByRole("button", { name: "Show Graph" }).click();
    await expect(
      card.getByTestId("exposure-accounting-bar-Gaps"),
    ).toBeVisible();
  });

  test("opens the info popover explaining the breakdown", async ({ page }) => {
    await expectChartRendered(page);

    await openExposureTimeAccountingInfo(page);
    await expect(
      page.getByText(
        "Breakdown of observable time during selected dayobs range.",
      ),
    ).toBeVisible();
    await expect(page.getByText("Calculated Fault:").first()).toBeVisible();
  });
});

test.describe("Exposure Time Accounting — download", () => {
  const downloadButton = (page) =>
    exposureTimeAccountingCard(page).getByRole("button", {
      name: "Download CSV",
    });

  // Turns the downloaded rows into a { Type: Duration } lookup.
  const durationsByType = (rows) =>
    Object.fromEntries(rows.map((row) => [row.Type, row["Duration (hours)"]]));

  test("downloads each bar's duration and the time spent exposing", async ({
    page,
  }) => {
    await setupApiMocks(page, { exposures: TIME_ACCOUNTING_EXPOSURES() });
    await page.goto(TIME_ACCOUNTING_URL);
    await expectChartRendered(page);

    const { filename, headers, rows } = await downloadCsv(
      page,
      downloadButton(page),
    );

    expect(filename).toBe(
      "nightlydigest_exposure-time-accounting_Simonyi_20260101-20260101.csv",
    );
    expect(headers).toEqual(["Type", "Duration (hours)"]);
    expect(rows.map((row) => row.Type)).toEqual([
      "Gaps",
      "Overhead",
      "Gaps (Filter)",
      "Overhead (Filter)",
      "Fault (calculated)",
      "Closed Dome",
      "Exposing",
    ]);

    const durations = durationsByType(rows);
    expect(durations).toMatchObject({
      Gaps: "0.50",
      Overhead: "0.50",
      "Gaps (Filter)": "0.25",
      "Overhead (Filter)": "0.25",
      "Closed Dome": "2.00",
      Exposing: "4.00",
    });
    expect(durations["Fault (calculated)"]).toMatch(/^\d+\.\d{2}$/);
  });

  test("leaves unavailable durations blank instead of 0", async ({ page }) => {
    await setupApiMocks(page, {
      exposures: TIME_ACCOUNTING_EXPOSURES({ openDomeError: "dome boom" }),
    });
    await page.goto(TIME_ACCOUNTING_URL);
    await expectChartRendered(page);

    const { rows } = await downloadCsv(page, downloadButton(page));

    expect(durationsByType(rows)["Closed Dome"]).toBe("");
  });

  test("leaves accounting durations blank when the calculation fails", async ({
    page,
  }) => {
    await setupApiMocks(page, {
      exposures: TIME_ACCOUNTING_EXPOSURES({
        nightOnSkyAccounting: null,
        timeAccountingError: "accounting boom",
      }),
    });
    await page.goto(TIME_ACCOUNTING_URL);

    const { rows } = await downloadCsv(page, downloadButton(page));

    expect(durationsByType(rows)).toMatchObject({
      Gaps: "",
      Overhead: "",
      "Gaps (Filter)": "",
      "Overhead (Filter)": "",
      "Fault (calculated)": "",
      "Closed Dome": "2.00",
      Exposing: "4.00",
    });
  });

  test("is disabled while the data is loading", async ({ page }) => {
    await setupApiMocks(page);
    await page.route("**/nightlydigest/api/exposures*", () => {});
    await page.goto(TIME_ACCOUNTING_URL);

    await expect(downloadButton(page)).toBeDisabled();
  });
});

test.describe("Exposure Time Accounting — availability warnings", () => {
  test("warns when observatory status is only partially available", async ({
    page,
  }) => {
    await setupApiMocks(page, {
      exposures: TIME_ACCOUNTING_EXPOSURES(),
      "obs-status": {
        entries: [],
        intervals: [
          {
            start_time_ms: 1767232800000,
            end_time_ms: 1767243600000,
            start_state: 2,
            end_state: 2,
            start_note: null,
            end_note: null,
            start_labels: "OPERATIONAL",
            end_labels: "OPERATIONAL",
          },
        ],
        metrics: { weather: 0.5 },
        availability: { status: "partial", available_from: "20260102" },
        totals: {},
      },
    });
    await page.goto(TIME_ACCOUNTING_URL);

    const card = exposureTimeAccountingCard(page);
    const warning = card.getByRole("button", {
      name: "Exposure Time Accounting data availability warning",
    });
    await expect(warning).toBeVisible({ timeout: 15000 });
    await warning.hover();
    await expect(await tooltipForTrigger(page, warning)).toContainText(
      "Observatory Status data is only available from 2026-01-02.",
    );
  });
});

test.describe("Exposure Time Accounting — fetch failure", () => {
  test("shows a fetch-error message instead of the chart", async ({ page }) => {
    await setupApiMocks(page);
    // Registered after setupApiMocks so this failed route takes precedence.
    await page.route("**/nightlydigest/api/exposures*", (route) =>
      route.abort(),
    );
    await page.goto(TIME_ACCOUNTING_URL);
    await waitForTimeAccountingLoad(page);

    const card = exposureTimeAccountingCard(page);
    await expect(
      card.getByText("Exposure data could not be fetched."),
    ).toBeVisible({ timeout: 15000 });
    await expect(
      card.getByRole("button", { name: "Download CSV" }),
    ).toBeDisabled();
    await expect(card.getByTestId(/^exposure-accounting-bar-/)).toHaveCount(0);
  });
});
