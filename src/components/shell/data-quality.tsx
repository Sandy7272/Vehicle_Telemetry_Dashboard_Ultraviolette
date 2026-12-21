import type { ReactNode } from "react";
import { AlertTriangle, RefreshCw, Upload } from "lucide-react";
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
    <div className="bg-surface px-3 py-2">
      <div className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
        {tone && (
          <span
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              tone === "warn" ? "bg-warn" : tone === "danger" ? "bg-danger" : "bg-ok",
            )}
            aria-hidden="true"
          />
        )}
        {label}
      </div>
      <div className="num mt-0.5 text-[18px] font-semibold text-foreground">{value}</div>
    </div>
  );
}

function SubTitle({ children }: { children: ReactNode }) {
  return <h3 className="font-wordmark mb-2 text-[10px] leading-4 text-foreground">{children}</h3>;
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
          className="flex gap-2.5 rounded-md bg-danger/10 px-3 py-2.5 text-[13px] text-foreground"
          role="alert"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
          <div>
            <div className="font-medium">This file cannot be loaded.</div>
            <div className="text-muted-foreground">{report.fatalError}</div>
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md bg-border sm:grid-cols-4">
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
          <SubTitle>Missing required columns</SubTitle>
          <div className="flex flex-wrap gap-1.5">
            {report.missingColumns.map((c) => (
              <code
                key={c}
                className="num rounded bg-danger/10 px-1.5 py-0.5 text-[11px] text-danger"
              >
                {c}
              </code>
            ))}
          </div>
        </div>
      )}

      <div>
        <SubTitle>Warnings</SubTitle>
        {report.warnings.length === 0 ? (
          <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-ok" aria-hidden="true" /> No warnings.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {report.warnings.map((w) => (
              <li key={w} className="flex gap-2 text-[13px] text-muted-foreground">
                <span
                  className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-warn"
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
          <SubTitle>Time gaps, skipped in integration</SubTitle>
          <table className="w-full overflow-hidden rounded-md text-[12px]">
            <thead className="bg-surface-2">
              <tr className="text-left text-muted-foreground">
                <th className="px-2 py-1.5 font-medium">Ride</th>
                <th className="px-2 py-1.5 font-medium">From</th>
                <th className="px-2 py-1.5 font-medium">To</th>
                <th className="px-2 py-1.5 text-right font-medium">Missing</th>
              </tr>
            </thead>
            <tbody>
              {report.gaps.slice(0, MAX_ROWS).map((g) => (
                <tr key={`${g.rideId}-${g.startS}`} className="border-t border-grid">
                  <td className="px-2 py-1.5">{rideLabel(g.rideId)}</td>
                  <td className="num px-2 py-1.5">{fmtTime(g.startS)}</td>
                  <td className="num px-2 py-1.5">{fmtTime(g.endS)}</td>
                  <td className="num px-2 py-1.5 text-right">{fmtNum(g.dtS, 1)} s</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {rejected.length > 0 && (
        <div>
          <SubTitle>
            Rejected rows{" "}
            {rejected.length > MAX_ROWS && (
              <span className="font-normal text-muted-foreground">(first {MAX_ROWS})</span>
            )}
          </SubTitle>
          <div className={cn("overflow-auto rounded-md", compact ? "max-h-56" : "max-h-80")}>
            <table className="w-full text-[12px]">
              <thead className="sticky top-0 bg-surface-2">
                <tr className="text-left text-muted-foreground">
                  <th className="px-2 py-1.5 font-medium">Line</th>
                  <th className="px-2 py-1.5 font-medium">Ride</th>
                  <th className="px-2 py-1.5 font-medium">Reason</th>
                </tr>
              </thead>
              <tbody>
                {rejected.slice(0, MAX_ROWS).map((r) => (
                  <tr key={`${r.row}-${r.reason}`} className="border-t border-grid">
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
      <SheetContent side="right" className="w-full overflow-y-auto border-border sm:max-w-xl">
        <SheetHeader className="mb-4">
          <SheetTitle className="text-[15px] font-semibold">Data quality</SheetTitle>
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
            variant="secondary"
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
