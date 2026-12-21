import { useCallback, useMemo, useState } from "react";
import { Activity, Maximize2, MousePointerClick, RotateCcw, Table2 } from "lucide-react";
import { SIGNALS, TIMELINE_SIGNALS } from "@/config/signals";
import { THRESHOLDS } from "@/config/thresholds";
import { LineKey, Panel, Segmented, SeverityDot, StatusBadge } from "@/components/common/ui-kit";
import {
  TimeChart,
  cursorLeftCss,
  type ChartBand,
  type ChartSeries,
} from "@/components/charts/time-chart";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Slider } from "@/components/ui/slider";
import { eventFocusWindow, RULE_LABELS, type DetectedEvent } from "@/lib/events";
import { fmtNum, fmtTime, fmtWindow } from "@/lib/format";
import { signalStats, sliceWindow, type SignalKey } from "@/lib/metrics";
import { seriesPoints } from "@/lib/series";
import { nearestSample } from "@/lib/telemetry/lookup";
import type { Ride, TimeWindow } from "@/lib/telemetry/types";
import { cn } from "@/lib/utils";
import { useTelemetry } from "@/store/telemetry";

/** Plot height by how many signals are shown: fewer signals, taller charts. */
function plotHeight(count: number, expanded: boolean): number {
  if (expanded) return [0, 420, 280, 200, 150, 122][count] ?? 122;
  return [0, 260, 200, 158, 128, 112][count] ?? 112;
}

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

/** Every signal at the cursor, floating beside it. */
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
      className="pointer-events-none absolute top-9 z-10 w-[248px] rounded-lg border border-border-strong bg-surface-2/95 px-3 py-2.5 shadow-[var(--shadow-pop)] backdrop-blur-sm"
      style={{
        left: cursorLeftCss(t, window),
        transform: f > 0.6 ? "translateX(calc(-100% - 16px))" : "translateX(16px)",
      }}
      role="status"
      aria-live="off"
    >
      <div className="flex items-baseline justify-between pb-1.5 text-[12px]">
        <span className="num text-[13px] font-medium text-foreground">{fmtTime(s.t)}</span>
        <span className="text-dim">elapsed</span>
      </div>
      <dl className="space-y-1">
        {TIMELINE_SIGNALS.map((k) => {
          const d = SIGNALS[k];
          return (
            <div key={k} className="flex items-center gap-2 text-[12.5px]">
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
        <div className="mt-2 flex items-center gap-1.5 border-t border-border pt-2 text-[12px] text-foreground">
          <SeverityDot severity={inEvent.severity} />
          Inside event: {RULE_LABELS[inEvent.ruleId]}
        </div>
      )}
    </div>
  );
}

