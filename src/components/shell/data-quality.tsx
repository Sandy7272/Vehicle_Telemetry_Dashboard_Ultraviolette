import type { ReactNode } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Copy,
  FileX2,
  Layers,
  MapPinOff,
  Rows3,
  SplitSquareHorizontal,
  type LucideIcon,
} from "lucide-react";
import { generateRides, rowsToCsv } from "@/data/generator";
import { OPTIONAL_COLUMNS, REQUIRED_COLUMNS, rideLabel } from "@/lib/ingest";
import { fmtNum, fmtTime } from "@/lib/format";
import type { DataQualityReport } from "@/lib/telemetry/types";
import { cn } from "@/lib/utils";

const MAX_ROWS = 200;

/** Save text as a file in the browser. */
export function downloadText(name: string, text: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Header plus a few real rows from the generator, so the template is valid as-is. */
export function templateCsv(): string {
  const rows = generateRides()[0]!.rows.slice(0, 5);
  return rowsToCsv(rows);
}

/** What each column of the CSV contract means. */
export const COLUMN_DOCS: Record<string, { unit: string; text: string }> = {
  ride_id: { unit: "text", text: "Ride identifier; rows are grouped by it." },
  elapsed_s: { unit: "s", text: "Time since ride start. Steps may be uneven." },
  speed_kmh: { unit: "km/h", text: "Vehicle speed." },
  motor_rpm: { unit: "rpm", text: "Motor speed." },
  battery_temp_c: { unit: "°C", text: "Battery temperature." },
  battery_voltage_v: { unit: "V", text: "Pack voltage." },
  battery_current_a: { unit: "A", text: "Positive = discharge, negative = regeneration." },
  soc_pct: { unit: "%", text: "State of charge." },
  latitude_deg: { unit: "°", text: "WGS84 latitude. Blank when there is no fix." },
  longitude_deg: { unit: "°", text: "WGS84 longitude. Blank when there is no fix." },
  event_label: { unit: "text", text: "Optional ground truth. Never read by the detector." },
  gps_valid: { unit: "0/1", text: "Optional GPS fix flag." },
};

type StatTone = "ok" | "warn" | "danger" | undefined;

function Stat({
  label,
  value,
  tone,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  tone?: StatTone;
  icon: LucideIcon;
}) {
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-lg border border-border bg-background/40 p-3">
      <span
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-md",
          tone === "warn"
            ? "bg-warn/10 text-warn"
            : tone === "danger"
              ? "bg-danger/10 text-danger"
              : tone === "ok"
                ? "bg-ok/10 text-ok"
                : "bg-surface-2 text-muted-foreground",
        )}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <div className="text-[12px] leading-4 text-muted-foreground">{label}</div>
        <div className="figure text-[20px] font-semibold leading-7 text-foreground">{value}</div>
      </div>
    </div>
  );
}

function SubTitle({ children }: { children: ReactNode }) {
  return <h3 className="mb-2.5 text-[14px] font-semibold leading-5 text-foreground">{children}</h3>;
}

const TH = "px-3 py-2 text-left text-[12px] font-medium text-muted-foreground";
const TD = "px-3 py-2";

