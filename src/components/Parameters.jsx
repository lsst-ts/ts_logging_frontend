import * as React from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { UTCDatePicker } from "@/components/UTCDatePicker";
import { Input } from "@/components/ui/input";

import { useHostConfig } from "@/contexts/HostConfigContext";

import { getDisplayDateRange } from "@/utils/utils";
import { utcDateToCalendarDate } from "@/utils/timeUtils";
import { isScientificNightlyDigest } from "@/utils/appConfig";
import { DateTime } from "luxon";

export const TELESCOPES = Object.freeze({
  AuxTel: "LATISS",
  Simonyi: "LSSTCam",
});

const instruments = Object.keys(TELESCOPES).map((key) => {
  return {
    value: TELESCOPES[key],
    label: key,
  };
});

/**
 * The sidebar's inputs: telescope, night (dayobs) and the number of nights up
 * to and including it, with the resulting date range shown below. Nights
 * before the host's retention window cannot be picked, and the telescope
 * selector is hidden in the Scientific Nightly Digest.
 */
function Parameters({
  dayobs,
  noOfNights,
  onDayobsChange,
  onNoOfNightsChange,
  instrument,
  onInstrumentChange,
}) {
  const displayRange = getDisplayDateRange(dayobs, noOfNights);
  const { getAvailableDayObsRange, retentionDays } = useHostConfig();

  const { min: minDayObs, max: maxDayObs } = getAvailableDayObsRange();

  const dayObsToCalendarDate = (dayObs) =>
    utcDateToCalendarDate(
      DateTime.fromFormat(dayObs, "yyyyLLdd", { zone: "utc" }).toJSDate(),
    );

  // Bound the calendar by dayobs, not the local date, which can run ahead.
  const disabledDays = [];
  if (isScientificNightlyDigest) {
    disabledDays.push({ after: dayObsToCalendarDate(maxDayObs) });
  }
  if (minDayObs !== null) {
    disabledDays.push({ before: dayObsToCalendarDate(minDayObs) });
  }

  return (
    <>
      {/* Inputs */}
      {!isScientificNightlyDigest && (
        <div className="pt-3">
          <Label htmlFor="instrument" className="text-white text-base pb-1">
            Telescope
          </Label>
          <Select value={instrument} onValueChange={onInstrumentChange}>
            <SelectTrigger
              id="instrument"
              className="w-[200px] bg-white justify-between font-normal shadow-[4px_4px_4px_0px_#3CAE3F] focus-visible:ring-4 focus-visible:ring-green-500/50 cursor-pointer"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {instruments.map((instr) => (
                <SelectItem key={instr.value} value={instr.value}>
                  {instr.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="pt-8">
        <Label htmlFor="dayobs" className="text-white text-base pb-1">
          Night (dayobs)
        </Label>
        {retentionDays && (
          <small
            id="dayobs-description"
            className="text-xs text-white font-extralight block pb-1"
          >
            *only data from the past {retentionDays} nights is available
          </small>
        )}
        <UTCDatePicker
          id="dayobs"
          aria-describedby={retentionDays ? "dayobs-description" : undefined}
          selectedDate={dayobs}
          onDateChange={onDayobsChange}
          disabled={disabledDays}
          today={dayObsToCalendarDate(maxDayObs)}
        />
      </div>
      <div className="pt-8">
        <Label htmlFor="noOfNights" className="text-white text-base pb-1">
          Number of Nights
        </Label>
        {!retentionDays && (
          <small
            id="noOfNights-description"
            className="text-xs text-white font-extralight block pb-1"
          >
            *up to and including selected dayobs
          </small>
        )}
        <Input
          type="number"
          id="noOfNights"
          min="1"
          value={noOfNights}
          onValueChange={onNoOfNightsChange}
          aria-describedby="noOfNights-description"
        />
      </div>

      {/* Date range display */}
      <div className="pt-12">
        <span className="text-[14px] font-extralight text-white bg-green-500/20 px-2 py-2 rounded-md whitespace-nowrap">
          <span className="font-semibold text-[12px]">dayobs: </span>
          {displayRange}
        </span>
      </div>
    </>
  );
}

export default Parameters;
