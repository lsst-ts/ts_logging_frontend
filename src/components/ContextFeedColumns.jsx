import React from "react";
import yaml from "js-yaml";
import ContextFeedToDataLogLink from "@/components/ContextFeedToDataLogLink.jsx";
import { formatContextFeedExposureId } from "@/utils/utils";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { createColumnHelper } from "@tanstack/react-table";
import { toEpochMicros, formatTimestamp } from "@/utils/timeUtils";
import { formatCellValue } from "@/utils/utils";
import { matchValueOrInList } from "@/components/DataTable/tableUtils";
import { CATEGORY_INDEX_INFO } from "@/constants/CONTEXT_FEED_DEFINITIONS";

import CopyIcon from "../assets/CopyIcon.svg";
import FullScreenIcon from "../assets/FullScreenIcon.svg";

import { isoToTAI } from "@/utils/timeUtils";

const columnHelper = createColumnHelper();

// used for renderNameCell
const EVENT_TELESCOPE_MAP = {
  "Simonyi Exposure": "Simonyi",
  "AuxTel Exposure": "AuxTel",
};

// Handles Zephyr/Jira links on BLOCK names and plain text.
function renderNameCell(info) {
  const value = info.getValue();
  if (!value) return null;

  const row = info.row.original;

  // Lookup telescope name if it's an Exposure
  const telescope = EVENT_TELESCOPE_MAP[row?.event_type];

  if (telescope) {
    const dataLogExposureId = formatContextFeedExposureId(value);

    // Use isoToTAI from timeUtils to convert UTC ISO string of the exposure
    //    start time to TAI DateTime, then convert to epoch ms
    const taiDateTime = row.time ? isoToTAI(row.time) : null;
    const taiMillis = taiDateTime?.isValid ? taiDateTime.toMillis() : null;

    return (
      <ContextFeedToDataLogLink
        exposureId={dataLogExposureId}
        dayObs={row.event_dayobs}
        obsStartTime={taiMillis}
        exposureName={value}
        telescope={telescope}
      />
    );
  }

  // Get BLOCK lookup
  const blockMap = info.table.options.meta?.blockLookup;
  const block = blockMap?.[value];

  // If available, display BLOCK names as Zephyr/Jira links
  if (block) {
    return (
      <a
        href={block.url}
        target="_blank"
        rel="noopener noreferrer"
        className="text-sky-500 underline hover:text-sky-300"
      >
        {formatCellValue(value)}
      </a>
    );
  }

  // Otherwise, render plain string
  return formatCellValue(value);
}

// Links to scheduler config files are passed as html. Parse such a
// description into its url and display text lines; returns null for any
// other description, or if parsing fails.
function parseDescriptionLink(description) {
  if (!description.startsWith("<a href")) return null;

  // Create a temporary element to store link in
  // so that we can strip out the url and display text.
  try {
    const tempDiv = document.createElement("div");
    tempDiv.innerHTML = description;

    const aTag = tempDiv.querySelector("a");
    if (!aTag) return null;

    // Display text usually includes <br>
    // so we split lines here to preserve break.
    return {
      href: aTag.getAttribute("href"),
      lines: aTag.innerHTML.split(/<br\s*\/?>/i),
    };
  } catch (err) {
    // Parsing failed, fallback to raw string.
    console.error("Failed to parse link in description:", err);
    return null;
  }
}

