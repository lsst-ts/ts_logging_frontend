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

    // Locate the link or button that points to the data-log page
    const datalogLink = page.locator("a[href*='data-log']").first();

    // Verify the link is visible and points to the expected path/parameters
    await expect(datalogLink).toBeVisible();

    // Optional: Click the link and verify navigation succeeds
    await datalogLink.click();
    await expect(page).toHaveURL(/data-log/);
  });
});
