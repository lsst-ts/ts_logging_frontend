// @ts-check
import { readFileSync } from "fs";
import { resolve } from "path";

const FIXTURES_DIR = resolve(import.meta.dirname, "../mocks/fixtures");

function loadFixture(name) {
  return JSON.parse(
    readFileSync(resolve(FIXTURES_DIR, `${name}.json`), "utf-8"),
  );
}

// Every endpoint the app calls needs a default here. An unmocked request falls
// through to the Vite dev server, which answers with index.html and a 200, so
// the page fails parsing it as JSON rather than with a clear network error.
const DEFAULT_MOCKS = {
  "data-log": loadFixture("data-log"),
  "context-feed": loadFixture("context-feed"),
  almanac: loadFixture("almanac"),
  exposures: loadFixture("exposures"),
  "expected-exposures": loadFixture("expected-exposures"),
  "narrative-log": loadFixture("narrative-log"),
  "obs-status": loadFixture("obs-status"),
  "night-reports": loadFixture("night-reports"),
  "exposure-flags": loadFixture("exposure-flags"),
  "jira-tickets": loadFixture("jira-tickets"),
  "static-visit-map": loadFixture("static-visit-map"),
  // Interactive visit maps: null so the Visit Maps page renders its
  // "no data" placeholder instead of a multi-megabyte Bokeh document
  "multi-night-visit-maps": { interactive: null },
  version: { version: "test" },
  // Exposure log: empty by default so no flags/comments but no error toast
  "exposure-entries": { exposure_entries: [] },
  // Block details: empty lookup so science_program renders as plain text
  "block-details": { data: {}, errors: null },
};

/**
 * Sets up Playwright route mocks for all backend API endpoints used.
 * Call this in beforeEach before navigating.
 *
 * Each key in the mocks object is matched against `** / api / <key>**`, so the
 * same mocks serve /nightlydigest/api (internal build) and /api (Scientific
 * Nightly Digest, served from the domain root).
 * Values may be a plain object (used directly as the JSON response) or a string
 * (name of a fixture file in tests/e2e/mocks/fixtures/, without .json extension).
 *
 * Any key not present in overrides falls back to the default. Keys present only
 * in overrides are also mocked.
 *
 * To make an endpoint fail, call page.route() for it after this function, e.g.
 * with route.fulfill({ status: 500 }). Playwright tries the most recently
 * registered route first, so the later route takes precedence over the mock.
 *
 * @param {import('@playwright/test').Page} page
 * @param {Record < string, object | string >} [overrides]
 * @param {Object} [options]
 * @param {Record<string, Record<string, string>>} [options.headers] - Extra
 *   response headers per endpoint key, e.g. a `Last-Modified` time.
 *
 * @example
 * // Default fixtures
 * await setupApiMocks(page);
 *
 * @example
 * // Empty data-log for the "no data" toast test
 * await setupApiMocks(page, {"data-log": {data_log: [] } });
 *
 * @example
 * // Load a named fixture file
 * await setupApiMocks(page, {"data-log": "datalog-null-airmass" });
 *
 * @example
 * // Mock an additional endpoint variant
 * await setupApiMocks(page, {"data-log?telescope=AUXTEL": {data_log: [] } });
 *
 * @example
 * // Serve the almanac as if its file was generated at a given time
 * await setupApiMocks(page, {}, {
 *   headers: { almanac: { "Last-Modified": "Thu, 01 Jan 2026 14:19:39 GMT" } },
 * });
 */
export async function setupApiMocks(
  page,
  overrides = {},
  { headers = {} } = {},
) {
  const mocks = { ...DEFAULT_MOCKS, ...overrides };

  for (const [key, value] of Object.entries(mocks)) {
    const data = typeof value === "string" ? loadFixture(value) : value;
    await page.route(`**/api/${key}**`, (route) =>
      route.fulfill({ json: data, headers: headers[key] }),
    );
  }
}

/**
 * Records requests to one API endpoint without changing how it responds.
 *
 * Routes registered later match first, so calling this after setupApiMocks
 * observes the request and then hands it back to the mock via fallback().
 * Use it to assert that a build variant does, or does not, hit an endpoint.
 *
 * @param {import('@playwright/test').Page} page
 * @param {string} endpoint - Endpoint name, e.g. "night-reports".
 * @returns {Promise<string[]>} Array that fills with matching request URLs.
 *
 * @example
 * const requests = await recordRequests(page, "jira-tickets");
 * await page.goto(DIGEST_URL);
 * expect(requests).toEqual([]);
 */
export async function recordRequests(page, endpoint) {
  const urls = [];
  await page.route(`**/api/${endpoint}*`, (route) => {
    urls.push(route.request().url());
    return route.fallback();
  });
  return urls;
}
