import { useId, useMemo } from "react";
import type { DetectedEvent } from "@/lib/events";
import { fmtTime } from "@/lib/format";
import type { Point } from "@/lib/lttb";
import { valueRange } from "@/lib/series";
import type { TimeWindow } from "@/lib/telemetry/types";
import { cn } from "@/lib/utils";

const H = 32;

/**
 * A small trend line for a metric card. Stretches to the card width (viewBox with
 * non-scaling strokes). Values come from the store via the same series helpers as
 * the main charts; nothing is smoothed.
 */
export function Sparkline(props: {
  points: readonly Point[];
  window: TimeWindow;
  color: string;
  ariaLabel: string;
  /** Dashed reference lines (a demo threshold, zero). */
  refs?: readonly number[];
  /** Tint the area under the line (or between line and zero when signed). */
  fill?: boolean;
  signed?: boolean;
  /** Mark one point, e.g. the peak. */
  mark?: Point | null;
  className?: string;
}) {
  const id = useId().replace(/:/g, "");
  const { points, window } = props;
  const geo = useMemo(() => {
    const vals = points.map((p) => p.v);
    const [lo, hi] = valueRange(vals, props.refs ?? (props.signed ? [0] : []));
    const span = Math.max(1e-9, window.endS - window.startS);
    const sx = (t: number) => ((t - window.startS) / span) * 100;
    const sy = (v: number) => 2 + (1 - (v - lo) / (hi - lo)) * (H - 4);
    let d = "";
    for (let i = 0; i < points.length; i++) {
      const p = points[i]!;
      d += `${i === 0 ? "M" : "L"}${sx(p.t).toFixed(2)},${sy(p.v).toFixed(2)}`;
    }
    const base = props.signed ? sy(0) : H;
    const first = points[0];
    const last = points[points.length - 1];
    const area =
      first && last
        ? `${d}L${sx(last.t).toFixed(2)},${base}L${sx(first.t).toFixed(2)},${base}Z`
        : "";
    return { d, area, sx, sy };
  }, [points, window, props.refs, props.signed]);

  if (points.length < 2) {
    return (
      <div className={cn("h-8 rounded bg-surface-2/40", props.className)} aria-hidden="true" />
    );
  }
  return (
    <svg
      viewBox={`0 0 100 ${H}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={props.ariaLabel}
      className={cn("block h-8 w-full overflow-visible", props.className)}
    >
      {props.fill && (
        <>
          <defs>
            <linearGradient id={`${id}-g`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={props.color} stopOpacity={0.22} />
              <stop offset="1" stopColor={props.color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <path d={geo.area} fill={`url(#${id}-g)`} />
        </>
      )}
      {(props.refs ?? []).map((v) => (
        <line
          key={v}
          x1={0}
          x2={100}
          y1={geo.sy(v)}
          y2={geo.sy(v)}
          stroke="var(--threshold)"
          strokeOpacity={0.55}
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <path
        d={geo.d}
        fill="none"
        stroke={props.color}
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      {props.mark && (
        <line
          x1={geo.sx(props.mark.t)}
          x2={geo.sx(props.mark.t)}
          y1={geo.sy(props.mark.v) - 3}
          y2={geo.sy(props.mark.v) + 3}
          stroke={props.color}
          strokeWidth={5}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}

const SEV_FILL: Record<DetectedEvent["severity"], string> = {
  critical: "var(--danger)",
  warning: "var(--warn)",
  info: "var(--info)",
};

/** The window as a track with each event interval marked in its severity colour. */
export function EventStrip({
  events,
  window,
  className,
}: {
  events: readonly DetectedEvent[];
  window: TimeWindow;
  className?: string;
}) {
  const span = Math.max(1e-9, window.endS - window.startS);
  const pct = (t: number) => Math.min(100, Math.max(0, ((t - window.startS) / span) * 100));
  return (
    <div className={cn("flex h-8 flex-col justify-center gap-1", className)} aria-hidden="true">
      <div className="relative h-2 overflow-hidden rounded-full bg-surface-2">
        {events.map((e) => {
          const a = pct(e.onsetS);
          const b = pct(e.endS);
          return (
            <span
              key={e.id}
              className="absolute inset-y-0 rounded-full"
              style={{
                left: `${a}%`,
                width: `max(4px, ${b - a}%)`,
                background: SEV_FILL[e.severity],
              }}
            />
          );
        })}
      </div>
      <div className="num flex justify-between text-[10.5px] text-dim">
        <span>{fmtTime(window.startS)}</span>
        <span>{fmtTime(window.endS)}</span>
      </div>
    </div>
  );
}
