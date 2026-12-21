import { useMemo } from "react";
import { SIGNALS } from "@/config/signals";
import { THRESHOLDS } from "@/config/thresholds";
import { LineKey } from "@/components/common/ui-kit";
import { cn } from "@/lib/utils";
import {
  TimeChart,
  cursorLeftCss,
  type ChartBand,
  type ChartSeries,
} from "@/components/charts/time-chart";
import { fmtNum, fmtTime } from "@/lib/format";
import type { SignalKey } from "@/lib/metrics";
import { seriesPoints } from "@/lib/series";
import { nearestSample } from "@/lib/telemetry/lookup";
import type { Ride, TimeWindow } from "@/lib/telemetry/types";

/** A few signals of one ride, stacked on one time axis, with a shared cursor and one readout. */
export function ChartStack(props: {
  ride: Ride;
  window: TimeWindow;
  signals: readonly SignalKey[];
  height?: number;
  bands?: readonly ChartBand[];
  markers?: readonly number[];
  cursorT: number | null;
  onCursor: (t: number | null) => void;
  onBrush?: (w: TimeWindow) => void;
  onBandClick?: (id: string) => void;
}) {
  const { ride, window, signals, cursorT } = props;
  const height = props.height ?? 110;
  const series = useMemo(() => {
    const out = {} as Record<SignalKey, ChartSeries[]>;
    for (const k of signals) {
      out[k] = [
        {
          id: k,
          label: SIGNALS[k].label,
          color: SIGNALS[k].color,
          points: seriesPoints(ride.samples, k, window),
        },
      ];
    }
    return out;
  }, [ride, window, signals]);
  const temp = useMemo(
    () => ({
      include: [THRESHOLDS.tempHighC],
      thresholds: [{ value: THRESHOLDS.tempHighC, label: `Demo limit ${THRESHOLDS.tempHighC} °C` }],
    }),
    [],
  );
  const power = useMemo(() => ({ include: [0], zeroLine: true, signedFill: true }), []);
  const s =
    cursorT !== null && cursorT >= window.startS && cursorT <= window.endS
      ? nearestSample(ride.samples, cursorT)
      : null;
  const f = s ? (s.t - window.startS) / Math.max(1e-9, window.endS - window.startS) : 0;

  return (
    <div className="relative" onPointerLeave={() => props.onCursor(null)}>
      {signals.map((k, i) => {
        const d = SIGNALS[k];
        return (
          <div key={k} className={cn("pt-2", i > 0 && "border-t border-border/60")}>
            <div className="flex h-6 items-center gap-2 pl-[52px] pr-4 text-[13px]">
              <LineKey color={d.color} />
              <span className="font-medium text-foreground">{d.label}</span>
              <span className="text-dim">{d.unit}</span>
              {k === "powerKw" && (
                <span className="hidden text-[12px] text-dim sm:inline">+ discharge · − regen</span>
              )}
              <span className="num ml-auto font-medium text-foreground">
                {s ? fmtNum(s[k], d.digits) : <span className="text-dim">—</span>}
              </span>
            </div>
            <TimeChart
              series={series[k]}
              window={window}
              height={height}
              digits={d.digits}
              ariaLabel={`${d.label} in ${d.unit}, ${fmtTime(window.startS)} to ${fmtTime(window.endS)}`}
              xAxis={i === signals.length - 1}
              {...(k === "batteryTempC" ? temp : k === "powerKw" ? power : {})}
              {...(props.bands ? { bands: props.bands } : {})}
              {...(props.markers && i === signals.length - 1 ? { markers: props.markers } : {})}
              gapS={THRESHOLDS.gapFactor * ride.medianDtS}
              cursorT={cursorT}
              onCursor={props.onCursor}
              {...(props.onBrush ? { onBrush: props.onBrush } : {})}
              {...(props.onBandClick ? { onBandClick: props.onBandClick } : {})}
            />
          </div>
        );
      })}
      {s && (
        <div
          className="pointer-events-none absolute top-9 z-10 w-[232px] rounded-lg border border-border-strong bg-surface-2/95 px-3 py-2.5 shadow-[var(--shadow-pop)] backdrop-blur-sm"
          style={{
            left: cursorLeftCss(s.t, window),
            transform: f > 0.6 ? "translateX(calc(-100% - 16px))" : "translateX(16px)",
          }}
        >
          <div className="num pb-1 text-[13px] font-medium text-foreground">{fmtTime(s.t)}</div>
          {signals.map((k) => (
            <div key={k} className="mt-1 flex items-center gap-2 text-[12.5px]">
              <LineKey color={SIGNALS[k].color} />
              <span className="flex-1 truncate text-muted-foreground">{SIGNALS[k].label}</span>
              <span className="text-foreground">
                <span className="num">{fmtNum(s[k], SIGNALS[k].digits)}</span>{" "}
                <span className="text-[11px] text-dim">{SIGNALS[k].unit}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
