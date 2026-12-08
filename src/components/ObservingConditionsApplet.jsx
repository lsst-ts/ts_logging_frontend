import React, {
  useMemo,
  useRef,
  useState,
  useCallback,
  useEffect,
} from "react";
import { useSearch } from "@tanstack/react-router";
import AppletCard, { useAppletState } from "@/components/AppletCard";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover";
import DownloadButton from "@/components/DownloadButton";
import InfoIcon from "../assets/InfoIcon.svg";
import { ChartContainer, ChartTooltip, ChartLegend } from "./ui/chart";
import {
  ComposedChart,
  CartesianGrid,
  XAxis,
  YAxis,
  Scatter,
  Line,
  ReferenceLine,
  ReferenceArea,
  Text,
} from "recharts";
import { DateTime } from "luxon";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ObservingConditionsAppletDot,
  CircleShape,
  XShape,
  TriangleShape,
  FlippedTriangleShape,
  SquareShape,
  StarShape,
  AsteriskShape,
} from "./plotDotShapes";
import { BAND_COLORS } from "@/components/PLOT_DEFINITIONS";
import { useDOMClickDrag } from "@/hooks/useDOMClickDrag";
import { ContextMenuWrapper } from "@/components/ContextMenuWrapper";
import { RotateCcw } from "lucide-react";
import { calculateZoom } from "@/utils/plotUtils";
import { isScientificNightlyDigest } from "@/utils/appConfig";
import {
  EXPOSURE_KEY_COLUMNS,
  buildDownloadFilename,
  toCsv,
} from "@/utils/downloadUtils";
import {
  ISO_DATETIME_FORMAT,
  millisToDateTime,
  millisToHHmm,
  isoToUTC,
  utcDateTimeStrToTAIMillis,
  TAI_OFFSET_SECONDS,
} from "@/utils/timeUtils";

import {
  DEFAULT_PIXEL_SCALE_MEDIAN,
  PSF_SIGMA_FACTOR,
  getContextFeedUrl,
  TELESCOPE_PREFIXES,
} from "@/utils/utils";

// Constants for gap detection
const GAP_THRESHOLD = 5 * 60 * 1000;

// Opacity applied to dimmed zero-point bands/dots (exposure breakdown applet bar hover or legend hover)
const DIMMED_OPACITY_ZP = 0.02;
// Opacity applied to dimmed seeing dots (exposure breakdown applet bar hover or legend hover)
const DIMMED_OPACITY_SEEING = 0.06;

const BANDS = ["u", "g", "r", "i", "z", "y"];

const CustomTooltip = ({ active, payload, label, xDomain, onPointChange }) => {
  const dataKeyTitles = {
    psf_median: "PSF FWHM",
    zero_point_median: "Zero Point Median",
  };

  // Sync the active hover-popup point payload so right-click navigation uses the displayed point
  useEffect(() => {
    if (!onPointChange) return;
    if (
      !active ||
      !payload ||
      !payload.length ||
      (xDomain && (label < xDomain[0] || label > xDomain[1]))
    ) {
      onPointChange(null);
      return;
    }
    onPointChange(payload[0]?.payload ?? null);
  }, [active, payload, label, xDomain, onPointChange]);

  if (!active || !payload || !payload.length) return null;

  // Hide tooltip if data point is outside the visible X axis domain
  if (xDomain && (label < xDomain[0] || label > xDomain[1])) return null;

  const tooltipData = [];
  const seenKeys = new Set(); // Only add one entry for zero_point_median, showing its value and band
  payload.forEach(({ dataKey, value, color }) => {
    if (
      value !== null &&
      value !== undefined &&
      dataKeyTitles[dataKey] &&
      !seenKeys.has(dataKey)
    ) {
      tooltipData.push({
        name: dataKeyTitles[dataKey],
        value: typeof value === "number" ? value.toFixed(2) : value,
        color,
      });
      seenKeys.add(dataKey);
    }
  });

  if (!tooltipData.length) return null;

  // Add other information from the payload
  const staticFields = [
    { key: "band", name: "Band" },
    { key: "exposure_id", name: "Exposure ID" },
    { key: "seq_num", name: "Seq Num" },
    { key: "science_program", name: "Science Program" },
    { key: "observation_reason", name: "Observation Reason" },
  ];

  staticFields.forEach(({ key, name }) => {
    tooltipData.push({
      name,
      value: payload[0].payload[key] ?? "N/A",
      color: "#ffffff",
    });
  });

  return (
    <div className="bg-white text-xs p-2 border border-white rounded text-black font-light mb-1">
      <p>
        Obs Start:{" "}
        <span className="font-bold">
          {millisToDateTime(label).toFormat(ISO_DATETIME_FORMAT)}
        </span>
      </p>
      {tooltipData.map((item, index) => (
        <p key={index}>
          {item.name}: <span className="font-bold">{item.value}</span>
        </p>
      ))}
    </div>
  );
};

