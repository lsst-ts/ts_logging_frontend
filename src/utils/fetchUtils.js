import { SOURCE } from "@/constants/DATA_SOURCES";
import { isScientificNightlyDigest } from "./appConfig";
import {
  getLastModifiedGeneration,
  recordLastModified,
} from "@/stores/lastModifiedStore";

const httpProtocol = window.location.protocol;
const host = window.location.host;

/**
 * Builds the full backend URL for a given endpoint and optional query parameters.
 * If `isScientificNightlyDigest` is true, the URL will point to a static JSON file location.
 * Otherwise, it constructs a standard backend API URL with query parameters.
 * For Scientific Nightly Digest mode only start dayobs, end dayobs and instrument are relevant.
 * @param {string} endpoint - The backend API endpoint.
 * @param {string} start - The start dayobs in `YYYYMMDD` format.
 * @param {string} end - The end dayobs in `YYYYMMDD` format.
 * @param {string} instrument - The instrument name.
 * @param {Object|URLSearchParams} extraParams - Additional query parameters for the backend API.
 * @returns {string} The constructed backend URL.
 */
function buildBackendURL(endpoint, start, end, instrument, extraParams) {
  if (isScientificNightlyDigest) {
    const urlParts = [backendLocation, endpoint];
    if (instrument) {
      urlParts.push(instrument);
    }
    if (start && end) {
      urlParts.push(`${start}_${end}`);
    }
    return urlParts.join("/") + ".json";
  }
  const url = new URL(`${backendLocation}/${endpoint}`);
  if (instrument) {
    url.searchParams.set("instrument", instrument);
  }
  if (start) {
    url.searchParams.set("dayObsStart", start);
  }
  if (end) {
    url.searchParams.set("dayObsEnd", end);
  }
  if (extraParams) {
    const extraSearchParams = new URLSearchParams(extraParams);
    extraSearchParams.forEach((value, key) => {
      url.searchParams.append(key, value);
    });
  }
  return url.toString();
}

/**
 * The base URL for the backend API endpoints.
 *
 * Uses `VITE_BACKEND_URL` if it was set at build time, otherwise combines the
 * HTTP protocol, host and base path of the page to form the full API root path.
 * Example: "https://example.com/nightlydigest/api"
 *
 * @type {string}
 */
const backendLocation =
  import.meta.env.VITE_BACKEND_URL ||
  `${httpProtocol}//${host}${import.meta.env.BASE_URL}api`;

/**
 * Fetches JSON data from the specified URL using a GET request.
 * If `isScientificNightlyDigest` is true, the URL will be rewritten to point to the corresponding static file location.
 *
 * @async
 * @function fetchData
 * @param {string} url - The endpoint URL to fetch data from.
 * @param {AbortController} abortController - The AbortController used to signal cancellation of the fetch.
 * @param {Object} [options] - Optional parameters.
 * @param {boolean} [options.trackLastModified=true] - Whether the response's `Last-Modified`
 * header counts towards the "Last data update" time shown in the sidebar (Scientific
 * Nightly Digest only). Disable it for requests that are not page data.
 * @returns {Promise<any>} Resolves with the parsed JSON response data if successful.
 * @throws {Error} Throws if the response is not OK. If aborted, an `AbortError` is thrown
 * and should be handled by the caller.
 */
const fetchData = async (
  url,
  abortController,
  { trackLastModified = true } = {},
) => {
  const generation = getLastModifiedGeneration();
  const res = await fetch(url, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
    signal: abortController.signal,
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const message = errBody.detail || `HTTP error ${res.status ?? "unknown"}`;
    const error = new Error(message);
    error.response = res;
    throw error;
  }
  const data = await res.json();
  // Only the SND serves static files, whose Last-Modified header is when the
  // data was generated.
  if (isScientificNightlyDigest && trackLastModified) {
    recordLastModified(res.headers.get("Last-Modified"), generation);
  }
  return data;
};

