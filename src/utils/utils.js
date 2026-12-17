import { DateTime } from "luxon";
import {
  TAI_OFFSET_SECONDS,
  ISO_DATETIME_FORMAT,
  getDayobsStartUTC,
  isoToTAI,
  isoToChile,
  isoToUTC,
  getDayobsUTC,
} from "./timeUtils";
import { CATEGORY_INDEX_INFO } from "@/constants/CONTEXT_FEED_DEFINITIONS";
import { GLOBAL_SEARCH_PARAMS } from "@/routes";

export const DEFAULT_EXTERNAL_INSTANCE_URL =
  "https://usdf-rsp.slac.stanford.edu";

export const TELESCOPE_PREFIXES = {
  MC: "Simonyi",
  AT: "AuxTel",
};

export const SITE_CONFIGURATION = Object.freeze({
  "usdf-rsp.slac.stanford.edu": {
    rubinTVSiteSuffix: "summit-usdf",
    hostDisplayName: "USDF",
    retentionDays: null,
  },
  "usdf-rsp-dev.slac.stanford.edu": {
    rubinTVSiteSuffix: "summit-usdf",
    hostDisplayName: "USDF Dev",
    retentionDays: null,
  },
  "base-lsp.lsst.codes": {
    rubinTVSiteSuffix: "base",
    hostDisplayName: "Base",
    retentionDays: 7,
  },
  "summit-lsp.lsst.codes": {
    rubinTVSiteSuffix: "summit",
    hostDisplayName: "Summit",
    retentionDays: 30,
  },
  "tucson-teststand.lsst.codes": {
    rubinTVSiteSuffix: "tucson",
    hostDisplayName: "Tuscon",
    retentionDays: 7,
  },
  "nightlydigest.lsst.cloud": {
    rubinTVSiteSuffix: undefined,
    hostDisplayName: "Scientific Nightly Digest",
    retentionDays: 30,
  },
  "nightlydigest-dev.lsst.cloud": {
    rubinTVSiteSuffix: undefined,
    hostDisplayName: "Scientific Nightly Digest Dev",
    retentionDays: 7,
  },
});

/**
 * The host whose configuration a local dev server of the Scientific Nightly
 * Digest stands in for, so it runs under the same retention policy.
 */
export const SND_LOCAL_SITE = "nightlydigest-dev.lsst.cloud";

const DEFAULT_PIXEL_SCALE_MEDIAN = 0.2; // default median pixel scale in arcsec/pixel
const PSF_SIGMA_FACTOR = 2.355; // factor for going from sigma (σ) to FWHM (2 sqrt(2 ln(2)))

/**
 * Calculates the efficiency of night hours usage, accounting for exposure time and weather loss.
 * Efficiency is defined as the ratio of total exposure time to available night hours minus weather loss.
 * If no exposures or zero exposure time, efficiency is 0.
 * If inputs are invalid (e.g., non-finite numbers, negative weather loss, 0 night hours), returns null.
 * Sum of exposure time between twilights is used if provided, otherwise total exposure time is used.
 *
 * @param {number} nightHours - The total number of night hours available.
 * @param {number} sumExpTime - The sum of exposure time in seconds.
 * @param {number} totalExpTimeBetweenTwilights - The sum of exposure time between the twilights in seconds.
 * @param {number} weatherLoss - The total time lost due to weather in hours.
 * @returns {number} The calculated efficiency as a ratio (0 if nightHours is 0).
 */
const calculateEfficiency = (
  nightHours,
  sumExpTime,
  totalExpTimeBetweenTwilights,
  weatherLoss,
) => {
  if (
    !Number.isFinite(nightHours) ||
    !Number.isFinite(weatherLoss) ||
    nightHours <= 0 ||
    weatherLoss < 0
  )
    return null;
  if (sumExpTime === 0) return 0;
  const totalExpTime = totalExpTimeBetweenTwilights ?? sumExpTime;
  return Math.round(
    (100 * totalExpTime) / ((nightHours - weatherLoss) * 60 * 60),
  );
};

