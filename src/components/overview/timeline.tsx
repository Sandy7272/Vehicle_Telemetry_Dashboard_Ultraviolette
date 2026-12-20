import { useCallback, useMemo, useState } from "react";
import { RotateCcw, Table2 } from "lucide-react";
import { SIGNALS, TIMELINE_SIGNALS } from "@/config/signals";
import { THRESHOLDS } from "@/config/thresholds";
import { LineKey, Panel, Segmented, SeverityDot } from "@/components/common/ui-kit";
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

/** Plot height: with its 20px header each chart is ~140px, so five fit on a 1080p screen. */
const CHART_H = 106;

function chartOptions(key: SignalKey) {
  if (key === "batteryTempC") {
    return {
      include: [THRESHOLDS.tempHighC],
      thresholds: [{ value: THRESHOLDS.tempHighC, label: `Demo limit ${THRESHOLDS.tempHighC} °C` }],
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
      className="pointer-events-none absolute top-8 z-10 w-[236px] rounded-md border border-border bg-surface-2/95 px-3 py-2 shadow-xl backdrop-blur-sm"
      style={{
        left: cursorLeftCss(t, window),
        transform: f > 0.6 ? "translateX(calc(-100% - 14px))" : "translateX(14px)",
      }}
      role="status"
      aria-live="off"
    >
      <div className="flex items-baseline justify-between pb-1 text-[12px]">
        <span className="num text-foreground">{fmtTime(s.t)}</span>
        <span className="text-[11px] text-dim">elapsed</span>
      </div>
      <dl className="space-y-0.5">
        {TIMELINE_SIGNALS.map((k) => {
          const d = SIGNALS[k];
          return (
            <div key={k} className="flex items-center gap-2 text-[12px]">
              <LineKey color={d.color} />
              <dt className="flex-1 truncate text-muted-foreground">{d.label}</dt>
              <dd className="text-foreground">
                <span className="num">{fmtNum(s[k], d.digits)}</span>{" "}
                <span className="text-[11px] text-dim">{d.unit}</span>
              </dd>
            </div>
          );
        })}
      </dl>
      {inEvent && (
        <div className="mt-1.5 flex items-center gap-1.5 border-t border-border pt-1.5 text-[12px] text-muted-foreground">
          <SeverityDot severity={inEvent.severity} />
          Inside event: {RULE_LABELS[inEvent.ruleId]}
        </div>
      )}
    </div>
  );
}

function SampleTable({ ride, window }: { ride: Ride; window: TimeWindow }) {
  const rows = sliceWindow(ride.samples, window);
  return (
    <div className="max-h-80 overflow-auto rounded-md bg-background/40">
      <table className="w-full text-[12px]">
        <caption className="sr-only">Samples in the selected window</caption>
        <thead className="sticky top-0 bg-surface-2 text-left text-muted-foreground">
          <tr>
            <th className="px-3 py-1.5 font-medium">Elapsed</th>
            {TIMELINE_SIGNALS.map((k) => (
              <th key={k} className="px-3 py-1.5 text-right font-medium">
                {SIGNALS[k].label} <span className="font-normal text-dim">{SIGNALS[k].unit}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="num">
          {rows.map((s) => (
            <tr key={s.t} className="border-t border-grid hover:bg-surface-2/50">
              <td className="px-3 py-1 text-muted-foreground">{fmtTime(s.t)}</td>
              {TIMELINE_SIGNALS.map((k) => (
                <td key={k} className="px-3 py-1 text-right">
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

  const atCursor = cursorVisible ? nearestSample(ride.samples, cursorT!) : null;

  return (
    <Panel
      title="Signals"
      bodyClassName="px-0 pb-0"
      actions={
        <>
          <Segmented
            ariaLabel="Show or hide signals"
            options={TIMELINE_SIGNALS.map((k) => ({
              value: k,
              label: (
                <>
                  <LineKey color={hidden.includes(k) ? "var(--text-dim)" : SIGNALS[k].color} />
                  {SIGNALS[k].short}
                </>
              ),
              title: SIGNALS[k].label,
            }))}
            values={TIMELINE_SIGNALS.filter((k) => !hidden.includes(k))}
            onToggle={toggleSignal}
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowTable((v) => !v)}
            aria-pressed={showTable}
            className={cn(showTable && "bg-surface-2 text-foreground")}
          >
            <Table2 /> Table
          </Button>
        </>
      }
    >
      <div className="relative" onPointerLeave={() => setCursor(null)}>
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
              <div key={k} className={cn("px-2", i > 0 && "border-t border-grid")}>
                <div className="flex h-5 items-center gap-2 pl-10 pr-2 pt-1 text-[12px]">
                  <span className="font-medium text-foreground">{d.label}</span>
                  <span className="text-dim">· {d.unit}</span>
                  {k === "powerKw" && (
                    <span className="text-[11px] text-dim">(+ discharge, − regen)</span>
                  )}
                  <span className="num ml-auto text-[12px] text-foreground">
                    {atCursor ? fmtNum(atCursor[k], d.digits) : <span className="text-dim">—</span>}
                  </span>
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

      <div className="flex flex-wrap items-center gap-3 border-t border-grid px-4 py-2.5">
        <span className="text-[12px] text-muted-foreground">Window</span>
        <span className="num w-11 text-[12px] text-foreground">{fmtTime(window.startS)}</span>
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
        <span className="num w-11 text-right text-[12px] text-foreground">
          {fmtTime(window.endS)}
        </span>
        <Button variant="ghost" size="sm" disabled={!isZoomed} onClick={() => setWindow(null)}>
          <RotateCcw /> Reset zoom
        </Button>
        <span className="w-full text-[12px] text-dim">
          Drag across a chart to zoom every chart and the KPIs. Click an event band to select it.
        </span>
      </div>
      {showTable && (
        <div className="border-t border-grid p-3">
          <SampleTable ride={ride} window={window} />
        </div>
      )}
    </Panel>
  );
}
