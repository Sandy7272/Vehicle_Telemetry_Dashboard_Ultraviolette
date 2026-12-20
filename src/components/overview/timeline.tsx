import { useCallback, useMemo, useState } from "react";
import { RotateCcw, Table2 } from "lucide-react";
import { SIGNALS, TIMELINE_SIGNALS } from "@/config/signals";
import { THRESHOLDS } from "@/config/thresholds";
import { LineKey, Panel, Unit } from "@/components/common/ui-kit";
import {
  TimeChart,
  cursorLeftCss,
  type ChartBand,
  type ChartSeries,
} from "@/components/charts/time-chart";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { eventFocusWindow, RULE_LABELS, type DetectedEvent } from "@/lib/events";
import { fmtNum, fmtTime } from "@/lib/format";
import { sliceWindow, type SignalKey } from "@/lib/metrics";
import { seriesPoints } from "@/lib/series";
import { nearestSample } from "@/lib/telemetry/lookup";
import type { Ride, TimeWindow } from "@/lib/telemetry/types";
import { cn } from "@/lib/utils";
import { useTelemetry } from "@/store/telemetry";

const CHART_H = 84;

function chartOptions(key: SignalKey) {
  if (key === "batteryTempC") {
    return {
      include: [THRESHOLDS.tempHighC],
      thresholds: [{ value: THRESHOLDS.tempHighC, label: `DEMO LIMIT ${THRESHOLDS.tempHighC} °C` }],
    };
  }
  if (key === "powerKw") return { include: [0], zeroLine: true, signedFill: true };
  return {};
}

/** One readout for every signal at the cursor time. */
function Readout({
  ride,
  t,
  window,
  events,
}: {
  ride: Ride;
  t: number;
  window: TimeWindow;
  events: readonly DetectedEvent[];
}) {
  const s = nearestSample(ride.samples, t);
  if (!s) return null;
  const f = (t - window.startS) / Math.max(1e-9, window.endS - window.startS);
  const inEvent = events.find((e) => s.t >= e.onsetS && s.t <= e.endS);
  return (
    <div
      className="pointer-events-none absolute top-8 z-10 w-[244px] border border-border bg-background/95 px-3 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.6)]"
      style={{
        left: cursorLeftCss(t, window),
        transform: f > 0.6 ? "translateX(calc(-100% - 14px))" : "translateX(14px)",
      }}
      role="status"
      aria-live="off"
    >
      <div className="num flex items-baseline justify-between border-b border-border pb-1.5 text-[12px]">
        <span className="text-foreground">{fmtTime(s.t)}</span>
        <span className="text-[10px] text-muted-foreground">elapsed</span>
      </div>
      <dl className="mt-1.5 space-y-1">
        {TIMELINE_SIGNALS.map((k) => {
          const d = SIGNALS[k];
          return (
            <div key={k} className="flex items-center gap-2 text-[11px]">
              <LineKey color={d.color} />
              <dt className="flex-1 truncate text-muted-foreground">{d.label}</dt>
              <dd className="num text-[12px] text-foreground">
                {fmtNum(s[k], d.digits)} <span className="text-muted-foreground">{d.unit}</span>
              </dd>
            </div>
          );
        })}
      </dl>
      {inEvent && (
        <div className="mt-1.5 border-t border-border pt-1.5 text-[11px] text-danger">
          Inside event: {RULE_LABELS[inEvent.ruleId]}
        </div>
      )}
    </div>
  );
}