/**
 * Formats a given JavaScript Date object into a string format 'yyyyLLdd' using luxon.
 *
 * @param {Date|null|undefined} date - The date to format. If null or undefined, returns an empty string.
 * @param {string} zone - The timezone to use for formatting (default is 'UTC').
 * @returns {string} The formatted date string, or an empty string if no date is provided.
 */
const getDayobsStr = (date, zone = "UTC") => {
  return date ? DateTime.fromJSDate(date, { zone }).toFormat("yyyyLLdd") : "";
};

/**
 * Generates a display-friendly string representing a range of observing nights (dayobs).
 *
 * Calculates the range of dayobs based on the selected end night (`dayobs`) and the
 * number of nights to include, counting backwards. If only one night is selected,
 * returns a single dayobs string. Otherwise, returns a range in the format
 * "startDayobs - endDayobs".
 *
 * @param {Date|null|undefined} dayobs - The selected end night of the observation range (as a JavaScript Date).
 * @param {number} noOfNights - The number of observing nights to include, counting backwards from the given dayobs.
 * @returns {string} A formatted string like "20240601 - 20240603" or just "20240603" if only one night is selected.
 *                   Returns an empty string if input is invalid.
 */

const getDisplayDateRange = (dayobs, noOfNights) => {
  if (!dayobs || !noOfNights) return "";

  const dayobsDate = getDayobsStartUTC(getDayobsStr(dayobs));
  const startDate = dayobsDate.minus({ days: noOfNights - 1 });
  const startStr = startDate.toFormat("yyyyLLdd");
  const endStr = dayobsDate.toFormat("yyyyLLdd");

  return noOfNights === 1 || startStr === endStr
    ? endStr
    : `${startStr} - ${endStr}`;
};

/**
 * Returns the key in the given object that corresponds to the specified value.
 *
 * @param {Object} obj - The object to search through.
 * @param {*} value - The value to find the corresponding key for.
 * @returns {string|undefined} The key associated with the value, or undefined if not found.
 */
function getKeyByValue(obj, value) {
  const key = Object.keys(obj).find((k) => obj[k] === value);
  return key;
}

/**
 * Formats a value for table display:
 * - Returns "na" for null, undefined, or empty values.
 * - For numbers, optionally limits decimal places (default is auto-inferred).
 * - Other types are converted to strings.
 *
 * @param {*} value - The value to format.
 * @param {Object} [options={}] - Optional configuration.
 * @param {number} [options.decimals] - Fixed number of decimal places to display (overrides inference).
 * @returns {string} A display-safe formatted value.
 */
const formatCellValue = (value, options = {}) => {
  if (value === null || value === undefined || value === "") return "na";

  const { decimals } = options;

  if (typeof value === "number") {
    const precision =
      typeof decimals === "number" ? decimals : inferDecimals(value);
    return value.toFixed(precision);
  }

  return value.toString();
};

/**
 * Converts a string key into a more human-readable title.
 *
 * Capitalises the first letter of each word, preserving spaces.
 *
 * @param {string} key - The key string to convert (e.g., "exposure_time").
 * @returns {string} The prettified title (e.g., "Exposure Time").
 */
const prettyTitleFromKey = (key) => {
  return key
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
};

/**
 * Infers a reasonable number of decimal places for a numeric value.
 * - If it's a large or whole number, round to 0.
 * - If it's small or fractional, round to 2.
 *
 * @param {number} value - The number to evaluate.
 * @returns {number} Inferred number of decimals.
 */
const inferDecimals = (value) => {
  if (Number.isInteger(value) || Math.abs(value) >= 100) return 0;
  return 2;
};

/**
 * Merges rows from the consDB, exposure log and Zephyr/Jira sources.
 *
 * For each consDB row, attempts to enrich it with instrument, exposure flag,
 * and message text from the exposure log (matched via `obs_id` and `exposure name`).
 * It also attempts to add BLOCK descriptions where relevant (matched via
 * `science_program`).
 *
 * @param {Object[]} consDbRows - The array of rows from the consDB source.
 * @param {Object[]} exposureLogRows - The array of rows from the exposure log source.
 * @param {Object{}} blockLookup - The dict of BLOCK objects from Zephyr/Jira.
 * @returns {Object[]} A new array of merged row objects with added/enriched fields.
 */