/**
 * Fetch exposure data and derived night-summary metrics.
 *
 * @async
 * @function fetchExposures
 * @param {string} start - Inclusive start dayobs in `YYYYMMDD` format.
 * @param {string} end - Exclusive end dayobs in `YYYYMMDD` format.
 * @param {string} instrument - Instrument name for the backend query.
 * @param {AbortController} abortController - AbortController used to cancel the request.
 * @returns {Promise<{
 *   exposures: Object[],
 *   exposures_count: number,
 *   sum_exposure_time: number,
 *   on_sky_exposures_count: number,
 *   total_on_sky_exposure_time: number,
 *   open_dome_times: (Object[]|null),
 *   day_obs_open_dome_hours: (Object<string, Object>|null),
 *   open_dome_error: (string|null),
 *   night_on_sky_time_accounting: (Object<string, number>|null),
 *   time_accounting_error: (string|null)
 * }>} Promise resolving to the parsed exposure API response without transformation.
 * @throws {Error} Throws if the request fails and was not aborted.
 */
const fetchExposures = async (start, end, instrument, abortController) => {
  try {
    const url = buildBackendURL(SOURCE.EXPOSURES, start, end, instrument);
    const data = await fetchData(url, abortController);
    return data;
  } catch (err) {
    if (err.name !== "AbortError") {
      console.error("Error fetching exposures:", err);
    }
    throw err;
  }
};

/**
 * Fetches expected exposure data for Simonyi for a given date range.
 *
 * @async
 * @function fetchExpectedExposures
 * @param {string} start - The start date for the observation range (format: YYYY-MM-DD).
 * @param {string} end - The end date for the observation range (format: YYYY-MM-DD).
 * @param {AbortController} abortController - The AbortController used to cancel the request if needed.
 * @returns {Promise<number>} A promise that resolves to the number of expected exposures over the full range.
 * @throws {error} Will throw an error if the fetch operation fails (for reasons other than an abort)
 * or returns invalid data.
 */
const fetchExpectedExposures = async (start, end, abortController) => {
  try {
    const url = buildBackendURL(SOURCE.EXPECTED_EXPOSURES, start, end);
    const data = await fetchData(url, abortController);
    return data.sum_exposures;
  } catch (err) {
    if (err.name !== "AbortError") {
      console.error("Error fetching expected exposures:", err);
    }
    throw err;
  }
};

/**
 * Fetch almanac records for a dayobs range.
 *
 * @async
 * @function fetchAlmanac
 * @param {string} start - Inclusive start dayobs in `YYYYMMDD` format.
 * @param {string} end - Exclusive end dayobs in `YYYYMMDD` format.
 * @param {AbortController} abortController - AbortController used to cancel the request if needed.
 * @returns {Promise<Object[]>} Resolves with the `almanac_info` array from the API response.
 * @throws {Error} Throws an error if the fetch fails or the response is invalid.
 */
const fetchAlmanac = async (start, end, abortController) => {
  const url = buildBackendURL(SOURCE.ALMANAC, start, end);
  try {
    const data = await fetchData(url, abortController);
    return data.almanac_info;
  } catch (err) {
    if (err.name !== "AbortError") {
      console.error("Error fetching Almanac:", err);
    }
    throw err;
  }
};

/**
 * Fetches the narrative log data for a specified date range and instrument.
 *
 * @async
 * @function fetchNarrativeLog
 * @param {string} start - The start date for the observation range (format: YYYY-MM-DD).
 * @param {string} end - The end date for the observation range (format: YYYY-MM-DD).
 * @param {string} instrument - The instrument identifier to filter the narrative log.
 * @param {AbortController} abortController - The AbortController used to cancel the request if needed.
 * @returns {Promise<[number, number, any]>} A promise that resolves to an array:
 *   [0]: time_lost_to_weather (number),
 *   [1]: time_lost_to_faults (number),
 *   [2]: narrative_log (any).
 * @throws {Error} Throws an error if the narrative log cannot be fetched and the request was not aborted.
 */
