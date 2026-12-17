// @ts-check
import { test, expect } from "../helpers/snd-test.js";
import { setupApiMocks } from "../helpers/mock-api.js";
import { DIGEST_URL, DATALOG_URL } from "../helpers/constants.js";

// The SND serves pre-generated static files; their `Last-Modified` header says
// when each was last generated. The sidebar shows the newest one among the
// data requests of the current page, in the viewer's local time.

const lastModified = (time) => ({ "Last-Modified": time });

// America/Santiago is UTC-3 in January.
const SANTIAGO = "America/Santiago";

test.describe("Scientific Nightly Digest — last update", () => {
  test.use({ timezoneId: SANTIAGO });

  const lastUpdate = (page) => page.getByText(/^Last data update:/);

  test("shows a dash while no response carries Last-Modified", async ({
    page,
  }) => {
    await setupApiMocks(page);
    await page.goto(DIGEST_URL);

    await expect(page.locator("[data-slot='navigation-menu']")).toBeVisible();
    await expect(lastUpdate(page)).toHaveText("Last data update: —");
  });

  test("shows the newest Last-Modified of the page's data, in local time", async ({
    page,
  }) => {
    await setupApiMocks(
      page,
      {},
      {
        headers: {
          exposures: lastModified("Thu, 01 Jan 2026 13:05:00 GMT"),
          almanac: lastModified("Thu, 01 Jan 2026 14:19:39 GMT"),
          "obs-status": lastModified("Thu, 01 Jan 2026 12:00:00 GMT"),
        },
      },
    );
    await page.goto(DIGEST_URL);

    // 14:19 UTC is 11:19 in Santiago.
    await expect(lastUpdate(page)).toHaveText(
      "Last data update: 2026-01-01 11:19",
    );
  });

  test("ignores the backend version response", async ({ page }) => {
    await setupApiMocks(
      page,
      {},
      {
        headers: {
          almanac: lastModified("Thu, 01 Jan 2026 14:19:39 GMT"),
          version: lastModified("Fri, 02 Jan 2026 11:00:00 GMT"),
        },
      },
    );
    await page.goto(DIGEST_URL);

    await expect(lastUpdate(page)).toHaveText(
      "Last data update: 2026-01-01 11:19",
    );
  });

  test("starts over when moving to another page", async ({ page }) => {
    // exposures is requested by the Digest but not by the Data Log, so the
    // Digest's newest time must not carry over.
    await setupApiMocks(
      page,
      {},
      {
        headers: {
          exposures: lastModified("Thu, 01 Jan 2026 14:19:39 GMT"),
          almanac: lastModified("Thu, 01 Jan 2026 11:00:00 GMT"),
          "data-log": lastModified("Thu, 01 Jan 2026 12:05:00 GMT"),
        },
      },
    );
    await page.goto(DIGEST_URL);
    await expect(lastUpdate(page)).toHaveText(
      "Last data update: 2026-01-01 11:19",
    );

    await page
      .locator("[data-slot='navigation-menu']")
      .getByRole("link", { name: "Data Log" })
      .click();

    await expect(page).toHaveURL(/data-log/);
    await expect(lastUpdate(page)).toHaveText(
      "Last data update: 2026-01-01 09:05",
    );
  });

  test("explains the hourly refresh on hover", async ({ page }) => {
    await setupApiMocks(page);
    await page.goto(DATALOG_URL);

    const tooltip = page.locator("[data-slot='tooltip-content']");
    await expect(tooltip).toHaveCount(0);

    await page.getByRole("button", { name: "About data updates" }).hover();

    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText(
      "Data for date ranges that include the current night is refreshed approximately every hour.",
    );
    await expect(tooltip).toContainText("shown in your local time");
  });
});

test.describe("Scientific Nightly Digest — last update across time zones", () => {
  // Auckland is UTC+13 in January: 14:19 UTC on 1 January is already the 2nd.
  test.use({ timezoneId: "Pacific/Auckland" });

  test("rolls the date over with the local time zone", async ({ page }) => {
    await setupApiMocks(
      page,
      {},
      {
        headers: {
          almanac: lastModified("Thu, 01 Jan 2026 14:19:39 GMT"),
        },
      },
    );
    await page.goto(DIGEST_URL);

    await expect(page.getByText(/^Last data update:/)).toHaveText(
      "Last data update: 2026-01-02 03:19",
    );
  });
});