const mergeAllDataLogSources = (consDbRows, exposureLogRows, blockLookup) => {
  // Build fast lookup map for exposure log
  const exposureLogMap = new Map();
  exposureLogRows.forEach((entry) => {
    exposureLogMap.set(entry.obs_id, entry);
  });

  // blockLookup is already a lookup object
  const blockMap = blockLookup ?? {};

  return consDbRows
    .map((row) => {
      const exposureName = row.exposure_name;
      const matchingExposure = exposureLogMap.get(exposureName);

      // Derived PSF conversion
      const psfSigma = Number.parseFloat(row.psf_sigma_median);
      const pixelScale = Number.isFinite(row.pixel_scale_median)
        ? row.pixel_scale_median
        : DEFAULT_PIXEL_SCALE_MEDIAN;

      const psf_median = Number.isFinite(psfSigma)
        ? psfSigma * PSF_SIGMA_FACTOR * pixelScale
        : null;

      const obsStartDt = isoToUTC(row.obs_start);

      return {
        ...row,

        // Exposure log enrichment
        instrument: matchingExposure?.instrument ?? row.instrument ?? "na",
        exposure_flag: matchingExposure?.exposure_flag ?? "na",
        message_text: matchingExposure?.message_text ?? "",

        // BLOCK enrichment
        block_description: blockMap[row.science_program]?.summary ?? "",

        // Add derived column
        psf_median,

        // Timeline index
        obs_start_millis: obsStartDt.toMillis(),
      };
    })
    .sort((a, b) => Number(b["exposure_id"]) - Number(a["exposure_id"]));
};

/**
 * Merges rows from rubin-nights and Zephyr/Jira.
 *
 * For each rubin-nights row, attempts to enrich it with details about
 * the current task, display information (colours, labels, etc.), and
 * BLOCK descriptions where relevant (matched via `name`).
 *
 * @param {Object[]} rubinNightsRows - The array of rows from rubin-nights.
 * @param {Object{}} blockLookup - The BLOCK lookup with descriptions from Zephyr/Jira.
 * @returns {Object[]} A new array of merged row objects with added/enriched fields.
 */
const mergeContextFeedSources = (rubinNightsRows, blockLookup) => {
  // blockLookup is already a lookup object
  const blockMap = blockLookup ?? {};

  // To set currentTask for all events until next task change
  let currentTask = null;

  return (
    rubinNightsRows
      .map((entry) => {
        if (entry.finalStatus === "Task Change") {
          currentTask = entry.name;
        }

        // New BLOCK added, so add BLOCK details
        let description = entry.description;
        if (entry.category_index === 10 && entry.name.startsWith("BLOCK")) {
          description = blockMap[entry.name]?.summary
            ? blockMap[entry.name]?.summary
            : entry.description;
        }

        // Get display info for each category
        let categoryInfo = CATEGORY_INDEX_INFO[entry.category_index] || {};

        // Get Luxon DateTime object
        const timeUTC = isoToUTC(entry["time"]);

        return {
          ...entry,
          event_time_dt: timeUTC,
          event_date: timeUTC.toFormat("yyyy-LL-dd"),
          event_dayobs: getDayobsUTC(timeUTC),
          event_time_millis: timeUTC.toMillis(),
          event_time_tai: isoToTAI(entry["time"]),
          event_time_chile: isoToChile(entry["time"]),
          event_type: categoryInfo.label,
          event_color: categoryInfo.color ?? "#ffffff",
          displayIndex: categoryInfo.displayIndex,
          current_task: currentTask,
          description: description,
        };
      })
      // Chronological order
      .sort((a, b) => a.event_time_millis - b.event_time_millis)
  );
};

