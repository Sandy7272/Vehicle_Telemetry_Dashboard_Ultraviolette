import { LineKey, Panel } from "@/components/common/ui-kit";
import { SIGNALS } from "@/config/signals";
import { fmtNum, fmtTime } from "@/lib/format";
import type { SignalKey } from "@/lib/metrics";
import { nearestSample } from "@/lib/telemetry/lookup";
import type { Ride } from "@/lib/telemetry/types";
import { useTelemetry } from "@/store/telemetry";

const CHANNELS: SignalKey[] = [
  "speedKmh",
  "motorRpm",
  "batteryTempC",
  "powerKw",
  "socPct",
  "voltageV",
  "currentA",
];

/** Every channel's value at the shared cursor, like the value table in a telemetry tool. */
export function CursorReadout({ ride }: { ride: Ride }) {
  const cursorT = useTelemetry((s) => s.cursorTime);
  const sample = cursorT === null ? null : nearestSample(ride.samples, cursorT);
  return (
    <Panel
      title="At cursor"
      actions={
        <span className="num text-[12px] text-muted-foreground">
          {sample ? fmtTime(sample.t) : "--:--"}
        </span>
      }
      bodyClassName="px-3 py-1"
    >
      <dl className="divide-y divide-grid">
        {CHANNELS.map((k) => (
          <div key={k} className="flex items-center gap-2 py-1 text-[12px]">
            <LineKey color={SIGNALS[k].color} />
            <dt className="flex-1 truncate text-muted-foreground">{SIGNALS[k].label}</dt>
            <dd className="num text-right text-foreground">
              {sample ? fmtNum(sample[k], SIGNALS[k].digits) : "—"}
            </dd>
            <dd className="w-9 text-[11px] text-dim">{SIGNALS[k].unit}</dd>
          </div>
        ))}
      </dl>
      {!sample && <p className="pb-1.5 pt-1 text-[11px] text-dim">Hover a chart to read values.</p>}
    </Panel>
  );
}