// Custom legend to display band colors and shapes
const renderCustomLegend = (props) => (
  <div className="w-24 h-fit flex-shrink-0">
    <div className="flex flex-wrap gap-1 pl-2 pr-4 py-2 bg-black shadow-[4px_4px_4px_0px_#c27aff] border text-white text-xxs justify-start ">
      <div className="flex items-center ml-0.5 gap-2">
        <svg width="6" height="20" className="mr-2">
          <line
            x1="6"
            y1="0"
            x2="6"
            y2="20"
            stroke="#3eb7ff"
            strokeWidth="2"
            strokeDasharray="3 2"
          />
        </svg>
        <span>twilight</span>
      </div>
      <div className="flex items-center gap-2">
        <span className="inline-block w-3 h-5 ml-1 mr-2 bg-teal-800 bg-opacity-90 border border-teal-900" />
        inter-exposure &gt; 5mins
      </div>

      <div className="flex items-center gap-2">
        <svg width="16" height="16">
          <g>
            <XShape cx={8} cy={8} fill="#fff" />
          </g>
        </svg>
        <span>seeing</span>
      </div>

      <div className="w-full text-white mt-2 ml-2 text-xxs">zero points</div>
      <div className="p-1 pr-1 ml-1 border border-white grid grid-cols-2">
        <div
          className="flex flex-row items-center gap-1 pr-1"
          onMouseEnter={() => props.onMouseEnter({ dataKey: "u" })}
          onMouseLeave={() => props.onMouseLeave({ dataKey: "u" })}
        >
          <svg width="16" height="16">
            <CircleShape cx={8} cy={8} fill={BAND_COLORS.u} r={2} />
          </svg>
          <span>u</span>
        </div>
        <div
          className="flex items-center gap-1 pr-1"
          onMouseEnter={() => props.onMouseEnter({ dataKey: "g" })}
          onMouseLeave={() => props.onMouseLeave({ dataKey: "g" })}
        >
          <svg width="16" height="16">
            <TriangleShape cx={8} cy={8} fill={BAND_COLORS.g} r={2} />
          </svg>
          <span>g</span>
        </div>
        <div
          className="flex items-center gap-1 pr-1"
          onMouseEnter={() => props.onMouseEnter({ dataKey: "r" })}
          onMouseLeave={() => props.onMouseLeave({ dataKey: "r" })}
        >
          <svg width="16" height="16">
            <FlippedTriangleShape cx={8} cy={8} fill={BAND_COLORS.r} r={2} />
          </svg>
          <span>r</span>
        </div>

        <div
          className="flex items-center gap-1 pr-1"
          onMouseEnter={() => props.onMouseEnter({ dataKey: "i" })}
          onMouseLeave={() => props.onMouseLeave({ dataKey: "i" })}
        >
          <svg width="16" height="16">
            <SquareShape cx={8} cy={8} fill={BAND_COLORS.i} r={2} />
          </svg>
          <span>i</span>
        </div>
        <div
          className="flex items-center gap-1 pr-1"
          onMouseEnter={() => props.onMouseEnter({ dataKey: "z" })}
          onMouseLeave={() => props.onMouseLeave({ dataKey: "z" })}
        >
          <svg width="16" height="16">
            <StarShape cx={8} cy={8} fill={BAND_COLORS.z} r={2} />
          </svg>
          <span>z</span>
        </div>
        <div
          className="flex items-center gap-1 pr-1"
          onMouseEnter={() => props.onMouseEnter({ dataKey: "y" })}
          onMouseLeave={() => props.onMouseLeave({ dataKey: "y" })}
        >
          <svg width="16" height="16">
            <AsteriskShape cx={8} cy={8} fill={BAND_COLORS.y} r={2} />
          </svg>
          <span>y</span>
        </div>
      </div>
    </div>
  </div>
);

// Wrap the message within the plot.
function NoDataMessage({ viewBox, value }) {
  const vb = viewBox ?? { x: 0, y: 0, width: 300, height: 120 };
  return (
    <Text
      aria-label={value}
      x={vb.x + vb.width / 2}
      y={vb.y + vb.height / 2}
      width={Math.max(vb.width - 40, 60)}
      textAnchor="middle"
      verticalAnchor="middle"
      fill="#a8a29e"
      fontSize={14}
      fontWeight="lighter"
    >
      {value}
    </Text>
  );
}

