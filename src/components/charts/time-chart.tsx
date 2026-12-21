import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import type { Point } from "@/lib/lttb";
import { fmtNum, fmtTime } from "@/lib/format";
import { timeTicks, valueRange } from "@/lib/series";
import type { TimeWindow } from "@/lib/telemetry/types";

/**
 * Lightweight SVG time-series chart. The plot (paths, grid, bands) is memoized and only
 * recomputed when data, window or size change; moving the cursor re-renders just the
 * cursor line and dots. Every chart on a page shares one elapsed-time scale.
 */

export const PLOT_LEFT = 52;
export const PLOT_RIGHT = 16;
const TOP = 8;
const X_AXIS_H = 24;
const AXIS_TEXT = { fontFamily: "var(--font-mono)", fontSize: 12 } as const;

export interface ChartSeries {
  id: string;
  label: string;
  color: string;
  points: readonly Point[];
}

export interface ChartBand {
  id: string;
  startS: number;
  endS: number;
  active?: boolean;
  /** Severity of the event: tints the band. Default critical. */
  tone?: "critical" | "warning" | "info";
}

const BAND_FILL = {
  critical: "var(--danger)",
  warning: "var(--warn)",
  info: "var(--info)",
} as const;

export interface ChartThreshold {
  value: number;
  label: string;
}

export interface TimeChartProps {
  series: readonly ChartSeries[];
  window: TimeWindow;
  /** Plot height in px (the x-axis band is added when shown). */
  height: number;
  digits: number;
  ariaLabel: string;
  xAxis?: boolean;
  /** Values the y-range must include (e.g. a threshold or zero). */
  include?: readonly number[];
  zeroLine?: boolean;
  /** Tint the area between the line and zero in the series colour; regen (below zero) is stronger. */
  signedFill?: boolean;
  thresholds?: readonly ChartThreshold[];
  bands?: readonly ChartBand[];
  /** Steps longer than this break the line (no line drawn across missing data). */
  gapS?: number;
  cursorT: number | null;
  onCursor?: (t: number | null) => void;
  onBrush?: (w: TimeWindow) => void;
  onBandClick?: (id: string) => void;
  /** Event onset markers on the time axis. */
  markers?: readonly number[];
}

export function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      setWidth((prev) => (Math.abs(prev - w) < 0.5 ? prev : w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, width };
}

function niceTicks(lo: number, hi: number, count: number): { ticks: number[]; step: number } {
  const span = hi - lo;
  if (!(span > 0)) return { ticks: [lo], step: 1 };
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step)
    ticks.push(Number(v.toFixed(10)));
  return { ticks, step };
}

/** Index of the point nearest in time (points sorted by t). */
export function nearestIndex(points: readonly Point[], t: number): number {
  if (points.length === 0) return -1;
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid]!.t <= t) lo = mid;
    else hi = mid;
  }
  return Math.abs(points[lo]!.t - t) <= Math.abs(points[hi]!.t - t) ? lo : hi;
}

interface Geometry {
  width: number;
  plotW: number;
  plotH: number;
  lo: number;
  hi: number;
  sx: (t: number) => number;
  sy: (v: number) => number;
}

function useGeometry(props: TimeChartProps, width: number): Geometry {
  const { series, window, height, include } = props;
  return useMemo(() => {
    const values: number[] = [];
    for (const s of series) for (const p of s.points) values.push(p.v);
    const [lo, hi] = valueRange(values, include ?? []);
    const plotW = Math.max(10, width - PLOT_LEFT - PLOT_RIGHT);
    const span = Math.max(1e-9, window.endS - window.startS);
    return {
      width,
      plotW,
      plotH: height,
      lo,
      hi,
      sx: (t: number) => PLOT_LEFT + ((t - window.startS) / span) * plotW,
      sy: (v: number) => TOP + (1 - (v - lo) / (hi - lo)) * height,
    };
  }, [series, window, height, include, width]);
}

function linePath(points: readonly Point[], g: Geometry, gapS: number): string {
  let d = "";
  let prev: Point | null = null;
  for (const p of points) {
    const cmd = prev === null || p.t - prev.t > gapS ? "M" : "L";
    d += `${cmd}${g.sx(p.t).toFixed(1)},${g.sy(p.v).toFixed(1)}`;
    prev = p;
  }
  return d;
}