/** Raw samples in the window, for exact values and screen readers. */
function SampleTable({ ride, window }: { ride: Ride; window: TimeWindow }) {
  const rows = sliceWindow(ride.samples, window);
  return (
    <div className="max-h-80 overflow-auto rounded-lg border border-border">
      <table className="w-full text-[13px]">
        <caption className="sr-only">Samples in the selected window</caption>
        <thead className="sticky top-0 z-[1] bg-surface-2 text-left text-[12px] text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">Elapsed</th>
            {TIMELINE_SIGNALS.map((k) => (
              <th key={k} className="px-3 py-2 text-right font-medium">
                {SIGNALS[k].label} <span className="font-normal text-dim">{SIGNALS[k].unit}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="num">
          {rows.map((s) => (
            <tr key={s.t} className="border-t border-border/70 hover:bg-surface-2/60">
              <td className="px-3 py-1.5 text-muted-foreground">{fmtTime(s.t)}</td>
              {TIMELINE_SIGNALS.map((k) => (
                <td key={k} className="px-3 py-1.5 text-right text-foreground">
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

/** Stacked charts on one elapsed-time axis, with a shared cursor and one readout. */
function TelemetryCharts({
  ride,
  full,
  window,
  events,
  visible,
  expanded,
}: {
  ride: Ride;
  full: TimeWindow;
  window: TimeWindow;
  events: readonly DetectedEvent[];
  visible: SignalKey[];
  expanded: boolean;
}) {
  const cursorT = useTelemetry((s) => s.cursorTime);
  const setCursor = useTelemetry((s) => s.setCursorTime);
  const setWindow = useTelemetry((s) => s.setTimeWindow);
  const selectedEventId = useTelemetry((s) => s.selectedEventId);
  const focusEvent = useTelemetry((s) => s.focusEvent);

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
  const stats = useMemo(
    () =>
      Object.fromEntries(TIMELINE_SIGNALS.map((k) => [k, signalStats(ride.samples, k, window)])),
    [ride, window],
  );
  const bands = useMemo<ChartBand[]>(
    () =>
      events.map((e) => ({
        id: e.id,
        startS: e.onsetS,
        endS: e.endS,
        active: e.id === selectedEventId,
        tone: e.severity,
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
  const height = plotHeight(visible.length, expanded);

  if (ride.samples.length === 0) {
    return (
      <div className="flex h-[420px] items-center justify-center text-[13px] text-muted-foreground">
        Waiting for the first samples…
      </div>
    );
  }
  if (visible.length === 0) {
    return (
      <div className="flex h-[220px] flex-col items-center justify-center gap-1 text-center">
        <div className="text-[14px] font-medium text-foreground">All signals are hidden</div>
        <div className="text-[13px] text-muted-foreground">
          Turn one on with the signal selector above.
        </div>
      </div>
    );
  }
  return (
    <div className="relative" onPointerLeave={() => setCursor(null)}>
      {visible.map((k, i) => {
        const d = SIGNALS[k];
        const st = stats[k];
        const last = i === visible.length - 1;
        return (
          <div key={k} className={cn("px-2 pt-2", i > 0 && "border-t border-border/60")}>
            <div className="flex h-6 items-center gap-2 pl-[52px] pr-4 text-[13px]">
              <LineKey color={d.color} />
              <span className="font-medium text-foreground">{d.label}</span>
              <span className="text-dim">{d.unit}</span>
              {k === "powerKw" && (
                <span className="hidden text-[12px] text-dim sm:inline">+ discharge · − regen</span>
              )}
              <span className="ml-auto flex items-baseline gap-3">
                {st && !atCursor && (
                  <span className="hidden text-[12px] text-dim md:inline">
                    Range{" "}
                    <span className="num text-muted-foreground">
                      {fmtNum(st.min, d.digits)} – {fmtNum(st.max, d.digits)}
                    </span>
                  </span>
                )}
                {atCursor && (
                  <span className="num text-[13px] font-medium text-foreground">
                    {fmtNum(atCursor[k], d.digits)}
                  </span>
                )}
              </span>
            </div>
            <TimeChart
              series={seriesByKey[k]}
              window={window}
              height={height}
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
      })}
      {cursorVisible && <Readout ride={ride} t={cursorT!} window={window} events={events} />}
    </div>
  );
}

/** Time window slider with the zoom state and a reset. */
function WindowBar({
  full,
  window,
  isZoomed,
}: {
  full: TimeWindow;
  window: TimeWindow;
  isZoomed: boolean;
}) {
  const setWindow = useTelemetry((s) => s.setTimeWindow);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-4 py-3">
      <span className="text-[13px] font-medium text-muted-foreground">Time window</span>
      <span className="num w-12 text-[13px] text-foreground">{fmtTime(window.startS)}</span>
      <Slider
        className="min-w-[180px] flex-1"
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
      <span className="num w-12 text-right text-[13px] text-foreground">
        {fmtTime(window.endS)}
      </span>
      <Button variant="outline" size="sm" disabled={!isZoomed} onClick={() => setWindow(null)}>
        <RotateCcw /> Reset zoom
      </Button>
      <span className="hidden items-center gap-1.5 text-[12px] text-dim 2xl:inline-flex">
        <MousePointerClick className="h-3.5 w-3.5" aria-hidden="true" />
        Drag across a chart to zoom · click a shaded band to open its event
      </span>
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
  const hidden = useTelemetry((s) => s.hiddenSignals);
  const toggleSignal = useTelemetry((s) => s.toggleSignal);
  const [showTable, setShowTable] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const visible = TIMELINE_SIGNALS.filter((k) => !hidden.includes(k));

  const signalPicker = (
    <Segmented
      size="sm"
      ariaLabel="Show or hide signals"
      options={TIMELINE_SIGNALS.map((k) => ({
        value: k,
        label: (
          <>
            <LineKey color={hidden.includes(k) ? "var(--text-dim)" : SIGNALS[k].color} />
            {SIGNALS[k].short}
          </>
        ),
        title: `${hidden.includes(k) ? "Show" : "Hide"} ${SIGNALS[k].label}`,
      }))}
      values={visible}
      onToggle={toggleSignal}
    />
  );

  return (
    <>
      <Panel
        icon={Activity}
        title="Telemetry"
        description={
          isZoomed
            ? `Zoomed to ${fmtWindow(window.startS, window.endS)} of ${fmtWindow(full.startS, full.endS)}`
            : "Shared elapsed-time axis across every signal"
        }
        bodyClassName="p-0"
        actions={
          <>
            {isZoomed && <StatusBadge tone="accent">Zoomed</StatusBadge>}
            {signalPicker}
            <Button
              variant="ghost"
              size="xs"
              onClick={() => setShowTable((v) => !v)}
              aria-pressed={showTable}
              className={cn(showTable && "bg-surface-2 text-foreground")}
            >
              <Table2 /> Data
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => setExpanded(true)}
              aria-label="Expand charts"
              title="Expand charts"
            >
              <Maximize2 />
            </Button>
          </>
        }
      >
        <TelemetryCharts
          ride={ride}
          full={full}
          window={window}
          events={events}
          visible={visible}
          expanded={false}
        />
        <WindowBar full={full} window={window} isZoomed={isZoomed} />
        {showTable && (
          <div className="border-t border-border p-4">
            <SampleTable ride={ride} window={window} />
          </div>
        )}
      </Panel>

      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent className="flex max-h-[94vh] w-[min(1600px,96vw)] max-w-none flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="flex flex-row flex-wrap items-center gap-3 space-y-0 border-b border-border px-5 py-3.5 pr-14">
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-[16px] font-semibold">
                Telemetry · {ride.label}
              </DialogTitle>
              <DialogDescription className="text-[12px]">
                {fmtWindow(window.startS, window.endS)} · drag to zoom, Esc to close
              </DialogDescription>
            </div>
            {signalPicker}
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <TelemetryCharts
              ride={ride}
              full={full}
              window={window}
              events={events}
              visible={visible}
              expanded
            />
          </div>
          <WindowBar full={full} window={window} isZoomed={isZoomed} />
        </DialogContent>
      </Dialog>
    </>
  );
}