/**
 * Converts a Context Feed exposure name to a DataLog exposureId string.
 * Example: "MC_O_20260630_000015" -> "2026063000015"
 *
 * @param {string} name - Context Feed exposure name.
 * @returns {string} Formatted exposureId string, original string if format isn't recognizedr,
 *    or an emptry string "" if name is not a string.
 */
function formatContextFeedExposureId(name) {
  if (typeof name !== "string") return "";

  const parts = name.split("_");
  if (parts.length < 4) return name; // Fallback if string layout differs

  const dayObs = parts[2]; // e.g. "20260630"
  const rawSeq = parts[3]; // e.g. "000015"

  // Convert 6-digit sequence to 5-digit DataLog sequence by dropping leading zero
  const seq =
    rawSeq.length === 6 && rawSeq.startsWith("0") ? rawSeq.slice(1) : rawSeq;

  return `${dayObs}${seq}`;
}

/**
 * Constructs a URL to the Data Log table view given exposure metadata.
 *
 * @param {Object} params
 * @param {string} params.exposureId - Formatted exposure ID (e.g. "2026063000015")
 * @param {string|number} params.dayObs - Dayobs string or number (e.g. "2026-06-30" or 20260630)
 * @param {string|number} params.obsStartTime - Exposure start timestamp (tai epoch ms)
 * @param {string} [params.telescope="Simonyi"] - Telescope name
 * @param {number} [params.windowSeconds=10] - Total window size in seconds around obsStartTime (default: 10s, i.e., ±5s)
 * @returns {string|null} Relative URL string to the Data Log view for the given exposure or null if exposureId is not provided
 */
const getDataLogUrl = ({
  exposureId,
  dayObs,
  obsStartTime,
  telescope = "Simonyi",
  windowSeconds = 10,
}) => {
  if (!exposureId) return null;

  const searchParams = new URLSearchParams();

  if (dayObs) {
    // get rid of any - if they exist in dayObs
    const dayObsStr = dayObs ? String(dayObs).replace(/-/g, "") : "";
    // set the startDayObs and endDayObs needed for the URL
    searchParams.set("startDayobs", dayObsStr);
    searchParams.set("endDayobs", dayObsStr);
  }

  if (telescope) {
    searchParams.set("telescope", telescope);
  }

  if (obsStartTime && !isNaN(obsStartTime)) {
    const halfWindowMs = (windowSeconds / 2) * 1000;
    searchParams.set(
      "startTime",
      String(Math.floor(obsStartTime - halfWindowMs)),
    );
    searchParams.set("endTime", String(Math.ceil(obsStartTime + halfWindowMs)));
  }

  searchParams.set("selectedExposureId", String(exposureId));

  const baseUrl = `${import.meta.env.BASE_URL}data-log`;
  const queryStr = searchParams.toString();

  return `${baseUrl}${queryStr ? `?${queryStr}` : ""}`;
};

/**
 * Generates a RubinTV URL based on telescope, dayObs and seqNum values.
 *
 * Validates inputs and returns null if dayObs or seqNum are missing.
 *
 * The returned URL dependes on the site (host) the application is running in,
 * if not localhost it uses the current origin. If the host is not defined in
 * SITE_CONFIGURATION, an error is thrown.
 *
 * @param {string} telescope - The telescope; either "Simonyi" or "AuxTel".
 * @param {string|number} dayObs - The observation date in YYYYMMDD format.
 * @param {string|number} seqNum - The sequence number of the observation.
 * @returns {string|null} A formatted RubinTV URL, or null if inputs are invalid.
 */
