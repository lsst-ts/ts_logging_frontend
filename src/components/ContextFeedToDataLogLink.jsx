import React from "react";
import { formatCellValue, getDataLogUrl } from "@/utils/utils";

/**
 * Renders a link to the datalog from the context feed
 * when it's a data exposure.
 *
 * @param {Object} props
 * @param {string} props.exposureId - Exposure identifier for the observation.
 * @param {string|number} props.dayObs - Observing day identifier in YYYYMMDD format.
 * @param {number|null} props.obsStartTime - Observation start time in TAI ms
 * @param {string} props.exposureName - Exposure name for the observation.
 * @param {string} [props.telescope="Simonyi"] - Telescope identifier.
 * @param {number} [props.windowSeconds=10] - Time window around the
 *   observation in seconds.
 * @returns {React.ReactNode} A link to the Data Log when an exposure ID is
 *   available; otherwise the formatted exposure name.
 */

export default function ContextFeedToDataLogLink({
  exposureId,
  dayObs,
  obsStartTime,
  exposureName,
  telescope = "Simonyi",
  windowSeconds = 10,
}) {
  if (!exposureId) return formatCellValue(exposureName);

  const url = getDataLogUrl({
    exposureId,
    dayObs,
    obsStartTime,
    telescope,
    windowSeconds,
  });

  return (
    <a
      href={url}
      target="_self"
      rel="noopener noreferrer"
      className="text-sky-500 underline hover:text-sky-300"
      title={`View ${telescope} exposure ${exposureId} in Data Log`}
    >
      {exposureName}
    </a>
  );
}
