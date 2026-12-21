import { useSelection } from "@/hooks/use-selection";
import { fmtNum, fmtTime, fmtWindow } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useTelemetry } from "@/store/telemetry";

const DISCLAIMER =
  "Synthetic demo data. Not an official product of any manufacturer; thresholds are fictional.";

/**
 * 24px status bar along the bottom of the workspace, as in an IDE or a telemetry
 * analysis tool: data source and its health on the left, cursor and window on the right.
 */
export function StatusBar() {
  const status = useTelemetry((s) => s.status);
  const sourceName = useTelemetry((s) => s.sourceName);
  const rides = useTelemetry((s) => s.rides);
  const report = useTelemetry((s) => s.report);
  const cursorT = useTelemetry((s) => s.cursorTime);
  const setQualityOpen = useTelemetry((s) => s.setQualityOpen);
  const { ride, window } = useSelection();

  const meds = rides.map((r) => r.medianDtS).sort((a, b) => a - b);
  const med = meds[Math.floor(meds.length / 2)] ?? 1;
  const hz = 1 / med;
  const warnings = report ? report.warnings.length : 0;
  const tone = status === "error" ? "bg-danger" : warnings > 0 ? "bg-warn" : "bg-ok";
  const health =
    status === "loading"
      ? "Loading…"
      : status === "error"
        ? "Load failed"
        : warnings > 0
          ? `${warnings} warning${warnings === 1 ? "" : "s"}`
          : "No data issues";

  return (
    <footer className="sticky bottom-0 z-20 flex h-6 shrink-0 items-center gap-4 border-t border-border bg-background px-3 text-[11px] text-muted-foreground">
      <button
        type="button"
        onClick={() => setQualityOpen(true)}
        className="-mx-1.5 flex h-full min-w-0 items-center gap-2 px-1.5 hover:bg-surface-2 hover:text-foreground"
        title="Open the data quality report"
      >
        <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", tone)} aria-hidden="true" />
        <span className="num truncate text-foreground">{sourceName}</span>
        {status === "ready" && (
          <span className="hidden tabular-nums md:inline">
            {rides.length} ride{rides.length === 1 ? "" : "s"} ·{" "}
            {fmtNum(hz, hz < 10 ? (Number.isInteger(hz) ? 0 : 1) : 0)} Hz ·{" "}
            {(report?.acceptedRows ?? 0).toLocaleString("en-US")} rows
          </span>
        )}
        <span className={cn(warnings > 0 || status === "error" ? "text-foreground" : "")}>
          {health}
        </span>
      </button>

      <div className="ml-auto flex min-w-0 items-center gap-4">
        {ride && (
          <>
            <span className="hidden sm:inline">
              Cursor{" "}
              <span className="num text-foreground">
                {cursorT === null ? "--:--" : fmtTime(cursorT)}
              </span>
            </span>
            <span className="hidden sm:inline">
              Window{" "}
              <span className="num text-foreground">{fmtWindow(window.startS, window.endS)}</span>
            </span>
          </>
        )}
        <span className="truncate text-dim" title={DISCLAIMER}>
          Synthetic demo data · not an official product
        </span>
      </div>
    </footer>
  );
}