const getRubinTVUrl = (telescope, dayObs, seqNum) => {
  if (!dayObs || !seqNum) return null;

  // Set url params based on telescope
  const instr = telescope === "Simonyi" ? "lsstcam" : "auxtel";
  const channel = telescope === "Simonyi" ? "focal_plane_mosaic" : "monitor";

  // Local development URL
  let baseUrl = DEFAULT_EXTERNAL_INSTANCE_URL;
  let baseHost = DEFAULT_EXTERNAL_INSTANCE_URL.replace(/^https?:\/\//, "");

  // Production URL
  if (window.location.hostname !== "localhost") {
    baseUrl = window.location.origin;
    baseHost = window.location.host;
  }

  const { rubinTVSiteSuffix } = getSiteConfig(baseHost);
  const dateStr = getDayobsStartUTC(`${dayObs}`).toFormat("yyyy-MM-dd");
  return `${baseUrl}/rubintv/${rubinTVSiteSuffix}/${instr}/event?channel_name=${channel}&date_str=${dateStr}&seq_num=${seqNum}`;
};

/**
 * Build the RubinTV URL for an exposure.
 *
 * Derives the telescope from the exposure name, and falls back to parsing
 * dayObs and seqNum from it when they are missing or invalid.
 *
 * @param {Object} exposure
 * @param {string|number} exposure.dayObs - Day of observation
 * @param {string|number} exposure.seqNum - Sequence number
 * @param {string} exposure.exposureName - Exposure name, e.g. "MC_O_20250101_000123"
 * @returns {{url: string|null, telescope: string}} The URL (null if it can't
 *   be built) and the telescope derived from the exposure name.
 */
const getRubinTVLinkUrl = ({ dayObs, seqNum, exposureName }) => {
  // Expected behaviour is to pass dayObs & seqNum
  // straight to the getRubinTVUrl helper, but in
  // case of invalid or missing data, we have a
  // fallback to derive these from exp name.
  const invalidDayObs = !dayObs || isNaN(Number(dayObs));
  const invalidSeqNum = !seqNum || isNaN(Number(seqNum));

  if ((invalidDayObs || invalidSeqNum) && exposureName) {
    // Schema: length=20 chars
    if (exposureName.length === 20) {
      const suffix = exposureName.slice(-15); // "20250101_000123"
      const dayObsCandidate = suffix.slice(0, 8);
      const seqNumCandidate = suffix.slice(9);

      if (!isNaN(Number(dayObsCandidate)) && !isNaN(Number(seqNumCandidate))) {
        dayObs = dayObsCandidate;
        seqNum = String(parseInt(seqNumCandidate, 10)); // strip leading zeros
      }
    }
  }
  // Derive telescope from exposureName
  const telescope = TELESCOPE_PREFIXES[exposureName.slice(0, 2)] ?? "";

  return { url: getRubinTVUrl(telescope, dayObs, seqNum), telescope };
};

/**
 * Generates the Nightly Digest Context Feed URL based on telescope, dayObs, and TAI obsSelectedTime
 *
 * @param {string} telescope - The telescope name ("Simonyi" or "AuxTel").
 * @param {string|number|null} dayObs - Observation day (e.g. 20260521)
 * @param {string|number|null} UTCSelectedMillis - the UTC ms since the epoch time of what you want selected
 * @param {number} [windowSeconds=30] - Total size of time window in seconds (default: 30s, ±15s around selectedTime)
 * @returns {string|null} Formatted URL string or null if missing required parameters.
 */
const getContextFeedUrl = (
  telescope,
  dayObs,
  utcSelectedMillis,
  windowSeconds = 60,
) => {
  if (!telescope || !dayObs || !utcSelectedMillis || isNaN(utcSelectedMillis))
    return null;

  // Convert UTC milliseconds to UTC microseconds
  const utcSelectedMicros = utcSelectedMillis * 1000;

  // Compute startTime and endTime (half the window around the selected time)
  const halfWindowMs = (windowSeconds / 2) * 1000;
  const startTime = utcSelectedMillis - halfWindowMs;
  const endTime = utcSelectedMillis + halfWindowMs;

  const dayObsStr = String(dayObs);

  const baseUrl = `${import.meta.env.BASE_URL}context-feed`;
  const params = new URLSearchParams({
    startDayobs: dayObsStr,
    endDayobs: dayObsStr,
    telescope: telescope || "",
    selectedTime: String(utcSelectedMicros),
    startTime: String(startTime),
    endTime: String(endTime),
  });

  return `${baseUrl}?${params.toString()}`;
};

/**
 * Retrieves the site configuration for a given host.
 *
 * @param {string} host - The hostname (without protocol) to look up.
 * @returns {Object} The site configuration object from SITE_CONFIGURATION.
 * @throws {Error} If the host is not found in SITE_CONFIGURATION.
 */
const getSiteConfig = (host) => {
  const siteConfig = SITE_CONFIGURATION[host];
  if (!siteConfig) {
    throw new Error(`Unknown host for RubinTV URL: ${host}`);
  }
  return siteConfig;
};

/**
 * Build navigation target with filtered search parameters.
 * Returns an object suitable for TanStack Router navigation with Link component.
 *
 * @param {string} to - The destination URL path.
 * @param {string} currentPath - The current URL path.
 * @param {object} currentSearch - The current search params object.
 * @param {string[]} allowedParams - List of param keys to preserve (defaults to GLOBAL_SEARCH_PARAMS).
 * @returns {Object} Object with `to` (path) and `search` (filtered params object).
 */
const buildNavigationWithSearchParams = (
  to,
  from,
  currentSearch,
  allowedParams = GLOBAL_SEARCH_PARAMS,
) => {
  const search = {};
  for (const key of allowedParams) {
    const value = currentSearch[key];
    if (value !== undefined) {
      search[key] = value;
    }
  }

  return { to, from, search };
};

/**
 * Generate the Scheduler night summary link info for a given dayobs.
 *
 * @param {string} dayobs - Dayobs string in "yyyyLLdd" format.
 * @returns {{ url: string, label: string }} Object containing the URL and display label.
 */
const getNightSummaryLink = (dayobs) => {
  const dt = DateTime.fromFormat(dayobs, "yyyyLLdd");
  const pathFormat = dt.toFormat("yyyy/LL/dd");
  const label = dt.toFormat("yyyy-LL-dd");
  const url = `https://s3df.slac.stanford.edu/data/rubin/sim-data/schedview/reports/nightsum/lsstcam/${pathFormat}/nightsum_${label}.html`;

  return { url, label };
};

/**
 * Find the almanac record corresponding to an exposure `day_obs`.
 *
 * The frontend almanac payload is labeled by the morning-twilight dayobs,
 * which is one day later than the `day_obs` used by exposure records for
 * the same observing night. This helper subtracts one day from each almanac
 * record before matching.
 *
 * @param {string} dayobs - Exposure dayobs in `YYYYMMDD` format.
 * @param {Object[]} almanacInfo - Almanac records returned by `fetchAlmanac`.
 * @returns {Object|null} Matching almanac record, or `null` if none matches.
 */
const getDayobsAlmanac = (dayobs, almanacInfo) => {
  if (almanacInfo?.length) {
    for (const dayObsAlm of almanacInfo) {
      // minus one day from almanac dayobs to match the exposure dayobs
      // to fix the issue with almanac dayobs being one day ahead
      if (!dayObsAlm || !dayObsAlm.dayobs) continue;
      let actualAlmDayobs = "";
      try {
        actualAlmDayobs = DateTime.fromFormat(
          String(dayObsAlm.dayobs),
          "yyyyLLdd",
        )
          .minus({ days: 1 })
          .toFormat("yyyyLLdd");
      } catch {
        // i.e. if time isn't the right format
        continue;
      }
      if (actualAlmDayobs === dayobs) return dayObsAlm;
    }
  }
  return null;
};

/**
 * Calculate total on-sky exposure time between 12-degree twilight bounds.
 *
 * For each `day_obs`, this function looks up its corresponding twilight times
 * from `almanacInfo`. It then sums the exposure times (`exp_time`) of exposures
 * whose start time (`obs_start`) falls between that night's evening twilight
 * and the following morning's twilight.
 *
 * @param {Object[]} exposureFields - Array of exposure records.
 *   Each record should contain:
 *     - {string} day_obs: the observing date key
 *     - {string} obs_start: ISO date string of exposure start
 *     - {string|number} exp_time: exposure duration in seconds
 *     - {boolean} can_see_sky: whether the exposure should count as on-sky
 * @param {Object[]} almanacInfo - Array of almanac records.
 *   Each record should contain:
 *     - {string} dayobs: the observing date key
 *     - {string} twilight_evening_12deg: ISO date string of evening nautical twilight (12°)
 *     - {string} twilight_morning_12deg: ISO date string of next morning nautical twilight (12°)
 *
 * @returns {number} Total exposure time (seconds) for all exposures that start
 *   between their corresponding evening and morning twilights.
 */
const calculateSumExpTimeBetweenTwilights = (exposureFields, almanacInfo) => {
  if (!exposureFields?.length || !almanacInfo?.length) return 0;
  const expsGroupedByDayobs = Object.groupBy(
    exposureFields,
    (exp) => exp.day_obs,
  );
  let totalExpTime = 0;

  for (const [dayobs, exps] of Object.entries(expsGroupedByDayobs)) {
    const dayobsAlm = getDayobsAlmanac(dayobs, almanacInfo);
    if (
      !dayobsAlm ||
      !dayobsAlm.twilight_evening_12deg ||
      !dayobsAlm.twilight_morning_12deg
    ) {
      // almanac for dayobs doesn't exist or doesn't have twilight data in it.
      continue;
    }
    const groupExpTime = exps.reduce((sum, exposure) => {
      const eveningTwilight = DateTime.fromFormat(
        dayobsAlm.twilight_evening_12deg,
        ISO_DATETIME_FORMAT,
        { zone: "utc" },
      ).plus({ seconds: TAI_OFFSET_SECONDS }); // apply TAI offset to match obs_start TAI time
      const morningTwilight = DateTime.fromFormat(
        dayobsAlm.twilight_morning_12deg,
        ISO_DATETIME_FORMAT,
        { zone: "utc" },
      ).plus(
        { seconds: TAI_OFFSET_SECONDS }, // apply TAI offset to match obs_start TAI time
      );

      const expTime = parseFloat(exposure["exp_time"]);
      const expObsStart = DateTime.fromISO(exposure["obs_start"], {
        zone: "utc",
      });
      if (
        exposure.can_see_sky &&
        expObsStart >= eveningTwilight &&
        expObsStart <= morningTwilight
      ) {
        return sum + (isNaN(expTime) ? 0 : expTime);
      }
      return sum;
    }, 0);
    totalExpTime += groupExpTime;
  }
  return totalExpTime;
};

/**
 * Function used to parse the backend version string
 * to a git tag in order to include in the release notes link.
 *
 * @param {string} versionString The version string returned by the backend
 * Example version strings and their conversions:
 * - "1.2.3" -> "1.2.3"
 * - "1.2.3a1" -> "1.2.3-alpha.1"
 * - "1.2.3rc1" -> "1.2.3-rc.1"
 * @returns The git tag corresponding to the version string
 * or "develop" if the version string is unrecognized
 */
function parseBackendVersion(versionString) {
  const defaultVersion = "develop";
  const match = versionString.match(/^(\d+\.\d+\.\d+)([a-z]\d+|rc\d+)?$/);
  if (!match) {
    console.warn(`Unrecognized version string: ${versionString}`);
    return defaultVersion;
  }
  const baseVersion = match[1];
  const suffix = match[2];
  if (!suffix) {
    return `${baseVersion}`;
  }
  const suffixMatch = suffix.match(/^([a-z]+)(\d+)$/);
  if (!suffixMatch) {
    console.warn(`Invalid version suffix: ${suffix}`);
    return defaultVersion;
  }
  let suffixType = "";
  if (suffixMatch[1] !== "a" && suffixMatch[1] !== "rc") {
    console.warn(`Unknown version suffix type: ${suffixMatch[1]}`);
    return defaultVersion;
  }
  if (suffixMatch[1] == "a") {
    suffixType = "alpha";
  } else if (suffixMatch[1] == "rc") {
    suffixType = "rc";
  }
  const suffixNumber = suffixMatch[2];
  return `${baseVersion}-${suffixType}.${suffixNumber}`;
}

/**
 * Generate a Zephyr Scale test case URL for a given test case key.
 *
 * Returns the direct link to the Zephyr test case in the BLOCK project.
 * If no test case key is provided, returns null.
 *
 * @param {string} testCase - Zephyr test case key (e.g. "BLOCK-T123")
 * @returns {string|null} - Full Zephyr URL for the test case, or null if invalid
 */
function getZephyrUrl(testCase) {
  if (!testCase) return null;
  return `https://rubinobs.atlassian.net/projects/BLOCK?selectedItem=com.atlassian.plugins.atlassian-connect-plugin:com.kanoah.test-manager__main-project-page#!/v2/testCase/${testCase}`;
}

/**
 * Converts a backend error source key into a user-friendly label.
 *
 * Maps known sources (e.g., "zephyr", "jira") to display names,
 * and falls back to the original string if no mapping exists.
 *
 * @param {string} source - The backend source key.
 * @returns {string} The human-readable label for display in the UI.
 */
const getBlockSourceLabel = (source) =>
  ({
    zephyr: "Zephyr",
    jira: "Jira",
  })[source] || source;

/**
 * Check whether a plain object has no own enumerable properties.
 *
 * @param {Object|null|undefined} obj - Object to test.
 * @returns {boolean} `true` when `obj` is an empty plain object.
 */
const isDictionaryEmpty = (obj) => {
  return obj && Object.keys(obj).length === 0 && obj.constructor === Object;
};

/**
 * Estimate fault time from exposure, overhead, and weather-loss totals.
 *
 * The returned value is based on elapsed twilight hours minus on-sky
 * exposure time, minus modeled overhead time, minus weather loss. Tiny
 * negative results caused by floating-point rounding are clamped to zero.
 *
 * @param {Object} onSkyTimeAccounting - Time-accounting totals from `/exposures`.
 * @param {number} onSkyExpTime - Total on-sky exposure time in seconds.
 * @param {number} elapsedNightHours - Elapsed 12-degree twilight hours.
 * @param {number|null|undefined} weatherLossHours - Weather-loss total in hours.
 * @returns {number} Estimated fault time in hours.
 */
const computeCalculatedFault = (
  onSkyTimeAccounting,
  onSkyExpTime,
  elapsedNightHours,
  weatherLossHours,
) => {
  const expTimeHours = onSkyExpTime / 3600;

  // Ignore tiny negative values caused by floating-point rounding in hour math.
  const EPSILON_HOURS = 1 / 3600; // 1 second
  const faultTimeHours =
    elapsedNightHours -
    expTimeHours -
    onSkyTimeAccounting.sum_overhead_without_filter_change -
    onSkyTimeAccounting.sum_overhead_with_filter_change -
    (weatherLossHours ?? 0);

  if (faultTimeHours < 0 && Math.abs(faultTimeHours) < EPSILON_HOURS) {
    return 0;
  }
  return faultTimeHours;
};

export {
  calculateEfficiency,
  getDayobsStr,
  getDisplayDateRange,
  getKeyByValue,
  formatCellValue,
  prettyTitleFromKey,
  mergeAllDataLogSources,
  mergeContextFeedSources,
  formatContextFeedExposureId,
  getRubinTVUrl,
  getContextFeedUrl,
  getRubinTVLinkUrl,
  getDataLogUrl,
  getSiteConfig,
  buildNavigationWithSearchParams,
  getNightSummaryLink,
  DEFAULT_PIXEL_SCALE_MEDIAN,
  PSF_SIGMA_FACTOR,
  getDayobsAlmanac,
  calculateSumExpTimeBetweenTwilights,
  parseBackendVersion,
  getZephyrUrl,
  getBlockSourceLabel,
  computeCalculatedFault,
  isDictionaryEmpty,
};