const fetchNarrativeLog = async (start, end, instrument, abortController) => {
  const url = buildBackendURL(SOURCE.NARRATIVE_LOG, start, end, instrument);
  try {
    const data = await fetchData(url, abortController);
    return data;
  } catch (err) {
    if (err.name !== "AbortError") {
      console.error("Error fetching Narrative Log:", err);
    }
    throw err;
  }
};

/**
 * Fetches Observatory Status data for a specified date range.
 *
 * @async
 * @function fetchObsStatusFromRubinNights
 *
 * @param {Object} options - Fetch configuration options.
 * @param {string} options.start - Start date of the observation range (format: YYYYMMDD).
 * @param {string} options.end - End date of the observation range (format: YYYYMMDD).
 * @param {boolean} [options.includeEntries=true] - Whether to include raw Observatory Status event records.
 * @param {boolean} [options.includeIntervals=false] - Whether to include computed Observatory Status intervals.
 * @param {boolean} [options.nightOnlyMetrics=true] - Whether to include daytime data in metrics.
 * @param {string[]} [options.metrics] - List of metrics to request. If omitted, the API returns no metrics.
 * @param {AbortController} options.abortController - AbortController used to cancel the request.
 *
 * @returns {Promise<Object>} A promise resolving to an object containing:
 * @returns {Object[]} [returns.entries] Raw Observatory Status event records.
 * @returns {Object[]} [returns.intervals] Computed Observatory Status intervals and related metadata.
 * @returns {Object.<string, number>} [returns.totals] Computed metric totals in hours.
 * @returns {Object.<string, Any>} [returns.availability] Data availability for observation range.
 *
 * @throws {Error} Throws if the request fails and was not aborted.
 */
const fetchObsStatusFromRubinNights = async ({
  start,
  end,
  includeEntries = true,
  includeIntervals = false,
  nightOnlyMetrics = true,
  metrics,
  abortController,
}) => {
  // Construct API url containing multiple (unique) requested metrics.
  const params = new URLSearchParams({
    includeEntries: includeEntries,
    includeIntervals: includeIntervals,
    nightOnlyMetrics: nightOnlyMetrics,
  });

  // If any metrics have been requested, add to query.
  if (metrics?.length) {
    const uniqueMetrics = [...new Set(metrics)];
    uniqueMetrics.forEach((metric) => params.append("metric", metric));
  }
  const url = buildBackendURL(SOURCE.OBS_STATUS, start, end, null, params);

  try {
    const data = await fetchData(url, abortController);
    return data;
  } catch (err) {
    if (err.name !== "AbortError") {
      console.error(
        "Error fetching Observatory Status API from Rubin Nights:",
        err,
      );
    }
    throw err;
  }
};

/**
 * Fetches the nightreport data for a specified date range.
 *
 * @async
 * @function fetchNightreport
 * @param {string} start - The start date for the observation range (format: YYYYMMDD).
 * @param {string} end - The end date for the observation range (format: YYYYMMDD).
 * @param {AbortController} abortController - The AbortController used to cancel the request if needed.
 * @returns {Promise<Object[]>} A promise that resolves to an array of objects with:
 *   - id (string): The report ID.
 *   - site_id (string): The site identifier.
 *   - day_obs (number): The observation date in YYYYMMDD format.
 *   - summary (string): The summary of the night report.
 *   - weather (string): The weather conditions during the night.
 *   - maintel_summary (string): The Simonyi telescope summary.
 *   - auxtel_summary (string): The Auxiliary telescope summary.
 *   - confluence_url (string): The URL to the Confluence page with the plan of the night.
 *   - user_id (string): The user ID of the person who created the report.
 *   - user_agent (string): The user agent of the person who created the report.
 *   - date_added (string): The date when the report was started.
 *   - date_sent (string): The date when the report was sent.
 *   - is_valid (boolean): Indicates if the report is valid.
 *   - parent_id (string): The ID of the parent report, if any.
 *   - observers_crew (string[]): The list of observers usernames.
 * @throws {Error} Throws an error if the night reports cannot be fetched and the request was not aborted.
 */
