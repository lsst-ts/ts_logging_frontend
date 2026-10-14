import { useMemo } from "react";

import {
  Dialog,
  DialogTrigger,
  DialogTitle,
  DialogDescription,
  DialogContent,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";

import { PLOT_DEFINITIONS } from "@/components/PLOT_DEFINITIONS";
import { prettyTitleFromKey } from "@/utils/utils";

/**
 * Dialog for choosing which plots from `PLOT_DEFINITIONS` are shown on the
 * Plots page. Fields with no values in `dataLogEntries` are disabled, and
 * are left out by "Select All".
 */
function PlotVisibilityPopover({
  dataLogEntries,
  visiblePlots,
  setVisiblePlots,
}) {
  // Detect which numeric fields have all-null data
  // so their checkboxes can be disabled.
  const fieldStatus = useMemo(() => {
    if (!dataLogEntries || dataLogEntries.length === 0) return {};
    return Object.fromEntries(
      PLOT_DEFINITIONS.map(({ key }) => {
        const hasValue = dataLogEntries.some(
          (row) => row[key] !== null && row[key] !== undefined,
        );
        return [key, hasValue];
      }),
    );
  }, [dataLogEntries]);

  // Handlers for popover actions
  const handleSelectAll = () => {
    setVisiblePlots(
      PLOT_DEFINITIONS.map((p) => p.key).filter((key) => fieldStatus[key]),
    );
  };
  const handleDeselectAll = () => {
    setVisiblePlots([]);
  };
  const togglePlot = (key, checked) => {
    setVisiblePlots((prev) =>
      checked ? [...prev, key] : prev.filter((k) => k !== key),
    );
  };

  return (
    <div className="flex flex-row justify-between gap-8 text-white">
      <Dialog>
        <DialogTrigger asChild>
          <button
            className="text-sm btn bg-white text-black w-40 h-10 font-light rounded-md shadow-[4px_4px_4px_0px_#3CAE3F] 
                        flex justify-center items-center py-2 px-4 cursor-pointer
                        hover:shadow-[6px_6px_8px_0px_#3CAE3F] hover:scale-[1.02] hover:bg-white transition-all duration-200"
          >
            Show / Hide Plots
          </button>
        </DialogTrigger>
        <DialogContent className="!max-w-[600px]">
          <DialogTitle className="text-lg font-thin mb-4 sr-only">
            Plot Visibility Settings
          </DialogTitle>
          <DialogDescription className="sr-only">
            Check boxes to show or hide plots in the timeline. Plots with no
            data are disabled.
          </DialogDescription>
          <div className="flex justify-between mb-2">
            <button
              onClick={handleSelectAll}
              className="text-xs text-blue-600 hover:underline cursor-pointer"
            >
              Select All
            </button>
            <button
              onClick={handleDeselectAll}
              className="text-xs text-red-600 hover:underline mr-5 cursor-pointer"
            >
              Deselect All
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 max-h-[400px] overflow-y-auto pr-5">
            {[...PLOT_DEFINITIONS]
              .sort((a, b) => {
                const titleA = a.title || prettyTitleFromKey(a.key);
                const titleB = b.title || prettyTitleFromKey(b.key);
                return titleA.localeCompare(titleB);
              })
              .map(({ key, title }) => (
                <div
                  key={key}
                  className="flex items-center space-x-2 opacity-100"
                >
                  <Checkbox
                    id={`plot-selected-${key}`}
                    checked={visiblePlots.includes(key)}
                    onCheckedChange={(checked) => togglePlot(key, !!checked)}
                    disabled={!fieldStatus[key]}
                    className="cursor-pointer"
                  />
                  <label
                    htmlFor={`plot-selected-${key}`}
                    className={`text-sm ${
                      !fieldStatus[key] ? "text-gray-400 italic" : ""
                    }`}
                  >
                    {title || prettyTitleFromKey(key)}
                    {!fieldStatus[key] && " (null)"}
                  </label>
                </div>
              ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default PlotVisibilityPopover;