/**
 * Render the observing conditions applet with charts of the site conditions
 * over the selected time range.
 *
 * @param {Object} props
 * @param {Object} props.exposureFields Exposure field data.
 * @param {Array} props.almanacInfo Almanac night metadata.
 * @param {[DateTime, DateTime]} props.fullTimeRange Visible time range for the charts.
 * @param {[DateTime, DateTime]} props.selectedTimeRange Currently selected time range.
 * @param {Function} props.setSelectedTimeRange Update the selected time range.
 * @param {Set|null} [props.hoveredExposureIds=null] Ids of hovered exposures, if any.
 */
function ObservingConditionsBody({
  exposureFields,
  almanacInfo,
  fullTimeRange,
  selectedTimeRange,
  setSelectedTimeRange,
  hoveredExposureIds = null,
}) {
  const displayState = useAppletState();

  // Track the point currently shown in the hover popup
  const [hoveredTooltipPoint, setHoveredTooltipPoint] = useState(null);
  // Lock the target point on right-click so moving to the menu doesn't change it
  const [contextMenuPoint, setContextMenuPoint] = useState(null);

  // Update hovered point state as the tooltip payload changes
  const handleTooltipPointChange = useCallback((point) => {
    setHoveredTooltipPoint(point);
  }, []);

  // Freeze the active tooltip point when opening the context menu
  const handleChartContextMenu = useCallback(() => {
    if (hoveredTooltipPoint) {
      setContextMenuPoint(hoveredTooltipPoint);
    }
  }, [hoveredTooltipPoint]);

  // Router and search params for context menu navigation
  const search = useSearch({ from: "/" });

  // Build ±5 min Context Feed URL on the hovered over point
  const contextFeedPointUrl = useMemo(() => {
    const point = contextMenuPoint ?? hoveredTooltipPoint;
    if (!point?.obs_start_dt || !point?.day_obs) return null;
    const telescope = point.exposure_name
      ? TELESCOPE_PREFIXES[point.exposure_name.slice(0, 2)] ?? ""
      : "";
    if (!telescope) return null;

    // need to convert the tai time to utc time for the link to the context feed
    const utcSelectedMillis = point.obs_start_dt - TAI_OFFSET_SECONDS * 1000;

    return getContextFeedUrl(telescope, point.day_obs, utcSelectedMillis, 600);
  }, [contextMenuPoint, hoveredTooltipPoint]);

  // Context menu items for navigation
  const contextMenuItems = [
    ...(isScientificNightlyDigest
      ? []
      : [
          // use the point-specific context-feed when it is available
          contextFeedPointUrl
            ? {
                label: "View Context Feed",
                onClick: () => {
                  window.location.assign(contextFeedPointUrl);
                },
              }
            : {
                label: "View Context Feed",
                to: "/context-feed",
                search,
              },
        ]),
    {
      label: "View Plots",
      to: "/plots",
      search,
    },
    {
      label: "View Data Log",
      to: "/data-log",
      search,
    },
  ];

  // Ref for chart to enable DOM manipulation
  const chartRef = useRef(null);

  // Y-axis zoom state (fraction-based: 0 = bottom, 1 = top of auto range)
  const [yMinFraction, setYMinFraction] = useState(0);
  const [yMaxFraction, setYMaxFraction] = useState(1);

  const [hoveredBand, setHoveredBand] = useState(null); // to track the hovered band
  // Convert selected time range to millis for ReferenceArea
  const selectedMinMillis = selectedTimeRange?.[0]?.toMillis();
  const selectedMaxMillis = selectedTimeRange?.[1]?.toMillis();

  const handleMouseEnter = (payload) => {
    setHoveredBand(payload.dataKey);
  };

  const handleMouseLeave = () => {
    setHoveredBand(null);
  };

  const data = useMemo(
    () =>
      // fallback to empty array if exposureFields is undefined
      (exposureFields ?? []).map((entry) => {
        // Convert obs_start to a DateTime object and then to milliseconds
        const obsStart = entry["obs_start"];
        let obs_start_dt = undefined;
        if (
          typeof obsStart === "string" &&
          DateTime.fromISO(obsStart).isValid
        ) {
          obs_start_dt = isoToUTC(obsStart).toMillis();
        }
        // calculate psf_median from psf_sigma_median and pixel_scale_median
        const psfSigma = entry["psf_sigma_median"];
        const pixelScale =
          entry["pixel_scale_median"] ?? DEFAULT_PIXEL_SCALE_MEDIAN;
        const psf_median = psfSigma
          ? psfSigma * PSF_SIGMA_FACTOR * pixelScale
          : null;
        return { ...entry, obs_start_dt, psf_median };
      }),
    [exposureFields],
  );

  // Filter out entries without obs_start_dt and sort by obs_start_dt
  // to ensure the data is in chronological order and omit crossing lines
  // between different nights/bands
  const isValidNumber = (value) =>
    typeof value === "number" && Number.isFinite(value);

  const chartData = useMemo(
    () =>
      // fallback to empty array if data is undefined
      (data ?? [])
        .filter((d) => isValidNumber(d.obs_start_dt) && d.can_see_sky)
        .sort((a, b) => a.obs_start_dt - b.obs_start_dt),
    [data],
  );

  const noDataMessage =
    displayState.state === "noData"
      ? displayState.message
      : chartData.length === 0
        ? "No on-sky exposures found in ConsDB."
        : "";

  // Calculate auto Y-axis domain for PSF FWHM (left axis) - rounded to nearest 0.1
  const psfAutoYDomain = useMemo(() => {
    const values = chartData
      .map((d) => d.psf_median)
      .filter((v) => typeof v === "number" && Number.isFinite(v));

    if (values.length === 0) return [0, 1];

    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min;
    const padding = range * 0.05; // 5% padding
    // Round down to nearest 0.1 for min, round up to nearest 0.1 for max
    const paddedMin = Math.floor((min - padding) * 10) / 10;
    const paddedMax = Math.ceil((max + padding) * 10) / 10;

    return [paddedMin, paddedMax];
  }, [chartData]);

  // Calculate auto Y-axis domain for Zero Points (right axis) - rounded to nearest 1
  const zeroPointAutoYDomain = useMemo(() => {
    const zeroPointVals = chartData
      .map((d) => d.zero_point_median)
      .filter((v) => typeof v === "number" && Number.isFinite(v));

    if (zeroPointVals.length === 0) return [20, 30]; // Default range
    const min = Math.min(...zeroPointVals);
    const max = Math.max(...zeroPointVals);
    const range = max - min;
    const padding = range * 0.05; // 5% padding
    // Round down to nearest 1 for min, round up to nearest 1 for max
    const paddedMin = Math.floor(min - padding);
    const paddedMax = Math.ceil(max + padding);

    return [paddedMin, paddedMax];
  }, [chartData]);

  // Calculate current Y-axis domains with zoom applied (fraction-based)
  const currentPsfYDomain = useMemo(() => {
    const [autoMin, autoMax] = psfAutoYDomain;
    const range = autoMax - autoMin;
    return [autoMin + yMinFraction * range, autoMin + yMaxFraction * range];
  }, [psfAutoYDomain, yMinFraction, yMaxFraction]);

  const currentZeroPointYDomain = useMemo(() => {
    const [autoMin, autoMax] = zeroPointAutoYDomain;
    const range = autoMax - autoMin;
    return [autoMin + yMinFraction * range, autoMin + yMaxFraction * range];
  }, [zeroPointAutoYDomain, yMinFraction, yMaxFraction]);

  // Retrieve twilight times from almanacInfo
  // and convert them to milliseconds.
  const twilightValues = useMemo(
    () =>
      // fallback to empty array if almanacInfo is undefined
      (almanacInfo ?? [])
        .map((dayobsAlm) => {
          const eve = utcDateTimeStrToTAIMillis(
            dayobsAlm.twilight_evening_12deg,
          );
          const mor = utcDateTimeStrToTAIMillis(
            dayobsAlm.twilight_morning_12deg,
          );
          return [eve, mor];
        })
        .flat(),
    [almanacInfo],
  );

  const { xMin, xMax, xTicks } = useMemo(() => {
    // Filter out invalid observing times
    const actualDataRange = chartData
      .map((d) => d.obs_start_dt)
      .filter(isValidNumber)
      // add twilight values to xVals to make sure they are included in the chart
      .concat(twilightValues.filter(isValidNumber));
    // Calculate min and max for x-axis data points
    const min = Math.min(...actualDataRange);
    const max = Math.max(...actualDataRange);

    // Now limit the selection (potentially) based off zoom/selection
    const xMin = Math.max(min, selectedMinMillis);
    const xMax = Math.min(max, selectedMaxMillis);

    // Generate evenly spaced ticks between xMin and xMax
    let xTicks = [];
    if (isValidNumber(xMin) && isValidNumber(xMax) && xMax > xMin) {
      const step = (xMax - xMin) / 9;
      for (let i = 0; i < 10; i++) {
        xTicks.push(Math.round(xMin + i * step));
      }
    }

    return { xMin, xMax, xTicks };
  }, [chartData, twilightValues, selectedMinMillis, selectedMaxMillis]);

  const psfTicks = useMemo(() => {
    const [min, max] = currentPsfYDomain;

    if (!isValidNumber(min) || !isValidNumber(max) || max <= min) return [1];

    // Pick a step that gives ~5 ticks even when zoomed in, and divides into 1
    const CANDIDATE_STEPS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1];
    const idealStep = (max - min) / 6; // 7 intervals = 5 ticks
    const step = CANDIDATE_STEPS.find((s) => s >= idealStep) ?? 1;

    // make min and max fall on the grid
    const gridMin = Math.floor(min / step) * step;
    const gridMax = Math.ceil(max / step) * step;

    const ticks = [];
    const totalSteps = Math.round((gridMax - gridMin) / step);
    for (let i = 0; i <= totalSteps; i++) {
      const tick = Math.round((gridMin + i * step) * 100) / 100;
      if (tick >= min && tick <= max) {
        ticks.push(tick);
      }
    }

    return ticks;
  }, [currentPsfYDomain]);

  // Calculate X domain clamped to actual data range
  const xDomain = useMemo(() => {
    // If we have valid data range, clamp to it
    if (isValidNumber(xMin) && isValidNumber(xMax) && xMax > xMin) {
      const padding = (xMax - xMin) * 0.025;
      return [
        Math.max(selectedMinMillis, xMin - padding),
        Math.min(selectedMaxMillis, xMax + padding),
      ];
    }

    // Otherwise use selected range as-is
    return [selectedMinMillis, selectedMaxMillis];
  }, [selectedMinMillis, selectedMaxMillis, xMin, xMax]);

  // Opacity for each band based on hovering state.
  // hoveredExposureIds (exposure breakdown applet bar hover) takes precedence
  // and dims bands with no matching exposures within the currently visible x range.
  // Otherwise, falls back to legend hover (dim non-hovered bands).
  const opacity = useMemo(() => {
    if (hoveredExposureIds !== null) {
      const visibleData = chartData.filter(
        (d) => d.obs_start_dt >= xDomain[0] && d.obs_start_dt <= xDomain[1],
      );
      return Object.fromEntries(
        BANDS.map((band) => [
          band,
          visibleData.some(
            (d) =>
              d.band === band && hoveredExposureIds.has(String(d.exposure_id)),
          )
            ? 1
            : DIMMED_OPACITY_ZP,
        ]),
      );
    }
    return Object.fromEntries(
      BANDS.map((band) => [
        band,
        hoveredBand && hoveredBand !== band ? DIMMED_OPACITY_ZP : 1,
      ]),
    );
  }, [hoveredBand, hoveredExposureIds, chartData, xDomain]);

  // Returns the opacity for a single dot.
  // When an exposure breakdown applet bar is hovered, matching exposures
  // are full opacity and non-matching are dimmed. Otherwise falls back
  // to band-level opacity (driven by legend hover).
  const dotOpacity = useCallback(
    (exposureId, bandOpacity) => {
      if (hoveredExposureIds !== null) {
        return hoveredExposureIds.has(String(exposureId))
          ? 1
          : DIMMED_OPACITY_ZP;
      }
      return bandOpacity;
    },
    [hoveredExposureIds],
  );

  // Click & Drag plot hooks
  const handleSelection = useCallback(
    (start, end, mouse) => {
      const zoomDirection = mouse.ctrlKeyHeld ? "out" : "in";

      // X-axis: Calculate zoom using generic calculateZoom function
      const fullTimeRangeMillis = [
        fullTimeRange[0].toMillis(),
        fullTimeRange[1].toMillis(),
      ];
      const [newMinMillis, newMaxMillis] = calculateZoom(
        [start.fractionX, end.fractionX],
        zoomDirection,
        xDomain,
        fullTimeRangeMillis,
        5 * 60 * 1000, // minimum 5 minutes
      );
      setSelectedTimeRange([
        millisToDateTime(Math.round(newMinMillis)),
        millisToDateTime(Math.round(newMaxMillis)),
      ]);

      // Y-axis: Only update if shift not held
      if (!mouse.shiftKeyHeld) {
        // Work directly in fraction space [0, 1]
        const [newMinFraction, newMaxFraction] = calculateZoom(
          [start.fractionY, end.fractionY],
          zoomDirection,
          [yMinFraction, yMaxFraction],
          [0, 1],
          0.05, // minimum 5% of auto Y range
        );

        setYMinFraction(newMinFraction);
        setYMaxFraction(newMaxFraction);
      }
    },
    [
      setSelectedTimeRange,
      setYMinFraction,
      setYMaxFraction,
      xDomain,
      yMinFraction,
      yMaxFraction,
      fullTimeRange,
    ],
  );

  const { mouseDown, mouseMove, mouseUp, mouseLeave, doubleClick } =
    useDOMClickDrag({
      callback: handleSelection,
      resetCallback: () => {
        setSelectedTimeRange(fullTimeRange);
        setYMinFraction(0);
        setYMaxFraction(1);
      },
      chartRef,
      enable2DSelection: true,
      showSnappedRect: false,
    });

  const chartConfig = {
    psf_median: { label: "PSF FWHM", color: "#ffffff" },
    zero_point_median: { label: "Zero Point Median", color: "#3b82f6" },
  };

  const groupedByDayobs = useMemo(
    () => Object.groupBy(chartData, (exp) => exp.day_obs),
    [chartData],
  );

  // Calculate observing gaps between exposures.
  // A gap is defined as a period longer than GAP_THRESHOLD (5 minutes).
  const gapAreas = useMemo(() => {
    const gaps = [];
    for (const all_exps of Object.values(groupedByDayobs)) {
      const exps = all_exps.filter(
        (d) =>
          isValidNumber(d.psf_median) && isValidNumber(d.zero_point_median),
      );
      for (let i = 0; i < exps.length - 1; i++) {
        const curr = exps[i].obs_start_dt;
        const next = exps[i + 1].obs_start_dt;
        const delta = next - curr;
        if (GAP_THRESHOLD < delta) {
          gaps.push({
            // Add in a little buffer gap around single exposures
            // that fall between two >5min gaps (to prevent the two "shutter closed"
            // periods on either side appearing as one continuous block)
            start: curr + 60000, // add 1 min buffer after the exposure
            end: next - 60000, // subtract 1 min buffer before the next exposure/dayobs end
          });
        }
      }
    }
    return gaps;
  }, [groupedByDayobs]);

  // Group data by dayobs to handle multiple nights.
  const groupedChartData = useMemo(() => {
    return Object.values(groupedByDayobs);
  }, [groupedByDayobs]);

  // Function to filter data by band and return data with
  // null values for other bands.
  // This is used to create separate lines for each band.
  const filterByBand = (data, band) => {
    return data.map((d) => {
      if (d.band !== band) {
        return { ...d, zero_point_median: null };
      }
      return d;
    });
  };
  // Function to add gaps for day time between dayobs.
  // This will insert a null entry at the start of each group/dayobs.
  // This is useful for visualizing the gaps between dayobs
  // and ensuring that the lines do not connect across nights.
  const dataWithNightGaps = (data, band) => {
    return data.flatMap((group, i) => {
      const filtered = filterByBand(group, band);
      if (i === 0) return filtered;

      return [{ obs_start_dt: null, zero_point_median: null }, ...filtered];
    });
  };

  // Like dataWithNightGaps, but additionally nulls out zero_point_median for
  // exposures not in hoveredExposureIds. Used to draw the full-opacity overlay
  // line that connects only matching dots when an exposure breakdown applet
  // bar is hovered.
  const filterByBandAndHover = (data, band) => {
    return dataWithNightGaps(data, band).map((d) => {
      if (d.zero_point_median === null) return d;
      if (!hoveredExposureIds.has(String(d.exposure_id))) {
        return { ...d, zero_point_median: null };
      }
      return d;
    });
  };

  return (
    <>
      {(yMinFraction !== 0 ||
        yMaxFraction !== 1 ||
        selectedMinMillis !== fullTimeRange?.[0]?.toMillis() ||
        selectedMaxMillis !== fullTimeRange?.[1]?.toMillis()) && (
        <button
          onClick={() => {
            setSelectedTimeRange(fullTimeRange);
            setYMinFraction(0);
            setYMaxFraction(1);
          }}
          className="absolute top-2 right-2 z-10 bg-stone-700 hover:bg-stone-600 text-white p-1.5 rounded opacity-80 hover:opacity-100 transition-opacity cursor-pointer"
          title="Reset zoom"
          aria-label="Reset zoom"
        >
          <RotateCcw size={16} />
        </button>
      )}
      <ContextMenuWrapper menuItems={contextMenuItems} className="h-full">
        <div
          className="h-full overflow-visible"
          onContextMenu={handleChartContextMenu}
          onMouseDown={(e) => {
            if (e.detail > 1) e.preventDefault();
          }}
        >
          <div className="flex-grow min-w-0 h-full select-none">
            <ChartContainer
              ref={chartRef}
              config={chartConfig}
              className="w-full h-full"
            >
              <ComposedChart
                data={
                  noDataMessage
                    ? [
                        { obs_start_dt: xDomain[0] },
                        { obs_start_dt: xDomain[1] },
                      ]
                    : undefined
                }
                onMouseDown={mouseDown}
                onMouseMove={mouseMove}
                onMouseUp={mouseUp}
                onMouseLeave={mouseLeave}
                onDoubleClick={doubleClick}
              >
                <CartesianGrid
                  strokeDasharray={!noDataMessage ? "3 3" : undefined}
                  stroke={!noDataMessage ? "#555" : undefined}
                />

                {noDataMessage && (
                  <ReferenceArea
                    xAxisId="0"
                    yAxisId="left"
                    x1={xDomain[0]}
                    x2={xDomain[1]}
                    strokeOpacity={0}
                    fillOpacity={0}
                    label={(props) => (
                      <NoDataMessage {...props} value={noDataMessage} />
                    )}
                  />
                )}

                <XAxis
                  data={chartData}
                  dataKey="obs_start_dt"
                  type="number"
                  domain={xDomain}
                  allowDataOverflow={true}
                  scale="time"
                  ticks={xTicks}
                  tickFormatter={millisToHHmm}
                  tick={{ fill: "white" }}
                  label={{
                    value: "Observation Start Time (TAI)",
                    position: "bottom",
                    fill: "white",
                    dy: -10,
                  }}
                />

                <YAxis
                  yAxisId="left"
                  tick={{ fill: "white" }}
                  domain={currentPsfYDomain}
                  ticks={psfTicks}
                  allowDataOverflow={true}
                  label={{
                    value: "PSF FWHM (arcsec)",
                    angle: -90,
                    position: "insideLeft",
                    fill: "white",
                    dx: 0,
                    dy: 40,
                  }}
                  width={50}
                />

                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tick={{ fill: "white" }}
                  domain={currentZeroPointYDomain}
                  allowDataOverflow={true}
                  tickFormatter={(tick) => Number(tick).toFixed(1)}
                  label={{
                    value: "Zero Points (mag)",
                    angle: 90,
                    position: "insideRight",
                    dx: -10,
                    dy: 30,
                    fill: "white",
                  }}
                  width={50}
                />

                {/* Clamp gaps to the viewport; Recharts otherwise culls them. */}
                {gapAreas
                  .filter(
                    (gap) => gap.start < xDomain[1] && gap.end > xDomain[0],
                  )
                  .map((gap, i) => (
                    <ReferenceArea
                      key={`gap-${i}`}
                      x1={Math.max(gap.start, xDomain[0])}
                      x2={Math.min(gap.end, xDomain[1])}
                      yAxisId="left"
                      strokeOpacity={0}
                      fill="#147570ff"
                      fillOpacity={0.4}
                    />
                  ))}

                {!noDataMessage &&
                  twilightValues.map((twi, i) =>
                    isValidNumber(twi) &&
                    xDomain[0] <= twi &&
                    twi <= xDomain[1] ? (
                      <ReferenceLine
                        key={`twilight-${i}-${twi}`}
                        x={twi}
                        stroke="#3eb7ff"
                        yAxisId="left"
                        strokeDasharray="5 5"
                      />
                    ) : null,
                  )}

                <ReferenceLine
                  yAxisId="left"
                  y={1}
                  stroke="#FFFFFF"
                  strokeOpacity={0.5}
                  strokeWidth={2}
                />
                <ChartTooltip
                  content={(props) => (
                    <CustomTooltip
                      {...props}
                      xDomain={xDomain}
                      onPointChange={handleTooltipPointChange}
                    />
                  )}
                  cursor={{ strokeDasharray: "3 3", stroke: "#ffffff" }}
                  allowEscapeViewBox={{ x: false, y: false }}
                  offset={20}
                  wrapperStyle={{ opacity: 0.9 }}
                  isAnimationActive={false}
                />

                {/* Dim base lines; hover overlays stay opaque. */}
                {BANDS.map((band) => (
                  <Line
                    key={`zero_point_median_${band}`}
                    name={`zero_point_median_${band}`}
                    yAxisId="right"
                    type="monotone"
                    dataKey="zero_point_median"
                    stroke={BAND_COLORS[band]}
                    strokeOpacity={
                      hoveredExposureIds !== null
                        ? DIMMED_OPACITY_ZP
                        : opacity[band]
                    }
                    dot={({ key, payload, ...restProps }) => (
                      <ObservingConditionsAppletDot
                        key={key}
                        {...restProps}
                        band={band}
                        r={2}
                        opacity={
                          hoveredExposureIds !== null
                            ? DIMMED_OPACITY_ZP
                            : dotOpacity(payload.exposure_id, opacity[band])
                        }
                      />
                    )}
                    activeDot={hoveredExposureIds !== null ? false : undefined}
                    data={dataWithNightGaps(groupedChartData, band)}
                    isAnimationActive={false}
                  />
                ))}

                {hoveredExposureIds !== null &&
                  BANDS.map((band) => (
                    <Line
                      key={`zero_point_median_${band}_overlay`}
                      name={`zero_point_median_${band}_overlay`}
                      yAxisId="right"
                      type="monotone"
                      dataKey="zero_point_median"
                      stroke={BAND_COLORS[band]}
                      strokeOpacity={1}
                      dot={({ key, ...restProps }) => (
                        <ObservingConditionsAppletDot
                          key={key}
                          {...restProps}
                          band={band}
                          r={2}
                          opacity={1}
                        />
                      )}
                      data={filterByBandAndHover(groupedChartData, band)}
                      isAnimationActive={false}
                    />
                  ))}

                <Scatter
                  name="psf_median"
                  dataKey="psf_median"
                  fill="white"
                  shape={({ key, payload, ...restProps }) => (
                    <ObservingConditionsAppletDot
                      key={key}
                      {...restProps}
                      color="#fff"
                      band="seeing"
                      opacity={
                        hoveredExposureIds !== null
                          ? hoveredExposureIds.has(String(payload.exposure_id))
                            ? 1
                            : DIMMED_OPACITY_SEEING
                          : hoveredBand && hoveredBand !== payload.band
                            ? DIMMED_OPACITY_SEEING
                            : 1
                      }
                    />
                  )}
                  yAxisId="left"
                  data={chartData}
                  isAnimationActive={false}
                />
                <ChartLegend
                  layout={"vertical"}
                  verticalAlign={"middle"}
                  align={"right"}
                  content={renderCustomLegend}
                  onMouseEnter={handleMouseEnter}
                  onMouseLeave={handleMouseLeave}
                />
              </ComposedChart>
            </ChartContainer>
          </div>
        </div>
      </ContextMenuWrapper>
    </>
  );
}

