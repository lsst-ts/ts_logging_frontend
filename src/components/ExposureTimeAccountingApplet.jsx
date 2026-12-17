import { useState, useMemo } from "react";
import { useSearch } from "@tanstack/react-router";
import { Cell, Bar, BarChart, XAxis, YAxis } from "recharts";

import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";

import AppletCard, {
  EmptyDisplayState,
  useAppletState,
} from "@/components/AppletCard";
import { SOURCE } from "@/constants/DATA_SOURCES";
import { resolveDisplayState } from "@/utils/displayState";
import { numberFormatter } from "@/utils/timeUtils";
import DownloadButton from "@/components/DownloadButton";
import { buildDownloadFilename, toCsv } from "@/utils/downloadUtils";

import InfoIcon from "../assets/InfoIcon.svg";

/**
 * Renders the exposure-time-accounting chart body, or a standard empty state
 * when the required Exposure source has no data. Reads the display state
 * from context; only `noData` is handled here (loading/error are handled by
 * AppletCard's AppletStateBody).
 */
function ExposureTimeAccountingBody({
  expPercent,
  nonExpPercent,
  chartConfig,
  chartData,
}) {
  const { state, message } = useAppletState();

  if (state === "noData") {
    return <EmptyDisplayState message={message} />;
  }

  return (
    <div className="h-full w-full flex-grow min-w-0 grid grid-cols-3 grid-rows-6">
      <div className="col-span-1 flex flex-col items-center row-span-5">
        {nonExpPercent > 0 && (
          <div className="text-neutral-200 font-thin text-center">
            Not exposures
          </div>
        )}
        <div className="h-56 w-15 text-teal-900 font-bold rounded-sm py-2">
          {nonExpPercent > 0 && (
            <div
              className={`bg-teal-100 max-h-36 min-h-6 ${
                nonExpPercent === 100 ? "rounded-sm" : "rounded-t-sm"
              } flex items-center justify-center`}
              style={{ height: `${nonExpPercent}%` }}
            >
              {nonExpPercent} %
            </div>
          )}
          {expPercent > 0 && (
            <div
              className={`h-4/5 bg-teal-900 text-teal-100 max-h-36 min-h-6 ${
                expPercent === 100 ? "rounded-sm" : "rounded-b-sm"
              } flex items-center justify-center`}
              style={{ height: `${expPercent}%` }}
            >
              {expPercent} %
            </div>
          )}
        </div>
        {expPercent > 0 && (
          <div className="text-neutral-200 font-thin">Exposures</div>
        )}
      </div>
      <div className="col col-span-2 row-span-5">
        <ChartContainer
          data-testid="exposure-accounting-chart"
          config={chartConfig}
          className="w-full h-full"
        >
          <BarChart
            width={380}
            height={250}
            data={chartData}
            margin={{ top: 10, right: 10, left: 20, bottom: 0 }}
          >
            <XAxis
              dataKey="name"
              tick={{ fill: "#ffffff" }}
              angle={45}
              interval={0}
              height={77}
              textAnchor="start"
              tickLine={false}
            />
            <YAxis
              width={15}
              tick={{ fill: "#ffffff" }}
              label={{
                value: "Hours",
                angle: -90,
                position: "insideLeft",
                fill: "white",
                dx: -22,
                dy: 10,
              }}
              domain={[0, "auto"]}
            />
            <Bar dataKey="value" barSize="20" stackId="a">
              {chartData.map((entry, index) => (
                <Cell
                  key={`cell-${index}`}
                  data-testid={`exposure-accounting-bar-${entry.name}`}
                  fill={entry.color}
                  label={entry.label}
                  radius={[4, 4, 0, 0]}
                />
              ))}
            </Bar>
            <ChartTooltip
              cursor={false}
              wrapperStyle={{ opacity: 0.9 }}
              content={({ active, payload }) => {
                if (
                  !active ||
                  !payload ||
                  !payload.length ||
                  payload[0].payload.label === ""
                )
                  return null;
                const entry = payload[0].payload;
                const displayHours = numberFormatter(
                  !entry.unavailable && payload[0].value,
                );
                return (
                  <div
                    data-testid="exposure-accounting-tooltip"
                    className="bg-white text-xs p-2 border border-white rounded text-black font-light mb-1"
                  >
                    <div className="font-semibold">{`${entry.label}`}</div>
                    <div>
                      Hours:{" "}
                      <span className="font-semibold">{displayHours}</span>
                    </div>
                    {entry.unavailableMessage && (
                      <div>{entry.unavailableMessage}</div>
                    )}
                  </div>
                );
              }}
            />
          </BarChart>
        </ChartContainer>
      </div>
      <div className="col-span-1 text-center flex flex-col pt-4 text-neutral-200">
        Observable time
      </div>
      <div className="col col-span-2 text-center pt-4 text-neutral-200">
        Time not exposing
      </div>
    </div>
  );
}

