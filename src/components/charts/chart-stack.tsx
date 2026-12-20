import { useMemo } from "react";
import { SIGNALS } from "@/config/signals";
import { THRESHOLDS } from "@/config/thresholds";
import { LineKey, Unit } from "@/components/common/ui-kit";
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
      thresholds: [{ value: THRESHOLDS.tempHighC, label: `DEMO LIMIT ${THRESHOLDS.tempHighC} °C` }],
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
          <div key={k} className={i > 0 ? "mt-2" : ""}>
            <div className="flex items-center gap-2 pl-12">
              <span className="font-display-caps text-[9px] text-muted-foreground">
                {d.label} <Unit>{d.unit}</Unit>
              </span>
              {k === "powerKw" && (
                <span className="text-[10px] text-dim">+ discharge · − regen</span>
              )}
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
          className="pointer-events-none absolute top-6 z-10 w-[230px] border border-border bg-background/95 px-3 py-2"
          style={{
            left: cursorLeftCss(s.t, window),
            transform: f > 0.6 ? "translateX(calc(-100% - 14px))" : "translateX(14px)",
          }}
        >
          <div className="num border-b border-border pb-1 text-[12px] text-foreground">
            {fmtTime(s.t)}
          </div>
          {signals.map((k) => (
            <div key={k} className="mt-1 flex items-center gap-2 text-[11px]">
              <LineKey color={SIGNALS[k].color} />
              <span className="flex-1 truncate text-muted-foreground">{SIGNALS[k].label}</span>
              <span className="num text-[12px] text-foreground">
                {fmtNum(s[k], SIGNALS[k].digits)}{" "}
                <span className="text-muted-foreground">{SIGNALS[k].unit}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
