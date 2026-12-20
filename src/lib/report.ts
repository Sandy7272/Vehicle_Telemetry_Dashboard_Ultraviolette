import { THRESHOLDS } from "@/config/thresholds";
import { RULE_LABELS, eventsInWindow, type DetectedEvent } from "@/lib/events";
import { fmtNum, fmtTime, fmtWindow } from "@/lib/format";
import { METRIC_DEFS, fmtMetric } from "@/lib/metric-defs";
import { computeRideMetrics } from "@/lib/metrics";
import type { DataQualityReport, Ride, TimeWindow } from "@/lib/telemetry/types";
import { REVIEW_LABELS, reviewOf, type Review } from "@/store/reviews";

export interface ReportInput {
  ride: Ride;
  window: TimeWindow;
  isZoomed: boolean;
  events: readonly DetectedEvent[];
  reviews: Record<string, Review>;
  quality: DataQualityReport | null;
  sourceName: string;
  generatedAt: Date;
}

export interface ReportData {
  title: string;
  ride: string;
  windowText: string;
  source: string;
  rowsText: string;
  generatedAt: string;
  qualityNotes: string[];
  metrics: { label: string; value: string }[];
  events: {
    type: string;
    rule: string;
    onset: string;
    duration: string;
    peak: string;
    status: string;
    note: string;
  }[];
  methodology: string[];
  disclaimer: string;
}

export const DISCLAIMER =
  "SYNTHETIC DATA DEMO. Not an official product. All data, vehicle constants and thresholds are fictional.";

export function buildReport(input: ReportInput): ReportData {
  const { ride, window, quality } = input;
  const m = computeRideMetrics(ride.samples, { window });
  const events = eventsInWindow(input.events, window);
  const q = quality;
  const rideNotes =
    q?.warnings.filter((w) => w.startsWith(`${ride.label}:`) || !/^Ride /.test(w)) ?? [];
  const notes = [...rideNotes];
  if (m.skippedGapCount > 0) {
    notes.push(
      `${m.skippedGapCount} gap${m.skippedGapCount > 1 ? "s" : ""} (${fmtNum(m.skippedGapS, 0)} s) inside this window were skipped in distance and energy.`,
    );
  }
  if (notes.length === 0) notes.push("No data-quality issues for this ride.");

  return {
    title: `Ride summary · ${ride.label}`,
    ride: `${ride.label}${ride.scenario ? ` · ${ride.scenario}` : ""} (${ride.id})`,
    windowText: `${fmtWindow(window.startS, window.endS)} elapsed${input.isZoomed ? " (zoomed window)" : " (whole ride)"}`,
    source: input.sourceName,
    rowsText: q
      ? `${q.totalRows} rows in file · ${q.acceptedRows} accepted · ${q.rejectedRows.length} rejected · ${ride.samples.length} samples in this ride`
      : `${ride.samples.length} samples in this ride`,
    generatedAt: input.generatedAt.toISOString().replace("T", " ").slice(0, 16) + " UTC",
    qualityNotes: notes,
    metrics: [
      ...METRIC_DEFS.map((d) => ({ label: d.label, value: fmtMetric(d, d.get(m)) })),
      { label: "Peak temperature at", value: fmtTime(m.maxTempAtS) },
      {
        label: "Mean moving speed",
        value: m.avgSpeedMovingKmh === null ? "—" : `${fmtNum(m.avgSpeedMovingKmh, 1)} km/h`,
      },
    ],
    events: events.map((e) => {
      const r = reviewOf(input.reviews, e.id);
      const peak =
        e.peak === null
          ? "—"
          : e.ruleId === "TEMP_HIGH"
            ? `${fmtNum(e.peak, 1)} °C at ${fmtTime(e.peakAtS)}`
            : e.ruleId === "SOC_JUMP"
              ? `+${fmtNum(e.peak, 1)} pp`
              : `${fmtNum(e.peak, 0)} s`;
      return {
        type: RULE_LABELS[e.ruleId],
        rule: e.ruleId,
        onset: fmtTime(e.onsetS),
        duration: `${fmtNum(e.durationS, 0)} s`,
        peak,
        status: REVIEW_LABELS[r.status],
        note: r.note,
      };
    }),
    methodology: [
      "Distance and energy use trapezoidal integration over the actual time step between samples; equal intervals are never assumed.",
      `Steps longer than ${THRESHOLDS.gapFactor} × the median time step are treated as gaps and skipped.`,
      "Battery power = voltage × current / 1000 (kW), signed: positive = discharge, negative = regen. Net energy = discharge − regen.",
      `Events come from fixed rules (fictional demo thresholds): battery temperature > ${THRESHOLDS.tempHighC} °C for ≥ ${THRESHOLDS.tempHighMinSamples} samples; SOC rise > ${THRESHOLDS.socJumpPp} pp per step without regen; data gaps > ${THRESHOLDS.gapEventS} s.`,
      "Observed values only. No cause is established for any event.",
    ],
    disclaimer: DISCLAIMER,
  };
}

const esc = (s: string) => s.replace(/\|/g, "\\|");

export function reportToMarkdown(r: ReportData): string {
  const lines: string[] = [];
  lines.push(`# ${r.title}`, "");
  lines.push(`> ${r.disclaimer}`, "");
  lines.push(`- **Ride:** ${r.ride}`);
  lines.push(`- **Time window:** ${r.windowText}`);
  lines.push(`- **Data source:** ${r.source}`);
  lines.push(`- **Rows:** ${r.rowsText}`);
  lines.push(`- **Generated:** ${r.generatedAt}`, "");
  lines.push("## Data quality", "");
  for (const n of r.qualityNotes) lines.push(`- ${n}`);
  lines.push("", "## Key metrics", "", "| Metric | Value |", "| --- | --- |");
  for (const m of r.metrics) lines.push(`| ${esc(m.label)} | ${esc(m.value)} |`);
  lines.push("", "## Detected events", "");
  if (r.events.length === 0) {
    lines.push("No events detected in this window.");
  } else {
    lines.push(
      "| Event | Rule | Onset | Duration | Peak | Review | Note |",
      "| --- | --- | --- | --- | --- | --- | --- |",
    );
    for (const e of r.events) {
      lines.push(
        `| ${esc(e.type)} | ${e.rule} | ${e.onset} | ${e.duration} | ${esc(e.peak)} | ${e.status} | ${esc(e.note || "—")} |`,
      );
    }
  }
  lines.push("", "## Methodology", "");
  for (const m of r.methodology) lines.push(`- ${m}`);
  lines.push("");
  return lines.join("\n");
}
