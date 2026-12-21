import type { ReactNode } from "react";
import { Crosshair } from "lucide-react";
import { LineKey, Panel, SeverityDot } from "@/components/common/ui-kit";
import { SIGNALS } from "@/config/signals";
import { RULE_LABELS, type DetectedEvent } from "@/lib/events";
import { fmtNum, fmtTime } from "@/lib/format";
import type { SignalKey } from "@/lib/metrics";
import type { Sample } from "@/lib/telemetry/types";
import { cn } from "@/lib/utils";

const SHORT: Partial<Record<SignalKey, string>> = {
  batteryTempC: "Battery temp",
  socPct: "SOC",
  voltageV: "Voltage",
  currentA: "Current",
};

export const INSPECTOR_CHANNELS: SignalKey[] = [
  "speedKmh",
  "motorRpm",
  "batteryTempC",
  "powerKw",
  "socPct",
  "voltageV",
  "currentA",
];

function Tile({
  label,
  color,
  value,
  unit,
  className,
}: {
  label: string;
  color?: string | undefined;
  value: ReactNode;
  unit?: string;
  className?: string | undefined;
}) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-lg border border-border bg-background/40 px-2.5 py-1.5",
        className,
      )}
    >
      <div className="flex items-center gap-1.5 truncate text-[12px] text-muted-foreground">
        {color && <LineKey color={color} />}
        {label}
      </div>
      <div className="mt-0.5 flex min-w-0 items-baseline gap-1">
        <span className="figure truncate text-[16px] font-semibold leading-6 text-foreground">
          {value}
        </span>
        {unit && <span className="shrink-0 text-[12px] text-dim">{unit}</span>}
      </div>
    </div>
  );
}

/**
 * Exact values of one sample: the one under the shared cursor. Used on the overview
 * and the map, so a hover on any chart or the route shows the same numbers.
 */
export function SampleInspector({
  sample,
  endS,
  events = [],
  channels = INSPECTOR_CHANNELS,
  footer,
  emptyHint = "Hover a chart, or press ← → to step through samples.",
  title = "Sample inspector",
  className,
}: {
  sample: Sample | null;
  endS: number;
  events?: readonly DetectedEvent[];
  channels?: readonly SignalKey[];
  footer?: ReactNode;
  emptyHint?: string;
  title?: string;
  className?: string | undefined;
}) {
  const inEvent = sample ? events.find((e) => sample.t >= e.onsetS && sample.t <= e.endS) : null;
  return (
    <Panel
      icon={Crosshair}
      title={title}
      className={className}
      actions={
        <span className="num text-[12px] text-dim">
          <span className={sample ? "text-foreground" : undefined}>
            {sample ? fmtTime(sample.t) : "--:--"}
          </span>{" "}
          / {fmtTime(endS)}
        </span>
      }
    >
      {!sample && <p className="mb-3 text-[13px] text-muted-foreground">{emptyHint}</p>}
      <dl className={cn("grid grid-cols-2 gap-1.5", !sample && "opacity-60")}>
        <Tile label="Elapsed" value={sample ? fmtTime(sample.t) : "—"} />
        {channels.map((k) => (
          <Tile
            key={k}
            label={SHORT[k] ?? SIGNALS[k].label}
            color={SIGNALS[k].color.startsWith("var(--muted") ? undefined : SIGNALS[k].color}
            value={sample ? fmtNum(sample[k], SIGNALS[k].digits) : "—"}
            unit={SIGNALS[k].unit}
          />
        ))}
      </dl>
      {sample && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-border bg-background/40 px-3 py-2 text-[13px]">
          {inEvent ? (
            <>
              <SeverityDot severity={inEvent.severity} />
              <span className="text-foreground">Inside {RULE_LABELS[inEvent.ruleId]}</span>
              <span className="num ml-auto text-[12px] text-dim">
                {fmtTime(inEvent.onsetS)}–{fmtTime(inEvent.endS)}
              </span>
            </>
          ) : (
            <span className="text-muted-foreground">No detected event at this sample.</span>
          )}
        </div>
      )}
      {footer}
    </Panel>
  );
}