/** The validation result of one file. Shared by the Data Quality page and the upload dialog. */
export function QualitySummary({
  report,
  compact = false,
}: {
  report: DataQualityReport;
  compact?: boolean;
}) {
  const rejected = report.rejectedRows;
  const warnTone = (n: number): StatTone => (n > 0 ? "warn" : undefined);
  return (
    <div className="space-y-6">
      {report.fatalError && (
        <div
          className="flex gap-3 rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-[13px] text-foreground"
          role="alert"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
          <div>
            <div className="font-medium">This file cannot be loaded.</div>
            <div className="text-muted-foreground">{report.fatalError}</div>
          </div>
        </div>
      )}
      <div
        className={cn(
          "grid gap-2",
          compact ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2 lg:grid-cols-4",
        )}
      >
        <Stat icon={Rows3} label="Rows in file" value={report.totalRows.toLocaleString("en-US")} />
        <Stat
          icon={CheckCircle2}
          label="Accepted rows"
          value={report.acceptedRows.toLocaleString("en-US")}
          tone={report.acceptedRows > 0 ? "ok" : "danger"}
        />
        <Stat
          icon={FileX2}
          label="Rejected rows"
          value={rejected.length}
          tone={rejected.length > 0 ? "danger" : undefined}
        />
        <Stat icon={Layers} label="Rides" value={report.rideCount} />
        <Stat
          icon={SplitSquareHorizontal}
          label="Data gaps"
          value={report.gaps.length}
          tone={warnTone(report.gaps.length)}
        />
        <Stat
          icon={Copy}
          label="Duplicate timestamps"
          value={report.duplicateCount}
          tone={warnTone(report.duplicateCount)}
        />
        <Stat
          icon={Clock3}
          label="Rides re-sorted by time"
          value={report.sortedRides.length}
          tone={warnTone(report.sortedRides.length)}
        />
        <Stat
          icon={MapPinOff}
          label="Rows without GPS fix"
          value={report.gpsInvalidCount}
          tone={warnTone(report.gpsInvalidCount)}
        />
      </div>

      {report.missingColumns.length > 0 && (
        <div>
          <SubTitle>Missing required fields</SubTitle>
          <div className="flex flex-wrap gap-1.5">
            {report.missingColumns.map((c) => (
              <code
                key={c}
                className="num rounded-md border border-danger/30 bg-danger/10 px-2 py-0.5 text-[12px] text-danger"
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
            <CheckCircle2 className="h-4 w-4 text-ok" aria-hidden="true" /> No warnings.
          </p>
        ) : (
          <ul className="space-y-2">
            {report.warnings.map((w) => (
              <li
                key={w}
                className="flex gap-2.5 rounded-lg border border-warn/25 bg-warn/[0.06] px-3 py-2 text-[13px] text-foreground"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden="true" />
                {w}
              </li>
            ))}
          </ul>
        )}
      </div>

      {report.gaps.length > 0 && (
        <div>
          <SubTitle>Data gaps, skipped in integration</SubTitle>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-2">
                <tr>
                  <th className={TH}>Ride</th>
                  <th className={TH}>From</th>
                  <th className={TH}>To</th>
                  <th className={cn(TH, "text-right")}>Missing</th>
                </tr>
              </thead>
              <tbody>
                {report.gaps.slice(0, MAX_ROWS).map((g) => (
                  <tr key={`${g.rideId}-${g.startS}`} className="border-t border-border">
                    <td className={TD}>{rideLabel(g.rideId)}</td>
                    <td className={cn(TD, "num")}>{fmtTime(g.startS)}</td>
                    <td className={cn(TD, "num")}>{fmtTime(g.endS)}</td>
                    <td className={cn(TD, "num text-right")}>{fmtNum(g.dtS, 1)} s</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
          <div
            className={cn(
              "overflow-auto rounded-lg border border-border",
              compact ? "max-h-56" : "max-h-96",
            )}
          >
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-surface-2">
                <tr>
                  <th className={TH}>Line</th>
                  <th className={TH}>Ride</th>
                  <th className={TH}>Reason</th>
                </tr>
              </thead>
              <tbody>
                {rejected.slice(0, MAX_ROWS).map((r) => (
                  <tr key={`${r.row}-${r.reason}`} className="border-t border-border">
                    <td className={cn(TD, "num")}>{r.row}</td>
                    <td className={cn(TD, "num text-muted-foreground")}>{r.rideId ?? "—"}</td>
                    <td className={TD}>{r.reason}</td>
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

/** The CSV contract: every column, its unit and meaning. */
export function DataContract() {
  const rows = [
    ...REQUIRED_COLUMNS.map((c) => ({ c, required: true })),
    ...OPTIONAL_COLUMNS.map((c) => ({ c, required: false })),
  ];
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[520px] text-[13px]">
        <thead className="bg-surface-2">
          <tr>
            <th className={TH}>Column</th>
            <th className={TH}>Unit</th>
            <th className={TH}>Meaning</th>
            <th className={cn(TH, "text-right")}>Required</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ c, required }) => (
            <tr key={c} className="border-t border-border">
              <td className={cn(TD, "num text-foreground")}>{c}</td>
              <td className={cn(TD, "text-muted-foreground")}>{COLUMN_DOCS[c]?.unit ?? ""}</td>
              <td className={cn(TD, "text-muted-foreground")}>{COLUMN_DOCS[c]?.text ?? ""}</td>
              <td className={cn(TD, "text-right")}>
                {required ? (
                  <span className="text-foreground">Yes</span>
                ) : (
                  <span className="text-dim">Optional</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