/**
 * Exposure time accounting logic for night analysis.
 *
 * Full documentation:
 *   - doc/exposure_time_accounting.rst
 *
 * See "Definitions and Assumptions for Exposure Time Accounting"
 * for detailed rules used in this component.
 *
 * Only the Exposure source is required to render this applet: when Almanac,
 * time-accounting, Observatory Status, or dome data is unavailable the chart
 * still renders, with an availability warning and a fault-bar tooltip
 * explaining the missing inputs.
 *
 * @param {Object} props
 * @param {boolean} props.loading Whether the underlying data is still loading.
 * @param {Object} props.onSkyTimeAccounting On-sky time accounting metrics.
 * @param {number} props.totalExpTimeBetweenTwilights Total on-sky exposure time (seconds) clipped to the twilights.
 * @param {number} props.elapsedTwilightHours Completed 12° twilight hours in the selected range.
 * @param {number} props.closedDomeHours Closed-dome hours during the night.
 * @param {number} props.calculatedFaultHours Calculated fault hours.
 * @param {Object} props.sources Map of source key -> `{ ok, message?, noData? }`.
 * @param {string[]} props.required Sources required to render the applet.
 */
function ExposureTimeAccountingApplet({
  loading,
  onSkyTimeAccounting,
  totalExpTimeBetweenTwilights,
  elapsedTwilightHours,
  closedDomeHours,
  calculatedFaultHours,
  sources = {},
  required = [],
}) {
  const [cardVisible, setCardVisible] = useState(true);

  // useAppletState only works inside <AppletCard>, so resolve the state here.
  const { state } = resolveDisplayState({ sources, required, loading });

  // Gaps, overheads and fault all need the time-accounting calculation.
  const accountingUnavailable = !sources?.[SOURCE.EXPOSURE_TIME_ACCOUNTING]?.ok;

  // Fault needs Almanac/accounting; missing status assumes zero weather loss.
  const faultUnavailable =
    !sources?.[SOURCE.ALMANAC]?.ok || accountingUnavailable;
  const faultUnavailableMessage = faultUnavailable
    ? ""
    : sources?.[SOURCE.OBS_STATUS]?.message ?? "";

  const [expPercent, nonExpPercent] = useMemo(() => {
    if (!elapsedTwilightHours || elapsedTwilightHours === 0) {
      return [0, 0];
    }
    const expHours = (totalExpTimeBetweenTwilights ?? 0) / 3600;
    // Calculate the percentage of on-sky exposure time relative to the
    // completed 12-degree twilight hours in the selected range.
    const expPercentage = Math.round((expHours / elapsedTwilightHours) * 100);
    const nonExpPercentage = 100 - expPercentage;
    return [expPercentage, nonExpPercentage];
  }, [elapsedTwilightHours, totalExpTimeBetweenTwilights]);

  const COLOR_GAPS = "#5eead4"; // teal-300
  const COLOR_OVERHEAD = "#14b8a6"; // teal-500
  const COLOR_GAPS_FILTER_CHANGE = "#0f766e"; // teal-700
  const COLOR_OVERHEAD_FILTER_CHANGE = "#134e4a"; // teal-900, matches CardHeader
  const COLOR_FAULT = "#dc2626";
  const COLOR_CLOSED_DOME = "#71717a";

  // redundant: added to stop Recharts from complaining about empty config
  const chartConfig = {
    gaps: {
      label: "Inter-Exposure time (same filter)",
      color: "hsl(200, 70%, 50%)",
    },
    gaps_filter_change: {
      label: "Inter-Exposure time (with filter change)",
      color: "hsl(40, 70%, 50%)",
    },
    fault: { label: "Fault", color: "hsl(0, 70%, 50%)" },
    domeClose: { label: "dome_close", color: "hsl(80, 70%, 50%)" },
  };

  const chartData = [
    {
      name: "Gaps",
      value: onSkyTimeAccounting?.sum_visit_gap_without_filter_change ?? 0.0,
      color: COLOR_GAPS,
      label: "Inter-exposure time (same filter)",
      unavailable: accountingUnavailable,
    },
    {
      name: "Overhead",
      value: onSkyTimeAccounting?.sum_overhead_without_filter_change ?? 0.0,
      color: COLOR_OVERHEAD,
      label: "Calculated overhead (slew and settle time, same filter)",
      unavailable: accountingUnavailable,
    },
    {
      name: "Gaps (Filter)",
      value: onSkyTimeAccounting?.sum_visit_gap_with_filter_change ?? 0.0,
      color: COLOR_GAPS_FILTER_CHANGE,
      label: "Inter-exposure time (filter change)",
      unavailable: accountingUnavailable,
    },
    {
      name: "Overhead (Filter)",
      value: onSkyTimeAccounting?.sum_overhead_with_filter_change ?? 0.0,
      color: COLOR_OVERHEAD_FILTER_CHANGE,
      label: "Calculated overhead (slew, settle and filter change time)",
      unavailable: accountingUnavailable,
    },
    {
      name: "Fault (calculated)",
      value: Math.max(calculatedFaultHours ?? 0, 0),
      color: COLOR_FAULT,
      label: "Calculated fault time",
      unavailable: faultUnavailable,
      unavailableMessage: faultUnavailableMessage,
    },
    {
      name: "Closed Dome",
      value: Math.max(closedDomeHours ?? 0, 0),
      color: COLOR_CLOSED_DOME,
      label: "Closed dome so far during the night",
      unavailable: !sources?.[SOURCE.DOME]?.ok,
    },
    {
      // Reserve space for diagonal bar labels.
      name: "",
      value: 0,
      color: "transparent",
      label: "",
    },
  ];

  const { startDayobs, endDayobs, telescope } = useSearch({
    from: "/time-accounting",
  });

  // Download each bar's duration, plus the time spent exposing. Unavailable
  // values are left blank rather than shown as 0.
  const handleDownload = () => {
    const duration = (hours, unavailable = false) =>
      unavailable ? "" : numberFormatter(hours, { nullReplacement: "" });
    const rows = [
      ...chartData
        .filter((entry) => entry.name)
        .map((entry) => ({
          type: entry.name,
          duration: duration(entry.value, entry.unavailable),
        })),
      {
        type: "Exposing",
        duration: duration(
          totalExpTimeBetweenTwilights == null
            ? null
            : totalExpTimeBetweenTwilights / 3600,
        ),
      },
    ];
    return {
      content: toCsv(rows, [
        { key: "type", header: "Type" },
        { key: "duration", header: "Duration (hours)" },
      ]),
      filename: buildDownloadFilename(
        "exposure-time-accounting",
        { telescope, startDayobs, endDayobs },
        "csv",
      ),
      mimeType: "text/csv",
    };
  };

  return (
    <AppletCard
      title="Exposure Time Accounting"
      open={cardVisible}
      loading={loading}
      sources={sources}
      required={required}
      readyClassName="h-[320px]"
      collapseNoData
      badgeAriaLabel="Exposure Time Accounting data availability warning"
      skeleton={
        <div className="flex-grow grid grid-cols-3 w-full h-full gap-2">
          <Skeleton className="col-span-1 h-full min-h-[180px] bg-stone-900" />
          <Skeleton className="col-span-2 h-full min-h-[180px] bg-stone-900" />
        </div>
      }
      actions={
        <>
          <DownloadButton
            onDownload={handleDownload}
            disabled={state !== "ready"}
          />
          <Popover>
            <PopoverTrigger
              className="min-w-4 cursor-pointer"
              aria-label="Exposure time accounting information"
            >
              <img src={InfoIcon} />
            </PopoverTrigger>
            <PopoverContent className="bg-black text-white text-sm border-yellow-700 w-[400px]">
              <p>Breakdown of observable time during selected dayobs range.</p>

              <p>
                <strong>Observable Time:</strong> Completed time between
                nautical twilights
              </p>

              <p>
                <strong>Exposures:</strong> Total exposure time
              </p>

              <p>
                <strong>Not Exposures:</strong> Observable time - Exposure Time
              </p>
              <div>
                <ul className="p-2 list-inside list-disc">
                  <li>
                    <strong>Gaps:</strong> Inter-exposure time between exposures
                    (includes readout & slew)
                  </li>
                  <li>
                    <strong>Gaps (Filter):</strong> Inter-exposure time with
                    filter change
                  </li>
                  <li>
                    <strong>Overhead:</strong> Estimated slew and settle time,
                    plus up to 2 minutes of additional overhead per visit.
                  </li>
                  <li>
                    <strong>Overhead (Filter):</strong> Estimated slew, settle
                    and filter change time plus up to 2 minutes of additional
                    overhead per visit.
                  </li>
                  <li>
                    <strong>Calculated Fault:</strong> Calculated fault loss{" "}
                    <br />
                    (Observable time - exposure time - overhead time - time loss
                    to weather)
                  </li>
                  <li>
                    <strong>Closed Dome:</strong> Time where the dome was closed
                    during the night so far(from ~50%{" "}
                    <code>positionActual</code> shutter values)
                  </li>
                </ul>
              </div>
            </PopoverContent>
          </Popover>

          {/* Button to toggle card visibility */}
          <Button
            onClick={() => setCardVisible((prev) => !prev)}
            className="bg-stone-300 text-teal-900 font-sm h-6 rounded-md px-2 shadow-[3px_3px_3px_0px_#0d9488] cursor-pointer hover:bg-stone-200 hover:shadow-[4px_4px_8px_0px_#0d9488] transition-all duration-200"
          >
            {cardVisible ? "Hide Graph" : "Show Graph"}
          </Button>
        </>
      }
    >
      <ExposureTimeAccountingBody
        expPercent={expPercent}
        nonExpPercent={nonExpPercent}
        chartConfig={chartConfig}
        chartData={chartData}
      />
    </AppletCard>
  );
}

export default ExposureTimeAccountingApplet;
