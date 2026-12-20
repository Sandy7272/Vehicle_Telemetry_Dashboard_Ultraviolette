import { AlertTriangle, CheckCircle2, RefreshCw, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { rideLabel } from "@/lib/ingest";
import { fmtNum, fmtTime } from "@/lib/format";
import type { DataQualityReport } from "@/lib/telemetry/types";
import { cn } from "@/lib/utils";
import { useTelemetry } from "@/store/telemetry";

const MAX_ROWS = 200;

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string | number;
  tone?: "warn" | "danger" | "ok";
}) {
  return (
    <div className="border border-border bg-surface px-3 py-2">
      <div className="font-display-caps text-[9px] text-muted-foreground">{label}</div>
      <div
        className={cn(
          "num mt-1 text-[18px]",
          tone === "warn"
            ? "text-warn"
            : tone === "danger"
              ? "text-danger"
              : tone === "ok"
                ? "text-ok"
                : "text-foreground",
        )}
      >
        {value}
      </div>
    </div>
  );
}

/** The validation result of one file. Shared by the drawer and the upload dialog. */
export function QualitySummary({
  report,
  compact = false,
}: {
  report: DataQualityReport;
  compact?: boolean;
}) {
  const rejected = report.rejectedRows;
  return (
    <div className="space-y-5">
      {report.fatalError && (
        <div
          className="flex gap-2 border border-danger/60 bg-danger/10 px-3 py-2 text-[13px] text-danger"
          role="alert"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <div className="font-medium">This file cannot be loaded.</div>
            <div>{report.fatalError}</div>
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Rows in file" value={report.totalRows.toLocaleString("en-US")} />
        <Stat
          label="Accepted"
          value={report.acceptedRows.toLocaleString("en-US")}
          tone={report.acceptedRows > 0 ? "ok" : "danger"}
        />
        <Stat
          label="Rejected"
          value={rejected.length}
          {...(rejected.length > 0 ? { tone: "warn" as const } : {})}
        />
        <Stat label="Rides" value={report.rideCount} />
        <Stat
          label="Time gaps"
          value={report.gaps.length}
          {...(report.gaps.length > 0 ? { tone: "warn" as const } : {})}
        />
        <Stat
          label="Duplicates"
          value={report.duplicateCount}
          {...(report.duplicateCount > 0 ? { tone: "warn" as const } : {})}
        />
        <Stat
          label="No GPS fix"
          value={report.gpsInvalidCount}
          {...(report.gpsInvalidCount > 0 ? { tone: "warn" as const } : {})}
        />
        <Stat
          label="Sorted rides"
          value={report.sortedRides.length}
          {...(report.sortedRides.length > 0 ? { tone: "warn" as const } : {})}
        />
      </div>

      {report.missingColumns.length > 0 && (
        <div>
          <h3 className="mb-2 font-display-caps text-[10px] text-foreground">
            Missing required columns
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {report.missingColumns.map((c) => (
              <code
                key={c}
                className="num border border-danger/50 px-1.5 py-0.5 text-[11px] text-danger"
              >
                {c}
              </code>
            ))}
          </div>
        </div>
      )}

      <div>
        <h3 className="mb-2 font-display-caps text-[10px] text-foreground">Warnings</h3>
        {report.warnings.length === 0 ? (
          <p className="flex items-center gap-2 text-[13px] text-ok">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> No warnings.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {report.warnings.map((w) => (
              <li key={w} className="flex gap-2 text-[13px] text-muted-foreground">
                <AlertTriangle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn"
                  aria-hidden="true"
                />
                {w}
              </li>
            ))}
          </ul>
        )}
      </div>

      {report.gaps.length > 0 && (
        <div>
          <h3 className="mb-2 font-display-caps text-[10px] text-foreground">
            Time gaps (skipped in integration)
          </h3>
          <table className="w-full text-[12px]">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="py-1.5 font-normal">Ride</th>
                <th className="py-1.5 font-normal">From</th>
                <th className="py-1.5 font-normal">To</th>
                <th className="py-1.5 text-right font-normal">Missing</th>
              </tr>
            </thead>
            <tbody className="num">
              {report.gaps.slice(0, MAX_ROWS).map((g) => (
                <tr key={`${g.rideId}-${g.startS}`} className="border-b border-border/60">
                  <td className="py-1.5">{rideLabel(g.rideId)}</td>
                  <td className="py-1.5">{fmtTime(g.startS)}</td>
                  <td className="py-1.5">{fmtTime(g.endS)}</td>
                  <td className="py-1.5 text-right">{fmtNum(g.dtS, 1)} s</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {rejected.length > 0 && (
        <div>
          <h3 className="mb-2 font-display-caps text-[10px] text-foreground">
            Rejected rows{" "}
            {rejected.length > MAX_ROWS && (
              <span className="text-muted-foreground">(first {MAX_ROWS})</span>
            )}
          </h3>
          <div
            className={cn("overflow-auto border border-border", compact ? "max-h-56" : "max-h-80")}
          >
            <table className="w-full text-[12px]">
              <thead className="sticky top-0 bg-surface-2">
                <tr className="text-left text-muted-foreground">
                  <th className="px-2 py-1.5 font-normal">Line</th>
                  <th className="px-2 py-1.5 font-normal">Ride</th>
                  <th className="px-2 py-1.5 font-normal">Reason</th>
                </tr>
              </thead>
              <tbody>
                {rejected.slice(0, MAX_ROWS).map((r) => (
                  <tr key={`${r.row}-${r.reason}`} className="border-t border-border/60">
                    <td className="num px-2 py-1.5">{r.row}</td>
                    <td className="num px-2 py-1.5 text-muted-foreground">{r.rideId ?? "—"}</td>
                    <td className="px-2 py-1.5">{r.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function DataQualityDrawer() {
  const open = useTelemetry((s) => s.qualityOpen);
  const setOpen = useTelemetry((s) => s.setQualityOpen);
  const report = useTelemetry((s) => s.report);
  const regenerate = useTelemetry((s) => s.regenerateDemo);
  const setUploadOpen = useTelemetry((s) => s.setUploadOpen);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side="right"
        className="w-full overflow-y-auto border-border bg-background sm:max-w-xl"
      >
        <SheetHeader className="mb-5">
          <SheetTitle className="font-display-caps text-[16px] font-normal">
            Data <span className="text-primary">quality</span>
          </SheetTitle>
          <SheetDescription className="num text-[12px]">
            {report?.sourceName ?? "No file loaded"}
          </SheetDescription>
        </SheetHeader>
        {report ? (
          <QualitySummary report={report} />
        ) : (
          <p className="text-[13px] text-muted-foreground">No file has been loaded yet.</p>
        )}
        <div className="mt-6 flex flex-wrap gap-2 border-t border-border pt-4">
          <Button
            variant="outline"
            onClick={() => {
              regenerate();
              setOpen(false);
            }}
          >
            <RefreshCw /> Load demo data
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setOpen(false);
              setUploadOpen(true);
            }}
          >
            <Upload /> Upload CSV
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