function SampleTable({ ride, window }: { ride: Ride; window: TimeWindow }) {
  const rows = sliceWindow(ride.samples, window);
  return (
    <div className="max-h-80 overflow-auto border border-border">
      <table className="w-full text-[12px]">
        <caption className="sr-only">Samples in the selected window</caption>
        <thead className="sticky top-0 bg-surface-2 text-left text-muted-foreground">
          <tr>
            <th className="px-2 py-1.5 font-normal">Elapsed</th>
            {TIMELINE_SIGNALS.map((k) => (
              <th key={k} className="px-2 py-1.5 text-right font-normal">
                {SIGNALS[k].label} ({SIGNALS[k].unit})
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="num">
          {rows.map((s) => (
            <tr key={s.t} className="border-t border-border/50">
              <td className="px-2 py-1">{fmtTime(s.t)}</td>
              {TIMELINE_SIGNALS.map((k) => (
                <td key={k} className="px-2 py-1 text-right">
                  {fmtNum(s[k], SIGNALS[k].digits)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Timeline({
  ride,
  full,
  window,
  isZoomed,
  events,
}: {
  ride: Ride;
  full: TimeWindow;
  window: TimeWindow;
  isZoomed: boolean;
  events: readonly DetectedEvent[];
}) {
  const cursorT = useTelemetry((s) => s.cursorTime);
  const setCursor = useTelemetry((s) => s.setCursorTime);
  const setWindow = useTelemetry((s) => s.setTimeWindow);
  const selectedEventId = useTelemetry((s) => s.selectedEventId);
  const focusEvent = useTelemetry((s) => s.focusEvent);
  const hidden = useTelemetry((s) => s.hiddenSignals);
  const toggleSignal = useTelemetry((s) => s.toggleSignal);
  const [showTable, setShowTable] = useState(false);

  const visible = TIMELINE_SIGNALS.filter((k) => !hidden.includes(k));
  const seriesByKey = useMemo(() => {
    const out = {} as Record<SignalKey, ChartSeries[]>;
    for (const k of TIMELINE_SIGNALS) {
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
  }, [ride, window]);
  const bands = useMemo<ChartBand[]>(
    () =>
      events.map((e) => ({
        id: e.id,
        startS: e.onsetS,
        endS: e.endS,
        active: e.id === selectedEventId,
      })),
    [events, selectedEventId],
  );
  const markers = useMemo(() => events.map((e) => e.onsetS), [events]);
  const options = useMemo(
    () => Object.fromEntries(TIMELINE_SIGNALS.map((k) => [k, chartOptions(k)])),
    [],
  );
  const gapS = THRESHOLDS.gapFactor * ride.medianDtS;

  const onBrush = useCallback((w: TimeWindow) => setWindow(w), [setWindow]);
  const onBandClick = useCallback(
    (id: string) => {
      const e = events.find((x) => x.id === id);
      if (e) focusEvent(e, eventFocusWindow(e, full));
    },
    [events, focusEvent, full],
  );

  const cursorVisible =
    cursorT !== null &&
    cursorT >= window.startS &&
    cursorT <= window.endS &&
    ride.samples.length > 0;

  return (
    <Panel
      title="Synchronized timeline"
      bodyClassName="p-0"
      actions={
        <>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Show or hide signals">
            {TIMELINE_SIGNALS.map((k) => {
              const on = !hidden.includes(k);
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleSignal(k)}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 border px-2 text-[11px] transition-colors",
                    on ? "border-border text-foreground" : "border-border/50 text-dim line-through",
                  )}
                >
                  <LineKey color={on ? SIGNALS[k].color : "var(--text-dim)"} />
                  {SIGNALS[k].label}
                </button>
              );
            })}
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowTable((v) => !v)}
            aria-pressed={showTable}
          >
            <Table2 /> {showTable ? "Hide table" : "Table"}
          </Button>
        </>
      }
    >
      <div className="relative px-2 pb-2 pt-3" onPointerLeave={() => setCursor(null)}>
        {ride.samples.length === 0 ? (
          <div className="flex h-[420px] items-center justify-center text-[13px] text-muted-foreground">
            Waiting for the first samples…
          </div>
        ) : visible.length === 0 ? (
          <div className="flex h-[200px] items-center justify-center text-[13px] text-muted-foreground">
            All signals are hidden. Turn one on above.
          </div>
        ) : (
          visible.map((k, i) => {
            const d = SIGNALS[k];
            const last = i === visible.length - 1;
            return (
              <div key={k} className={cn(i > 0 && "mt-1")}>
                <div className="flex items-center gap-2 pl-12 pr-3">
                  <span className="font-display-caps text-[9px] text-muted-foreground">
                    {d.label} <Unit>{d.unit}</Unit>
                  </span>
                  {k === "powerKw" && (
                    <span className="text-[10px] text-dim">+ discharge · − regen</span>
                  )}
                </div>
                <TimeChart
                  series={seriesByKey[k]}
                  window={window}
                  height={CHART_H}
                  digits={d.digits}
                  ariaLabel={`${d.label} in ${d.unit} from ${fmtTime(window.startS)} to ${fmtTime(window.endS)}. Use the table view for values.`}
                  xAxis={last}
                  {...(options[k] ?? {})}
                  bands={bands}
                  {...(last ? { markers } : {})}
                  gapS={gapS}
                  cursorT={cursorT}
                  onCursor={setCursor}
                  onBrush={onBrush}
                  onBandClick={onBandClick}
                />
              </div>
            );
          })
        )}
        {cursorVisible && visible.length > 0 && (
          <Readout ride={ride} t={cursorT!} window={window} events={events} />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-3">
        <span className="font-display-caps text-[9px] text-dim">Window</span>
        <span className="num w-12 text-[11px] text-muted-foreground">{fmtTime(window.startS)}</span>
        <Slider
          className="min-w-[200px] flex-1"
          min={full.startS}
          max={Math.max(full.startS + 1, full.endS)}
          step={1}
          minStepsBetweenThumbs={5}
          value={[window.startS, window.endS]}
          thumbLabels={["Window start", "Window end"]}
          onValueChange={(v) => {
            const [a, b] = v as [number, number];
            setWindow(a <= full.startS && b >= full.endS ? null : { startS: a, endS: b });
          }}
        />
        <span className="num w-12 text-right text-[11px] text-muted-foreground">
          {fmtTime(window.endS)}
        </span>
        <Button variant="outline" size="sm" disabled={!isZoomed} onClick={() => setWindow(null)}>
          <RotateCcw /> Reset zoom
        </Button>
        <span className="w-full text-[11px] text-dim">
          Drag across any chart to zoom all charts and the KPI cards. Click a red band to open that
          event.
        </span>
      </div>
      {showTable && (
        <div className="border-t border-border p-3">
          <SampleTable ride={ride} window={window} />
        </div>
      )}
    </Panel>
  );
}