/** Shared card handles loading/errors; the body retains its empty plot shell. */
function ObservingConditionsApplet(props) {
  const {
    exposureFields,
    sources = {},
    required = [],
    exposuresLoading,
    almanacLoading,
  } = props;

  const search = useSearch({ from: "/" });

  const data = useMemo(
    () =>
      // fallback to empty array if exposureFields is undefined
      (exposureFields ?? []).map((entry) => {
        // Convert obs_start to a DateTime object and then to milliseconds
        const obsStart = entry["obs_start"];
        let obs_start_dt = undefined;
        if (
          typeof obsStart === "string" &&
          DateTime.fromISO(obsStart).isValid
        ) {
          obs_start_dt = isoToUTC(obsStart).toMillis();
        }
        // calculate psf_median from psf_sigma_median and pixel_scale_median
        const psfSigma = entry["psf_sigma_median"];
        const pixelScale =
          entry["pixel_scale_median"] ?? DEFAULT_PIXEL_SCALE_MEDIAN;
        const psf_median = psfSigma
          ? psfSigma * PSF_SIGMA_FACTOR * pixelScale
          : null;
        return { ...entry, obs_start_dt, psf_median };
      }),
    [exposureFields],
  );

  // Download the plotted values for every loaded exposure, ignoring the
  // selected time range.
  const handleDownload = () => ({
    content: toCsv(data, [
      ...EXPOSURE_KEY_COLUMNS,
      { key: "psf_median" },
      { key: "zero_point_median" },
      { key: "physical_filter" },
    ]),
    filename: buildDownloadFilename("observing-conditions", search, "csv"),
    mimeType: "text/csv",
  });

  return (
    <AppletCard
      title="Observing Conditions"
      sources={sources}
      required={required}
      loading={exposuresLoading || almanacLoading}
      skeleton={
        <div className="flex-grow">
          <Skeleton className="w-full h-full min-h-[180px] bg-stone-900" />
        </div>
      }
      actions={
        <>
          <DownloadButton
            onDownload={handleDownload}
            disabled={exposuresLoading || data.length === 0}
          />
          <Popover>
            <PopoverTrigger className="self-end min-w-4 cursor-pointer">
              <img src={InfoIcon} />
            </PopoverTrigger>
            <PopoverContent className="bg-black text-white text-sm border-yellow-700 w-[300px]">
              This chart visualizes Zero Point Median and PSF FWHM over the
              selected dayobs range. It uses the following data columns from
              ConsDB <code className="font-bold uppercase">exposure</code> and{" "}
              <code className="font-bold uppercase">visit1_quicklook</code>{" "}
              tables:
              <br />
              <br />
              <ul>
                <li>
                  -{" "}
                  <code className="font-bold uppercase">zero_point_median</code>{" "}
                  → for zero points, filtered by{" "}
                  <code className="font-bold uppercase">band</code>
                </li>
                <li>
                  -{" "}
                  <code className="font-bold uppercase">psf_sigma_median</code>{" "}
                  * 2.355 * [
                  <code className="font-bold uppercase">
                    pixel_scale_median
                  </code>{" "}
                  or 0.2] → to calculate seeing
                </li>
                <li>
                  - <code className="font-bold uppercase">obs_start</code> → for
                  time axis and detecting <strong>nighttime</strong> gaps (
                  <strong>where gap between exposures &gt; 5mins</strong>)
                </li>
              </ul>
              <br />
              Twilight periods (<strong>12 degree</strong>) are marked with blue
              dashed lines.
            </PopoverContent>
          </Popover>
        </>
      }
      readyClassName="h-[320px] relative"
      maintainHeight
    >
      <ObservingConditionsBody {...props} />
    </AppletCard>
  );
}

export default ObservingConditionsApplet;