// Handles links (<a> tags → styled link), plain text descriptions, and
// expandable tracebacks (with copy/fullscreen).
// Expansion tracked in `expandedRows` and toggled on click.
function renderDescriptionCell(info) {
  const description = info.getValue();
  if (!description) return null;

  const rowId = info.row.id;
  const isTraceback = info.column.columnDef.meta?.isExpandable?.(
    info.row.original,
  );
  const { expandedRows, toggleExpandedRows, collapseTracebacks } =
    info.table.options.meta;
  const expanded = expandedRows[rowId]?.description ?? !collapseTracebacks;

  const link = parseDescriptionLink(description);
  if (link) {
    return (
      <div className="p-2 rounded">
        <a
          href={link.href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sky-500 underline hover:text-sky-300"
        >
          {/* Iterate over the link text lines */}
          {link.lines.map((line, idx) => (
            <React.Fragment key={idx}>
              {line}
              {idx < link.lines.length - 1 && <br />}
            </React.Fragment>
          ))}
        </a>
      </div>
    );
  }

  if (!isTraceback) return formatCellValue(description);

  // Detect consecutive spaces and move to new line
  const displayDescr = expanded
    ? description.replace(/( {2,})/g, "\n$1")
    : description;

  // Handler for copy-to-clipboard button
  const handleCopy = (e) => {
    // Don’t trigger expand/collapse of entire cell
    e.stopPropagation();
    navigator.clipboard.writeText(description).catch((err) => {
      console.error("Copy failed:", err);
    });
  };

  return (
    <div className="relative">
      <pre
        className="whitespace-pre-wrap text-xs text-white bg-stone-900 p-2 rounded cursor-pointer border border-transparent [tr[data-selected=true]_&]:border-stone-800"
        onClick={(e) => {
          e.stopPropagation();
          if (window.getSelection().toString().length === 0) {
            toggleExpandedRows(rowId, "description");
          }
        }}
      >
        {!expanded ? (
          // Collapsed: intro line of traceback, expandable upon click
          <>Traceback (most recent call last): ...</>
        ) : (
          // Expanded: display full traceback
          <>{displayDescr}</>
        )}
      </pre>

      {expanded && (
        // Expanded: Copy + Fullscreen buttons in top-right of cell
        <div className="absolute top-1 right-1 p-1 flex flex-row gap-2">
          {/* Open Traceback in Full Screen button */}
          <Dialog>
            <DialogTrigger asChild>
              <button
                className="text-stone-400 hover:text-white hover:bg-stone-700 rounded cursor-pointer"
                // Don’t trigger expand/collapse of entire cell
                onClick={(e) => {
                  e.stopPropagation();
                }}
              >
                <img src={FullScreenIcon} width="20" />
              </button>
            </DialogTrigger>
            <DialogContent className="!w-[95vw] !max-w-[810px] !max-h-screen bg-stone-800/90 text-stone-100 border border-stone-900 p-4">
              <DialogHeader>
                <DialogTitle className="text-s text-stone-100 mb-2">
                  <span
                    className="px-2 py-1 rounded-md border bg-stone-900"
                    style={{
                      borderColor:
                        CATEGORY_INDEX_INFO[info.row.original.category_index]
                          ?.color,
                      color:
                        CATEGORY_INDEX_INFO[info.row.original.category_index]
                          ?.color,
                    }}
                  >
                    {info.row.original.event_type}
                  </span>
                  {" - Script SAL Index "} {info.row.original.script_salIndex}
                </DialogTitle>
                <DialogDescription className="text-stone-400">
                  {info.row.original.name} @{" "}
                  {formatTimestamp(info.row.original.time)}
                </DialogDescription>
              </DialogHeader>
              {/* Display the traceback with copy button in top-right */}
              <div className="relative">
                {/* Traceback */}
                <pre className="whitespace-pre-wrap text-xs text-stone-100 bg-stone-900 p-4 rounded overflow-y-auto max-h-[80vh]">
                  {displayDescr}
                </pre>
                {/* Copy button */}
                <div className="absolute top-1 right-1 p-1 flex flex-row gap-2">
                  <button
                    onClick={handleCopy}
                    className="text-stone-400 hover:text-white hover:bg-stone-700 rounded cursor-pointer"
                  >
                    <img src={CopyIcon} width="30" />
                  </button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
          {/* Copy-to-clipboard button */}
          <button
            onClick={handleCopy}
            className="text-stone-400 hover:text-white hover:bg-stone-700 rounded cursor-pointer"
          >
            <img src={CopyIcon} width="20" />
          </button>
        </div>
      )}
    </div>
  );
}

// Handles empty/null (→ null), plain non-YAML strings, and expandable YAML
// (collapsed = first line, expanded = full formatted + copy-to-clipboard).
// Expansion tracked in `expandedRows` and toggled on click.
function renderConfigCell(info) {
  const config = info.getValue();
  if (!config) return null;

  const rowId = info.row.id;
  const { expandedRows, collapseYaml, toggleExpandedRows } =
    info.table.options.meta;
  const expanded = expandedRows[rowId]?.config ?? !collapseYaml;

  // Determine if YAML
  const mightBeYaml = info.column.columnDef.meta?.isExpandable?.(
    info.row.original,
  );

  if (!mightBeYaml) return formatCellValue(config);

  // Apply YAML formatting if possible
  let formattedConfig = config;
  try {
    formattedConfig = yaml.dump(yaml.load(config), { flowLevel: -1 });
  } catch (err) {
    // Errors caught here aren't necessarily due to the parsing
    // failing. ts-yaml will also raise an error if the yaml
    // itself has a problem (e.g. duplicate keys).
    // If parsing does fail, we'll fallback to raw string.
    console.error("Problem with parsing config yaml:", err);
  }

  // Get first line for collapsed display.
  // First split into lines to check line length in collapsed mode
  // for appending "..." if more than one line.
  const lines = formattedConfig
    .split("\n")
    .filter((line) => line.trim() !== "");
  const firstLine = lines[0] || "";

  // Handler for copy-to-clipboard button
  const handleCopy = (e) => {
    // Don’t trigger expand/collapse of entire cell
    e.stopPropagation();
    navigator.clipboard.writeText(formattedConfig).catch((err) => {
      console.error("Copy failed:", err);
    });
  };

  // Return collapsed/expanded cell
  return (
    <div className="relative">
      <pre
        className="whitespace-pre-wrap text-xs text-white bg-stone-900 p-2 rounded cursor-pointer border border-transparent [tr[data-selected=true]_&]:border-stone-800"
        onClick={(e) => {
          e.stopPropagation();
          if (window.getSelection().toString().length === 0) {
            toggleExpandedRows(rowId, "config");
          }
        }}
      >
        {!expanded ? (
          // Collapsed: first line of YAML, expandable upon click
          // "..." appended if more lines
          <>
            {firstLine}
            {lines.length > 1 && " ..."}
          </>
        ) : (
          // Expanded: YAML
          <>{formattedConfig}</>
        )}
      </pre>

      {expanded && (
        // Expanded: copy button in top-right of cell
        <button
          onClick={handleCopy}
          className="absolute top-1 right-1 p-0.5 text-stone-400 hover:text-white hover:bg-stone-700 rounded cursor-pointer"
        >
          <img src={CopyIcon} width="20" />
        </button>
      )}
    </div>
  );
}

export const defaultColumnVisibility = {
  category_index: false,
  event_type: true,
  current_task: false,
  event_date: false,
  event_dayobs: false,
  time: true,
  event_time_tai: false,
  event_time_chile: false,
  name: true,
  description: true,
  config: true,
  script_salIndex: true,
  finalStatus: true,
  timestampProcessStart: true,
  timestampConfigureStart: true,
  timestampConfigureEnd: true,
  timestampRunStart: true,
  timestampProcessEnd: true,
};

export const defaultColumnOrder = [
  "category_index",
  "event_type",
  "current_task",
  "event_date",
  "event_dayobs",
  "time",
  "event_time_tai",
  "event_time_chile",
  "name",
  "description",
  "config",
  "script_salIndex",
  "finalStatus",
  "timestampProcessStart",
  "timestampConfigureStart",
  "timestampConfigureEnd",
  "timestampRunStart",
  "timestampProcessEnd",
];

// Format the "Time" column's value, a Unix timestamp in microseconds.
function formatMicrosTimestamp(micros) {
  return formatTimestamp(micros ? Math.floor(micros / 1000) : null);
}

export const contextFeedColumns = [
  columnHelper.accessor("category_index", {
    header: "Category Index",
    cell: (info) => formatCellValue(info.getValue()),
    size: 150,
    minSize: 150,
    filterFn: matchValueOrInList,
    filterType: "string",
    meta: {
      tooltip: "Category Index.",
      align: "right",
    },
  }),
  columnHelper.accessor("event_type", {
    header: "Event Type",
    cell: (info) => {
      const color = info.row.original.event_color || "#ffffff";
      return (
        <span
          className="px-2 py-1 rounded-md border bg-stone-900 text-xs"
          style={{ borderColor: color, color: color }}
        >
          {formatCellValue(info.getValue())}
        </span>
      );
    },
    size: 200,
    minSize: 200,
    filterFn: matchValueOrInList,
    filterType: "string",
    meta: {
      tooltip: "Data type displayed in the row (derived from Category Index).",
      urlParam: "event_type",
      preserveEmptyFilter: true,
    },
  }),
  columnHelper.accessor("current_task", {
    header: "Current Task",
    cell: (info) => formatCellValue(info.getValue()),
    size: 200,
    minSize: 200,
    filterFn: matchValueOrInList,
    filterType: "string",
    meta: {
      tooltip: "BLOCK or FBS configuration.",
    },
  }),
  columnHelper.accessor("event_date", {
    header: "Date",
    cell: (info) => info.getValue(),
    size: 120,
    minSize: 100,
    filterFn: matchValueOrInList,
    filterType: "string",
    meta: {
      tooltip: "Date of event.",
      downloadValue: (value) => value,
    },
  }),
  columnHelper.accessor("event_dayobs", {
    header: "Dayobs",
    cell: (info) => info.getValue(),
    size: 120,
    minSize: 100,
    filterFn: matchValueOrInList,
    filterType: "string",
    meta: {
      tooltip: "Dayobs of event.",
      downloadValue: (value) => value,
    },
  }),
  columnHelper.accessor(
    (row) => {
      if (!row.time) return null;
      const ms = new Date(row.time).getTime();
      return toEpochMicros(ms, row.time);
    },
    {
      id: "time",
      header: "Time (UTC)",
      cell: (info) => formatMicrosTimestamp(info.getValue()),
      size: 220,
      minSize: 220,
      filterType: "number-range",
      meta: {
        tooltip: "Time (UTC) associated with event.",
        selectedKey: true,
        downloadValue: (value) => formatMicrosTimestamp(value),
      },
    },
  ),
  columnHelper.accessor("event_time_tai", {
    header: "Time (TAI)",
    cell: (info) => formatTimestamp(info.getValue()),
    size: 220,
    minSize: 220,
    filterType: "number-range",
    meta: {
      tooltip: "Time (TAI) associated with event.",
      downloadValue: (value) => formatTimestamp(value),
    },
  }),
  columnHelper.accessor("event_time_chile", {
    header: "Time (Chile)",
    cell: (info) => formatTimestamp(info.getValue(), "America/Santiago"),
    size: 220,
    minSize: 220,
    filterType: "number-range",
    meta: {
      tooltip: "Time (Chile) associated with event.",
      downloadValue: (value) => formatTimestamp(value, "America/Santiago"),
    },
  }),
  columnHelper.accessor("name", {
    header: "Name",
    size: 300,
    minSize: 300,
    filterFn: matchValueOrInList,
    filterType: "string",
    meta: {
      tooltip: "Name of event and link to details (if available).",
      downloadValue: (value) => (value ? formatCellValue(value) : ""),
    },
    cell: renderNameCell,
  }),
  columnHelper.accessor("description", {
    header: "Description",
    size: 400,
    minSize: 400,
    filterFn: matchValueOrInList,
    filterType: "string",
    meta: {
      tooltip: "Description of event or expandable error traceback.",
      isExpandable: (row) => row.finalStatus === "Traceback",
      downloadValue: (value) => {
        if (!value) return "";
        const link = parseDescriptionLink(value);
        return link ? link.lines.join("\n") : formatCellValue(value);
      },
    },
    cell: renderDescriptionCell,
  }),
  columnHelper.accessor("config", {
    header: "Config",
    size: 350,
    minSize: 350,
    filterFn: matchValueOrInList,
    filterType: "string",
    meta: {
      tooltip: "Configurations, including expandable YAML.",
      isExpandable: (row) => {
        const { script_salIndex, category_index, config } = row;
        return (
          script_salIndex > 0 &&
          [1, 2, 3].includes(category_index) &&
          typeof config === "string" &&
          !config.startsWith("Traceback") &&
          config.length > 0
        );
      },
      downloadValue: (value) => (value ? formatCellValue(value) : ""),
    },
    cell: renderConfigCell,
  }),
  columnHelper.accessor("script_salIndex", {
    header: "Script SAL Index",
    cell: (info) => formatCellValue(info.getValue()),
    size: 150,
    minSize: 150,
    filterFn: matchValueOrInList,
    filterType: "string",
    meta: {
      tooltip: "Script SAL Index.",
      align: "right",
    },
  }),
  columnHelper.accessor("finalStatus", {
    header: "Final Status",
    cell: (info) => formatCellValue(info.getValue()),
    size: 150,
    minSize: 150,
    filterFn: matchValueOrInList,
    filterType: "string",
    meta: {
      tooltip: "Final Status.",
    },
  }),
  columnHelper.accessor("timestampProcessStart", {
    header: "Process Start Time (UTC)",
    cell: (info) => formatTimestamp(info.getValue()),
    size: 220,
    minSize: 220,
    filterType: "number-range",
    meta: {
      tooltip: "Timestamp at start of process.",
      downloadValue: (value) => formatTimestamp(value),
    },
  }),
  columnHelper.accessor("timestampConfigureStart", {
    header: "Configuration Start Time (UTC)",
    cell: (info) => formatTimestamp(info.getValue()),
    size: 240,
    minSize: 240,
    filterType: "number-range",
    meta: {
      tooltip: "Timestamp at start of configuration.",
      downloadValue: (value) => formatTimestamp(value),
    },
  }),
  columnHelper.accessor("timestampConfigureEnd", {
    header: "Configuration End Time (UTC)",
    cell: (info) => formatTimestamp(info.getValue()),
    size: 240,
    minSize: 240,
    filterType: "number-range",
    meta: {
      tooltip: "Timestamp at end of configuration.",
      downloadValue: (value) => formatTimestamp(value),
    },
  }),
  columnHelper.accessor("timestampRunStart", {
    header: "Run Start Time (UTC)",
    cell: (info) => formatTimestamp(info.getValue()),
    size: 220,
    minSize: 220,
    filterType: "number-range",
    meta: {
      tooltip: "Timestamp at start of run.",
      downloadValue: (value) => formatTimestamp(value),
    },
  }),
  columnHelper.accessor("timestampProcessEnd", {
    header: "Process End Time (UTC)",
    cell: (info) => formatTimestamp(info.getValue()),
    size: 220,
    minSize: 220,
    filterType: "number-range",
    meta: {
      tooltip: "Timestamp at end of process.",
      downloadValue: (value) => formatTimestamp(value),
    },
  }),
];