const fetchNightreport = async (start, end, abortController) => {
  const url = buildBackendURL(SOURCE.NIGHT_REPORTS, start, end);
  try {
    const data = await fetchData(url, abortController);
    return [data.reports];
  } catch (err) {
    if (err.name !== "AbortError") {
      console.error("Error fetching Nightreport API:", err);
    }
    throw err;
  }
};

/**
 * Fetches exposure flags from the backend for a specified date range and instrument.
 *
 * @async
 * @function fetchExposureFlags
 * @param {string} start - The start date of the observation range (format: YYYY-MM-DD).
 * @param {string} end - The end date of the observation range (format: YYYY-MM-DD).
 * @param {string} instrument - The instrument to filter the exposure flags.
 * @param {AbortController} abortController - The AbortController used to cancel the request if needed.
 * @returns {Promise<Object[]>} A promise that resolves to an array of objects with:
 *   - obs_id (string): The observation ID.
 *   - exposure_flag (string): The flag associated with the observation.
 *   Returns an empty array if fetching fails.
 * @throws {Error} Throws an error if fetching fails and the request was not aborted.
 */
const fetchExposureFlags = async (start, end, instrument, abortController) => {
  const url = buildBackendURL(SOURCE.EXPOSURE_FLAGS, start, end, instrument);
  try {
    const data = await fetchData(url, abortController);
    if (!data) {
      throw new Error("No data returned for exposure flags");
    }
    return data.exposure_flags;
  } catch (err) {
    if (err.name !== "AbortError") {
      console.error("Error fetching exposure flags:", err);
    }
    throw err;
  }
};

/**
 * Fetches Jira tickets from the backend API for a specified date range and instrument.
 *
 * @async
 * @function fetchJiraTickets
 * @param {string} start - The start date for the observation range (format: YYYY-MM-DD).
 * @param {string} end - The end date for the observation range (format: YYYY-MM-DD).
 * @param {string} instrument - The instrument name to filter Jira tickets.
 * @param {AbortController} abortController - The AbortController used to cancel the request if needed.
 * @returns {Promise<Array>} A promise that resolves to an array of Jira ticket issues.
 * @throws {Error} Throws an error if fetching Jira tickets fails for reasons other than an abort.
 */
const fetchJiraTickets = async (start, end, instrument, abortController) => {
  const url = buildBackendURL(SOURCE.JIRA_TICKETS, start, end, instrument);
  try {
    const data = await fetchData(url, abortController);
    return data.issues;
  } catch (err) {
    if (err.name !== "AbortError") {
      console.error("Error fetching Jira tickets", err);
    }
    throw err;
  }
};

/**
 * Fetches data log (exposures and related data) for a given date range and instrument.
 *
 * @async
 * @function fetchDataLog
 * @param {string} start - The start date for the observation range (format: YYYY-MM-DD).
 * @param {string} end - The end date for the observation range (format: YYYY-MM-DD).
 * @param {string} instrument - The name of the instrument to filter exposures.
 * @param {AbortController} abortController - The AbortController used to cancel the request if needed.
 * @returns {Promise<Object[]>} A promise that resolves to an array containing data log records.
 * @throws {Error} Throws an error if the fetch fails or the response is invalid.
 */
const fetchDataLogEntriesFromConsDB = async (
  start,
  end,
  instrument,
  abortController,
) => {
  const url = buildBackendURL(SOURCE.DATA_LOG, start, end, instrument);
  try {
    const data = await fetchData(url, abortController);
    if (!data) {
      throw new Error("Error fetching Data Log");
    }
    return data;
  } catch (err) {
    if (err.name !== "AbortError") {
      console.error("Error fetching Data Log", err);
    }
    throw err;
  }
};

