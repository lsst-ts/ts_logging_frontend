// @ts-check
import { test, expect } from "@playwright/test";
import { setupApiMocks } from "../../helpers/mock-api.js";
import { waitForContextFeedLoad } from "../../helpers/contextfeed-helpers.js";
import { CONTEXTFEED_URL } from "../../helpers/constants.js";

test.describe("Context Feed — Datalog Navigation Links", () => {
  test("clicking the datalog link navigates to the correct datalog view", async ({
    page,
  }) => {
    await setupApiMocks(page);
    await page.goto(CONTEXTFEED_URL);
    await waitForContextFeedLoad(page);

    // Target an exposure link inside the table
    const datalogLink = page
      .locator("table a[href*='selectedExposureId=']")
      .first();

    // Verify the link is visible and points to the expected path/parameters
    await expect(datalogLink).toBeVisible();

    // Inspect href before clicking so we test the generated URL/query params
    // before navigation or route handlers alter the browser URL
    const href = await datalogLink.getAttribute("href");
    expect(href).toBeTruthy();

    const url = new URL(href, page.url());
    expect(url.pathname).toContain("/data-log");

    // Confirm getDataLogUrl populates the expected query parameters
    expect(url.searchParams.get("selectedExposureId")).toBeTruthy();
    expect(url.searchParams.get("startDayobs")).toMatch(/^\d{8}$/);
    expect(url.searchParams.get("endDayobs")).toBe(
      url.searchParams.get("startDayobs"),
    );
    expect(url.searchParams.get("telescope")).toBeTruthy();
    expect(Number(url.searchParams.get("startTime"))).not.toBeNaN();
    expect(Number(url.searchParams.get("endTime"))).not.toBeNaN();

    // Click the link and verify navigation succeeds
    await datalogLink.click();
    await expect(page).toHaveURL(/data-log/);
  });
});