function areaPath(points: readonly Point[], g: Geometry, gapS: number): string {
  const y0 = g.sy(0).toFixed(1);
  let d = "";
  let run: Point[] = [];
  const flush = () => {
    if (run.length > 1) {
      d += `M${g.sx(run[0]!.t).toFixed(1)},${y0}`;
      for (const p of run) d += `L${g.sx(p.t).toFixed(1)},${g.sy(p.v).toFixed(1)}`;
      d += `L${g.sx(run[run.length - 1]!.t).toFixed(1)},${y0}Z`;
    }
    run = [];
  };
  for (const p of points) {
    const last = run[run.length - 1];
    if (last && p.t - last.t > gapS) flush();
    run.push(p);
  }
  flush();
  return d;
}

interface StaticProps {
  g: Geometry;
  series: readonly ChartSeries[];
  window: TimeWindow;
  digits: number;
  xAxis: boolean;
  zeroLine: boolean;
  signedFill: boolean;
  thresholds: readonly ChartThreshold[];
  bands: readonly ChartBand[];
  markers: readonly number[];
  gapS: number;
  clipId: string;
}

const StaticLayer = memo(function StaticLayer(p: StaticProps) {
  const { g, window } = p;
  const xTicks = timeTicks(window, Math.max(3, Math.floor(g.plotW / 90)));
  const { ticks: yTicks, step } = niceTicks(g.lo, g.hi, 3);
  const yDigits = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
  const bottom = TOP + g.plotH;
  const left = PLOT_LEFT;
  const right = PLOT_LEFT + g.plotW;
  const inWindow = (t: number) => t >= window.startS && t <= window.endS;

  return (
    <g>
      <defs>
        <clipPath id={`${p.clipId}-plot`}>
          <rect x={left} y={TOP - 2} width={g.plotW} height={g.plotH + 4} />
        </clipPath>
        {p.signedFill && (
          <>
            <clipPath id={`${p.clipId}-pos`}>
              <rect x={left} y={TOP} width={g.plotW} height={Math.max(0, g.sy(0) - TOP)} />
            </clipPath>
            <clipPath id={`${p.clipId}-neg`}>
              <rect x={left} y={g.sy(0)} width={g.plotW} height={Math.max(0, bottom - g.sy(0))} />
            </clipPath>
          </>
        )}
      </defs>

      {/* Grid: faint solid hairlines; no frame around the plot. */}
      {yTicks.map((v) => (
        <line
          key={`gy${v}`}
          x1={left}
          x2={right}
          y1={g.sy(v)}
          y2={g.sy(v)}
          stroke="var(--grid)"
          strokeWidth={1}
        />
      ))}
      {xTicks.map((t) => (
        <line
          key={`gx${t}`}
          x1={g.sx(t)}
          x2={g.sx(t)}
          y1={TOP}
          y2={bottom}
          stroke="var(--grid)"
          strokeWidth={1}
        />
      ))}
      <line x1={left} x2={right} y1={bottom} y2={bottom} stroke="var(--grid)" strokeWidth={1} />

      {yTicks.map((v) => (
        <text
          key={`ty${v}`}
          x={left - 10}
          y={g.sy(v)}
          dy="0.32em"
          textAnchor="end"
          fill="var(--text-dim)"
          style={AXIS_TEXT}
        >
          {fmtNum(v, yDigits)}
        </text>
      ))}
      {p.xAxis &&
        xTicks.map((t) => (
          <text
            key={`tx${t}`}
            x={g.sx(t)}
            y={bottom + 17}
            textAnchor="middle"
            fill="var(--text-dim)"
            style={AXIS_TEXT}
          >
            {fmtTime(t)}
          </text>
        ))}

      <g clipPath={`url(#${p.clipId}-plot)`}>
        {/* Event intervals. */}
        {p.bands.map((b) => {
          const x0 = g.sx(Math.max(b.startS, window.startS));
          const x1 = g.sx(Math.min(b.endS, window.endS));
          if (b.endS < window.startS || b.startS > window.endS) return null;
          const w = Math.max(3, x1 - x0);
          const bx = x0 - (w - (x1 - x0)) / 2;
          const fill = BAND_FILL[b.tone ?? "critical"];
          return (
            <g key={b.id}>
              {/* Event interval: a light severity tint with a thin marker along the top. */}
              <rect
                x={bx}
                y={TOP}
                width={w}
                height={g.plotH}
                fill={fill}
                fillOpacity={b.active ? 0.12 : 0.07}
              />
              <rect
                x={bx}
                y={TOP}
                width={w}
                height={b.active ? 3 : 2}
                fill={fill}
                fillOpacity={b.active ? 1 : 0.75}
              />
              {b.active && (
                <>
                  <line x1={bx} x2={bx} y1={TOP} y2={bottom} stroke={fill} strokeOpacity={0.6} />
                  <line
                    x1={bx + w}
                    x2={bx + w}
                    y1={TOP}
                    y2={bottom}
                    stroke={fill}
                    strokeOpacity={0.6}
                  />
                </>
              )}
            </g>
          );
        })}

        {p.zeroLine && g.lo < 0 && g.hi > 0 && (
          <line
            x1={left}
            x2={right}
            y1={g.sy(0)}
            y2={g.sy(0)}
            stroke="var(--muted-foreground)"
            strokeOpacity={0.35}
          />
        )}

        {p.signedFill &&
          p.series.map((s) => {
            const d = areaPath(s.points, g, p.gapS);
            return (
              <g key={`fill-${s.id}`}>
                <path d={d} fill={s.color} fillOpacity={0.1} clipPath={`url(#${p.clipId}-pos)`} />
                <path d={d} fill={s.color} fillOpacity={0.3} clipPath={`url(#${p.clipId}-neg)`} />
              </g>
            );
          })}

        {p.series.map((s) => (
          <path
            key={s.id}
            d={linePath(s.points, g, p.gapS)}
            fill="none"
            stroke={s.color}
            strokeWidth={1.75}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}

        {p.thresholds.map((th) => {
          const y = g.sy(th.value);
          const w = th.label.length * 6.6 + 12;
          const above = y - TOP > 24;
          return (
            <g key={`th${th.value}`}>
              <line
                x1={left}
                x2={right}
                y1={y}
                y2={y}
                stroke="var(--threshold)"
                strokeOpacity={0.7}
                strokeWidth={1}
                strokeDasharray="5 4"
              />
              {/* Label tag at the right end, above the line when there is room. */}
              <rect
                x={right - w - 4}
                y={above ? y - 22 : y + 4}
                width={w}
                height={18}
                rx={4}
                fill="var(--surface-2)"
                stroke="var(--border-strong)"
              />
              <text
                x={right - w / 2 - 4}
                y={above ? y - 13 : y + 13}
                dy="0.34em"
                textAnchor="middle"
                fill="var(--threshold)"
                style={{ fontFamily: "var(--font-sans)", fontSize: 12, fontWeight: 500 }}
              >
                {th.label}
              </text>
            </g>
          );
        })}
      </g>

      {/* Event onset markers on the time axis. */}
      {p.markers.filter(inWindow).map((t) => (
        <path
          key={`m${t}`}
          d={`M${g.sx(t) - 4},${bottom + 5}L${g.sx(t) + 4},${bottom + 5}L${g.sx(t)},${bottom}Z`}
          fill="var(--muted-foreground)"
        />
      ))}
    </g>
  );
});

const EMPTY: readonly never[] = [];

export function TimeChart(props: TimeChartProps) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const clipId = useId().replace(/:/g, "");
  const g = useGeometry(props, width);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [brush, setBrush] = useState<{ x0: number; x1: number } | null>(null);
  const xAxis = props.xAxis ?? false;
  const total = TOP + props.height + (xAxis ? X_AXIS_H : 8);
  const gapS = props.gapS ?? Infinity;
  const { onCursor, onBrush, onBandClick, window, series, bands } = props;

  const localX = useCallback(
    (e: PointerEvent) => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return PLOT_LEFT;
      return Math.min(PLOT_LEFT + g.plotW, Math.max(PLOT_LEFT, e.clientX - rect.left));
    },
    [g.plotW],
  );
  const invert = useCallback(
    (x: number) => window.startS + ((x - PLOT_LEFT) / g.plotW) * (window.endS - window.startS),
    [window, g.plotW],
  );
  const snap = useCallback(
    (t: number) => {
      const pts = series[0]?.points;
      if (!pts || pts.length === 0) return Math.round(t);
      return pts[nearestIndex(pts, t)]!.t;
    },
    [series],
  );

  const onMove = (e: PointerEvent) => {
    const x = localX(e);
    onCursor?.(snap(invert(x)));
    if (brush) setBrush({ ...brush, x1: x });
  };
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const x = localX(e);
    setBrush({ x0: x, x1: x });
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const onUp = (e: PointerEvent) => {
    const b = brush;
    setBrush(null);
    if (!b) return;
    if (Math.abs(b.x1 - b.x0) > 6 && onBrush) {
      const a = invert(Math.min(b.x0, b.x1));
      const z = invert(Math.max(b.x0, b.x1));
      onBrush({ startS: Math.floor(a), endS: Math.ceil(z) });
      return;
    }
    if (onBandClick) {
      const t = invert(localX(e));
      const hit = bands?.find((band) => t >= band.startS - 2 && t <= band.endS + 2);
      if (hit) onBandClick(hit.id);
    }
  };

  const cursorIn =
    props.cursorT !== null &&
    props.cursorT >= window.startS &&
    props.cursorT <= window.endS &&
    width > 0;

  return (
    <div ref={ref} className="relative w-full" style={{ height: total }}>
      {width > 0 && (
        <svg
          ref={svgRef}
          width={width}
          height={total}
          role="img"
          aria-label={props.ariaLabel}
          className="block select-none"
        >
          <StaticLayer
            g={g}
            series={series}
            window={window}
            digits={props.digits}
            xAxis={xAxis}
            zeroLine={props.zeroLine ?? false}
            signedFill={props.signedFill ?? false}
            thresholds={props.thresholds ?? EMPTY}
            bands={bands ?? EMPTY}
            markers={props.markers ?? EMPTY}
            gapS={gapS}
            clipId={clipId}
          />

          {brush && Math.abs(brush.x1 - brush.x0) > 1 && (
            <rect
              x={Math.min(brush.x0, brush.x1)}
              y={TOP}
              width={Math.abs(brush.x1 - brush.x0)}
              height={props.height}
              fill="var(--primary)"
              fillOpacity={0.08}
              stroke="var(--primary)"
              strokeOpacity={0.45}
            />
          )}

          {cursorIn && (
            <g pointerEvents="none">
              <line
                x1={g.sx(props.cursorT!)}
                x2={g.sx(props.cursorT!)}
                y1={TOP}
                y2={TOP + props.height}
                stroke="var(--foreground)"
                strokeOpacity={0.5}
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              {series.map((s) => {
                const i = nearestIndex(s.points, props.cursorT!);
                const p = s.points[i];
                if (!p || Math.abs(p.t - props.cursorT!) > Math.max(2, gapS)) return null;
                return (
                  <circle
                    key={s.id}
                    cx={g.sx(p.t)}
                    cy={g.sy(p.v)}
                    r={4}
                    fill={s.color}
                    stroke="var(--surface)"
                    strokeWidth={2}
                  />
                );
              })}
            </g>
          )}

          {(onCursor || onBrush || onBandClick) && (
            <rect
              x={PLOT_LEFT}
              y={0}
              width={g.plotW}
              height={TOP + props.height + 4}
              fill="transparent"
              style={{ cursor: onBrush ? "crosshair" : "default", touchAction: "pan-y" }}
              onPointerMove={onMove}
              onPointerDown={onDown}
              onPointerUp={onUp}
              onPointerLeave={() => {
                if (!brush) onCursor?.(null);
              }}
            />
          )}
        </svg>
      )}
    </div>
  );
}

/** Horizontal position of time t as a CSS calc() inside a chart of the same window. */
export function cursorLeftCss(t: number, window: TimeWindow): string {
  const f = Math.min(
    1,
    Math.max(0, (t - window.startS) / Math.max(1e-9, window.endS - window.startS)),
  );
  return `calc(${PLOT_LEFT}px + (100% - ${PLOT_LEFT + PLOT_RIGHT}px) * ${f.toFixed(5)})`;
}