/**
 * Fetches data log entries from the exposure log for a given date range and instrument.
 *
 * @async
 * @function fetchDataLogEntriesFromExposureLog
 * @param {string} start - The start date of the observation range (format: YYYY-MM-DD).
 * @param {string} end - The end date of the observation range (format: YYYY-MM-DD).
 * @param {string} instrument - The instrument to filter exposure entries.
 * @param {AbortController} abortController - The AbortController used to cancel the request if needed.
 * @returns {Promise<Object[]>} A promise that resolves to an array of exposure entry records.
 * @throws {Error} Throws an error if the fetch fails or returns invalid data and the request was not aborted.
 */
const fetchDataLogEntriesFromExposureLog = async (
  start,
  end,
  instrument,
  abortController,
) => {
  const url = buildBackendURL(SOURCE.EXPOSURE_ENTRIES, start, end, instrument);
  try {
    const data = await fetchData(url, abortController);
    if (!data) {
      throw new Error("No data returned for exposure entries");
    }
    return data.exposure_entries;
  } catch (err) {
    if (err.name !== "AbortError") {
      console.error("Error fetching exposure entries:", err);
    }
    throw err;
  }
};

/**
 * Fetches the context feed data for a specified date range.
 *
 * @async
 * @function fetchContextFeedFromRubinNights
 * @param {string} start - The start date for the observation range (format: YYYYMMDD).
 * @param {string} end - The end date for the observation range (format: YYYYMMDD).
 * @param {AbortController} abortController - The AbortController used to cancel the request if needed.
 * @returns {Promise<Object[]>} A promise that resolves to an array of objects with:
 *   - efd_and_messages (Pandas dataframe):  A Dataframe of relevant logging and EFD messages.
 *   - cols (string[]): The short-list of columns for display in the table.
 * @throws {Error} Throws an error if the context feed data cannot be fetched and the request was not aborted.
 */
const fetchContextFeedFromRubinNights = async (start, end, abortController) => {
  const url = buildBackendURL(SOURCE.CONTEXT_FEED, start, end);
  try {
    const data = await fetchData(url, abortController);
    return [data.data, data.cols];
  } catch (err) {
    if (err.name !== "AbortError") {
      console.error("Error fetching ContextFeed API from Rubin Nights:", err);
    }
    throw err;
  }
};

/**
 * Fetches the backend package version.
 *
 * @async
 * @function fetchBackendVersion
 * @param {AbortController} abortController - The AbortController used to cancel the request if needed.
 * @returns {Promise<Object[]>} A promise that resolves to an object with:
 *   - version (string):  The deployed backend (ts_logging_and_reporting) package version.
 * @throws {Error} Throws an error if the package version cannot be fetched and the request was not aborted.
 */
const fetchBackendVersion = async (abortController) => {
  const url = buildBackendURL(SOURCE.BACKEND_VERSION);
  try {
    const data = await fetchData(url, abortController, {
      trackLastModified: false,
    });
    return data.version;
  } catch (err) {
    if (err.name !== "AbortError") {
      console.error("Error fetching the backend package version:", err);
    }
    throw err;
  }
};

/**
 * Fetches interactive visit maps generated from schedview for a given date range and instrument.
 *
 * @async
 * @function fetchVisitMaps
 * @param {string} start - The start date of the observation range (format: YYYY-MM-DD).
 * @param {string} end - The end date of the observation range (format: YYYY-MM-DD).
 * @param {string} instrument - The instrument to filter exposure entries.
 * @param {AbortController} abortController - The AbortController used to cancel the request if needed.
 * @returns {Promise<Object>} A promise that resolves to interactive visit map data.
 * @throws {Error} Throws an error if the fetch fails or returns invalid data and the request was not aborted.
 * @param {Object} options - Optional parameters.
 * @param {boolean} options.appletMode - If true, fetches data formatted for applet mode. Default is false.
 */
