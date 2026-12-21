import type { ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Bot,
  FileSpreadsheet,
  FlaskConical,
  Plug,
  ShieldAlert,
  SlidersHorizontal,
  Sigma,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { THRESHOLDS } from "@/config/thresholds";
import { PageHeader, Panel, StatusBadge, Tag } from "@/components/common/ui-kit";
import { REQUIRED_COLUMNS, OPTIONAL_COLUMNS } from "@/lib/ingest";
import { RULE_INFO, RULE_LABELS, type RuleId } from "@/lib/events";
import { TOOL_SCHEMAS } from "@/lib/ai/tool-schemas";

export const Route = createFileRoute("/methodology")({
  head: () => ({ meta: [{ title: "Methodology · Motor Lab · Vehicle Telemetry" }] }),
  component: MethodologyPage,
});

/** What the Vitest suite checks. Keep in step with src/test/*.test.ts. */
const VERIFIED: { what: string; file: string }[] = [
  {
    what: "5 samples, 1 s apart, 36 km/h, 400 V, 10 A → distance 0.04 km, energy 4 kW × 4 s = 0.004444 kWh, max temperature",
    file: "metrics.test.ts",
  },
  {
    what: "Uneven sample intervals: integration uses the actual dt, never an assumed equal step",
    file: "metrics.test.ts",
  },
  {
    what: "KPI sparklines: cumulative distance and net energy end exactly at the KPI totals and stay flat across gaps",
    file: "metrics.test.ts",
  },
  {
    what: "Gaps longer than the threshold are skipped and reported; regen lowers net energy",
    file: "metrics.test.ts",
  },
  {
    what: "Ride C: the detector finds both injected events and they match the event_label windows",
    file: "events.test.ts",
  },
  { what: "Ride A: zero events", file: "events.test.ts" },
  {
    what: "Ingestion rejects invalid rows, drops duplicate timestamps, sorts unsorted data, handles empty files and missing columns",
    file: "ingest.test.ts",
  },
  {
    what: "bad_rides.csv produces the expected rejections and still loads its valid rows",
    file: "ingest.test.ts",
  },
  {
    what: "AI tools return the same numbers as the metric functions; unknown rides and bad arguments fail cleanly",
    file: "ai-tools.test.ts",
  },
  {
    what: "Deterministic query mode answers the four suggested questions from tool results only",
    file: "ai-tools.test.ts",
  },
  { what: "Number check flags numbers that no tool returned", file: "ai-tools.test.ts" },
  {
    what: "Compare: B minus A from unrounded values; event count never named the largest difference",
    file: "compare.test.ts",
  },
  {
    what: "Report Markdown contains the metrics, events and disclaimer",
    file: "report-replay.test.ts",
  },
  {
    what: "Live replay through the simulated feed ends with the same metrics as the offline calculation",
    file: "report-replay.test.ts",
  },
  { what: "Saved views round-trip through the share URL", file: "report-replay.test.ts" },
  {
    what: "Every page route matches (no 404 for /, /map, /compare, /events, an event detail, /ai, /methodology)",
    file: "app-routing.test.tsx",
  },
];

function Block({
  title,
  icon,
  children,
}: {
  title: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <Panel title={title} icon={icon}>
      <div className="space-y-3 text-[14px] leading-6 text-muted-foreground [&_strong]:font-medium [&_strong]:text-foreground">
        {children}
      </div>
    </Panel>
  );
}

function Formula({ children }: { children: ReactNode }) {
  return (
    <div className="num overflow-x-auto rounded-lg border border-border bg-background/50 px-3 py-2.5 text-[12.5px] text-foreground">
      {children}
    </div>
  );
}

const THRESHOLD_ROWS: [string, string, string][] = [
  ["tempHighC", `${THRESHOLDS.tempHighC} °C`, "TEMP_HIGH: battery temperature above this value"],
  [
    "tempHighMinSamples",
    `${THRESHOLDS.tempHighMinSamples} samples`,
    "TEMP_HIGH: minimum consecutive samples above the limit",
  ],
  [
    "tempCriticalMarginC",
    `${THRESHOLDS.tempCriticalMarginC} °C`,
    "TEMP_HIGH: peak this far above the limit is rated critical",
  ],
  [
    "socJumpPp",
    `${THRESHOLDS.socJumpPp} pp`,
    "SOC_JUMP: rise between two consecutive samples with current ≥ 0 A",
  ],
  ["gapEventS", `${THRESHOLDS.gapEventS} s`, "GAP: no samples for longer than this"],
  [
    "gapFactor",
    `${THRESHOLDS.gapFactor} × median dt`,
    "A step longer than this is a gap: skipped in integration, line broken",
  ],
  [
    "movingSpeedKmh",
    `${THRESHOLDS.movingSpeedKmh} km/h`,
    "Speed above which time counts as moving (mean moving speed)",
  ],
  ["eventPadS", `${THRESHOLDS.eventPadS} s`, "Opening an event zooms to the event ± this margin"],
  [
    "chartMaxPoints",
    `${THRESHOLDS.chartMaxPoints} points`,
    "Charts downsample with LTTB above this many points per series",
  ],
  [
    "mapSpeedBandsKmh",
    THRESHOLDS.mapSpeedBandsKmh.join(" / ") + " km/h",
    "Map colour bands for speed",
  ],
  [
    "mapTempBandsC",
    THRESHOLDS.mapTempBandsC.join(" / ") + " °C",
    "Map colour bands for battery temperature",
  ],
  [
    "mapPowerBandsKw",
    THRESHOLDS.mapPowerBandsKw.join(" / ") + " kW",
    "Map colour bands for battery power (below 0 = regen)",
  ],
  [
    "aiSampleRowCap",
    `${THRESHOLDS.aiSampleRowCap} rows`,
    "get_samples returns at most this many rows",
  ],
];

function MethodologyPage() {
  return (
    <div className="space-y-5">
      <PageHeader
        title="Methodology"
        description="How every number is computed. One set of tested functions sits behind the KPIs, charts, comparison, report and AI answers."
        meta={
          <StatusBadge tone="warning" icon={TriangleAlert} dot={false}>
            Thresholds are fictional demo values
          </StatusBadge>
        }
      />
      <div className="grid gap-4 xl:grid-cols-2">
        <Block title="Integration method" icon={Sigma}>
          <p>
            Distance and energy use{" "}
            <strong>trapezoidal integration over the actual time step</strong> between consecutive
            samples. Equal intervals are never assumed, so uploaded files with jitter or uneven
            logging rates integrate correctly.
          </p>
          <Formula>distance_km += (v[i−1] + v[i]) / 2 × (t[i] − t[i−1]) / 3600</Formula>
          <Formula>energy_kWh += (P[i−1] + P[i]) / 2 × (t[i] − t[i−1]) / 3600</Formula>
          <p>
            <strong>Average speed</strong> on the KPI card is distance ÷ integrated time
            (time-weighted mean, gaps excluded). The report also shows the mean moving speed:
            distance ÷ time with speed above {THRESHOLDS.movingSpeedKmh} km/h.
          </p>
          <p>
            <strong>Energy intensity</strong> = net energy ÷ distance, in Wh/km.{" "}
            <strong>ΔSOC</strong> = SOC at the end of the window − SOC at the start, in percentage
            points (pp).
          </p>
        </Block>

        <Block title="Regen convention" icon={Plug}>
          <p>
            Battery current is <strong>positive for discharge</strong> and{" "}
            <strong>negative for regen</strong>. Power is derived, signed:
          </p>
          <Formula>power_kW = battery_voltage_V × battery_current_A / 1000</Formula>
          <p>
            <strong>Net energy</strong> integrates signed power, so regen lowers it. Discharge and
            regen energy are integrated separately from the positive and negative parts of power, so
            net = discharge − regen. On the power chart, discharge is the lightly shaded area above
            the zero line and regen the stronger shading below it.
          </p>
        </Block>

        <Block title="Gap handling & validation" icon={ShieldAlert}>
          <p>
            A step is a <strong>gap</strong> when dt &gt; {THRESHOLDS.gapFactor} × the ride's median
            dt. Gaps are skipped in distance and energy (and counted in the data-quality report),
            lines are broken on charts and on the map, and nothing is interpolated across them.
            Missing data longer than {THRESHOLDS.gapEventS} s also raises a GAP event.
          </p>
          <p>
            On ingestion, rows with non-numeric values, negative speed, SOC outside 0–100 or invalid
            latitude/longitude are rejected with their line number and reason. Duplicate timestamps
            within a ride are dropped; unsorted timestamps are sorted and the sort is reported. An
            empty file or a file with no valid rows shows an error, never a crash.
          </p>
        </Block>

        <Block title="Event detection" icon={TriangleAlert}>
          <p>
            Fixed rules run on the measured signals only. The optional{" "}
            <code className="num text-[12.5px] text-foreground">event_label</code> column is ground
            truth for tests and is <strong>never read by the detector</strong>.
          </p>
          <table className="w-full text-[13px]">
            <tbody>
              {(Object.keys(RULE_INFO) as RuleId[]).map((r) => (
                <tr key={r} className="border-b border-border/70 align-top last:border-0">
                  <td className="num w-28 py-2.5 pr-3 text-[12.5px] text-primary">{r}</td>
                  <td className="py-2.5 leading-5">
                    <div className="font-medium text-foreground">{RULE_LABELS[r]}</div>
                    <div>{RULE_INFO[r].ruleText}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>Events describe what was observed. No cause is established.</p>
        </Block>
      </div>

      <Panel
        title="Thresholds"
        icon={SlidersHorizontal}
        description="All in src/config/thresholds.ts"
        actions={<Tag>Fictional demo values</Tag>}
        bodyClassName="p-0"
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-[13.5px]">
            <thead>
              <tr className="border-b border-border bg-surface-2/50 text-left text-[12.5px] text-muted-foreground">
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Key
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Value
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Used for
                </th>
              </tr>
            </thead>
            <tbody>
              {THRESHOLD_ROWS.map(([k, v, d]) => (
                <tr
                  key={k}
                  className="border-b border-border/70 transition-colors hover:bg-surface-2/40"
                >
                  <td className="num px-4 py-2.5 text-[12.5px] text-foreground">{k}</td>
                  <td className="num px-4 py-2.5 text-[12.5px] text-foreground">{v}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{d}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-4 py-3 text-[12.5px] text-dim">
          These values are invented for the demo. They are not engineering limits of any real
          vehicle.
        </p>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-2">
        <Block title="AI design" icon={Bot}>
          <p>
            The assistant uses <strong>tool calling</strong>. The language model (through the
            Lovable AI gateway, key kept on the server) only chooses which analysis function to call
            and phrases the answer. The functions run in the browser on the loaded data and return
            JSON, so <strong>numbers are computed, never generated</strong>.
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {TOOL_SCHEMAS.map((t) => (
              <li
                key={t.name}
                className="num rounded-md border border-border bg-background/50 px-2 py-0.5 text-[12px] text-foreground"
              >
                {t.name}()
              </li>
            ))}
          </ul>
          <p>
            Every answer lists its tool calls with inputs and results, and a number check flags any
            number in the answer that no tool returned. Without an LLM, the page switches to a
            clearly labelled <strong>deterministic query mode</strong> that maps the suggested
            questions to the same tools with pattern rules.
          </p>
        </Block>

        <Block title="Data contract" icon={FileSpreadsheet}>
          <p>Required CSV columns:</p>
          <div className="flex flex-wrap gap-1.5">
            {REQUIRED_COLUMNS.map((c) => (
              <code
                key={c}
                className="num rounded-md border border-border-strong bg-surface-2 px-2 py-0.5 text-[12px] text-foreground"
              >
                {c}
              </code>
            ))}
          </div>
          <p>Optional:</p>
          <div className="flex flex-wrap gap-1.5">
            {OPTIONAL_COLUMNS.map((c) => (
              <code
                key={c}
                className="num rounded-md border border-border bg-background/50 px-2 py-0.5 text-[12px] text-muted-foreground"
              >
                {c}
              </code>
            ))}
          </div>
          <p>
            Ranges: speed ≥ 0, SOC 0–100, latitude −90…90, longitude −180…180. Timestamps are
            elapsed seconds per ride.
          </p>
        </Block>
      </div>

      <Panel
        title="Tests"
        icon={FlaskConical}
        description="Vitest suite in src/test"
        actions={
          <Tag>
            <span className="num">{VERIFIED.length} checks · npm test</span>
          </Tag>
        }
      >
        <ul className="grid gap-x-6 gap-y-2 md:grid-cols-2">
          {VERIFIED.map((v) => (
            <li key={v.what} className="flex gap-2.5 text-[13.5px] leading-5">
              <span className="mt-[6px] h-2 w-2 shrink-0 rounded-full bg-ok" aria-hidden="true" />
              <span>
                <span className="text-foreground">{v.what}</span>{" "}
                <span className="num text-[11.5px] text-dim">{v.file}</span>
              </span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
