// Fixed dayobs matching the fixture data (LSSTCam night).
// On localhost there is no retention policy, so any past date is valid
export const TEST_DAYOBS = "20260101";
export const TEST_DAYOBS_INT = 20260101;
export const PLOTS_URL = `plots?startDayobs=${TEST_DAYOBS}&endDayobs=${TEST_DAYOBS}&telescope=Simonyi`;
export const DIGEST_URL = `./?startDayobs=${TEST_DAYOBS}&endDayobs=${TEST_DAYOBS}&telescope=Simonyi`;
export const DATALOG_URL = `data-log?startDayobs=${TEST_DAYOBS}&endDayobs=${TEST_DAYOBS}&telescope=Simonyi`;
export const CONTEXTFEED_URL = `context-feed?startDayobs=${TEST_DAYOBS}&endDayobs=${TEST_DAYOBS}&telescope=Simonyi`;
export const VISITMAPS_URL = `visit-maps?startDayobs=${TEST_DAYOBS}&endDayobs=${TEST_DAYOBS}&telescope=Simonyi`;
export const TIME_ACCOUNTING_URL = `time-accounting?startDayobs=${TEST_DAYOBS}&endDayobs=${TEST_DAYOBS}&telescope=Simonyi`;

// Full time range UTC boundaries for dayobs=20260101, which runs from 12:00
// UTC that day to 11:59:59 UTC the next. Hand-computed epoch values are easy to
// get hours wrong; check new ones with `new Date(ms).toISOString()`, or derive
// them from an ISO string as the specs do.
export const FULL_START = 1767268800000;
export const FULL_END = 1767355199000;
export const FULL_RANGE = FULL_END - FULL_START;

// UTC to TAI conversion offset (37 seconds in milliseconds)
export const UTC_TO_TAI_MS = 37000;

// Timeline grid insets (from TIMELINE_MARGINS in TIMELINE_DEFINITIONS.js).
// The ECharts grid uses containLabel: false, so the plot area is just the
// container inset by these fixed pixel margins.
export const TIMELINE_MARGIN_LEFT = 30;
export const TIMELINE_MARGIN_RIGHT = 30;