const fetchVisitMaps = async (
  start,
  end,
  instrument,
  abortController,
  { appletMode = false } = {},
) => {
  const params = new URLSearchParams({
    appletMode: appletMode,
  });
  const url = buildBackendURL(
    SOURCE.MULTI_NIGHT_VISIT_MAPS,
    start,
    end,
    instrument,
    params,
  );
  try {
    const data = await fetchData(url, abortController);
    if (!data) {
      throw new Error("No data returned for interactive visit maps");
    }
    return data.interactive;
  } catch (err) {
    if (err.name !== "AbortError") {
      console.error("Error fetching visit maps:", err);
    }
    throw err;
  }
};

/**
 * Fetches the details of BLOCKs from the backend API for a specified set of keys.
 *
 * @async
 * @function fetchBlockDetails
 * @param {Array} keys - The keys for the BLOCKs.
 * @param {AbortController} abortController - The AbortController used to cancel the request if needed.
 * @returns {Promise<Object>} A promise that resolves to an object mapping BLOCK keys to their details.
 * @throws {Error} Throws an error if fetching BLOCK details fails for reasons other than an abort.
 */
const fetchBlockDetails = async (keys, abortController) => {
  // Construct API url containing multiple (unique) keys
  const params = new URLSearchParams();
  const uniqueKeys = [...new Set(keys)];
  uniqueKeys.forEach((key) => params.append("key", key));
  const url = buildBackendURL(SOURCE.BLOCK_DETAILS, null, null, null, params);
  try {
    const data = await fetchData(url, abortController);
    return data;
  } catch (err) {
    if (err.name !== "AbortError") {
      console.error("Error fetching BLOCK details", err);
    }
    throw err;
  }
};

/**
 * Converts an image payload to a data URL.
 * The image payload is expected to have a `mime_type` and `data` property, where `data` is a base64-encoded string.
 * @param {*} imagePayload
 * @returns {string|null} A data URL string if the image payload is valid, or null if the payload is falsy.
 */
const toDataUrl = (imagePayload) =>
  imagePayload
    ? `data:${imagePayload.mime_type};base64,${imagePayload.data}`
    : null;

/**
 * Fetches a static visit map for a given date range and instrument.
 *
 * @async
 * @function fetchStaticVisitMap
 * @param {string} start - The start date of the observation range (format: YYYY-MM-DD).
 * @param {string} end - The end date of the observation range (format: YYYY-MM-DD).
 * @param {string} instrument - The instrument to filter exposure entries.
 * @param {AbortController} abortController - The AbortController used to cancel the request if needed.
 * @returns {Promise<Object>} A promise that resolves to an object containing the static map URL.
 * @throws {Error} Throws an error if the fetch fails or returns invalid data and the request was not aborted.
 */
const fetchStaticVisitMap = async (start, end, instrument, abortController) => {
  const url = buildBackendURL(SOURCE.STATIC_VISIT_MAP, start, end, instrument);
  try {
    const data = await fetchData(url, abortController);
    return {
      staticMapUrl: toDataUrl(data.static_map),
    };
  } catch (err) {
    if (err.name !== "AbortError") {
      console.error("Error fetching static visit map:", err);
    }
    throw err;
  }
};

export {
  buildBackendURL,
  fetchExposures,
  fetchExpectedExposures,
  fetchAlmanac,
  fetchNarrativeLog,
  fetchObsStatusFromRubinNights,
  fetchNightreport,
  fetchExposureFlags,
  fetchJiraTickets,
  fetchDataLogEntriesFromConsDB,
  fetchDataLogEntriesFromExposureLog,
  fetchContextFeedFromRubinNights,
  fetchBackendVersion,
  fetchVisitMaps,
  fetchBlockDetails,
  fetchStaticVisitMap,
};
