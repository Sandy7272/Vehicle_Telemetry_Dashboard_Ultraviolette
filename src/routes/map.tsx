import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Activity,
  ArrowUpRight,
  Bike,
  Map as MapIcon,
  MapPin,
  MapPinOff,
  Pause,
  Play,
  RotateCcw,
  TriangleAlert,
} from "lucide-react";
import { ChartStack } from "@/components/charts/chart-stack";
import { SampleInspector } from "@/components/common/sample-inspector";
import {
  DataGate,
  EmptyState,
  MetaChip,
  PageHeader,
  Panel,
  Segmented,
  SeverityTag,
  Unit,
} from "@/components/common/ui-kit";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { useSelection } from "@/hooks/use-selection";
import { RULE_LABELS, type DetectedEvent } from "@/lib/events";
import { fmtTime } from "@/lib/format";
import { MAP_LEGENDS, hasPosition, type MapSignal } from "@/lib/geo";
import type { SignalKey } from "@/lib/metrics";
import { nearestSample } from "@/lib/telemetry/lookup";
import { cn } from "@/lib/utils";
import { useTelemetry } from "@/store/telemetry";
import { BAND_COLORS } from "@/components/map/band-colors";
import { peakText } from "@/components/overview/event-summary";

// Leaflet needs `window` at import time: load it in the browser only.
const RouteMap = lazy(() => import("@/components/map/route-map"));

export const Route = createFileRoute("/map")({
  head: () => ({ meta: [{ title: "Map Replay · Motor Lab · Vehicle Telemetry" }] }),
  component: () => (
    <DataGate>
      <MapPage />
    </DataGate>
  ),
});

const RATES = [1, 5, 10, 20];
const CHARTS: SignalKey[] = ["speedKmh", "batteryTempC", "powerKw"];
const MAP_CHANNELS: SignalKey[] = ["speedKmh", "motorRpm", "batteryTempC", "powerKw", "socPct"];

function MapPage() {
  const { ride, full, events } = useSelection();
  const cursorT = useTelemetry((s) => s.cursorTime);
  const setCursor = useTelemetry((s) => s.setCursorTime);
  const selectEvent = useTelemetry((s) => s.selectEvent);
  const selectedEventId = useTelemetry((s) => s.selectedEventId);
  const [signal, setSignal] = useState<MapSignal>("speed");
  const [mounted, setMounted] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(10);
  const [focusKey, setFocusKey] = useState(0);
  const raf = useRef<number | null>(null);

  useEffect(() => setMounted(true), []);

  // Playback: advance the shared cursor in real time × rate.
  useEffect(() => {
    if (!playing || !ride) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      const st = useTelemetry.getState();
      const from = st.cursorTime ?? full.startS;
      const t = Math.min(full.endS, from + dt * rate);
      st.setCursorTime(Math.round(t * 10) / 10);
      if (t >= full.endS) {
        setPlaying(false);
        return;
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    };
  }, [playing, rate, ride, full]);

  const onHover = useCallback(
    (t: number | null) => {
      if (playing || pinned) return;
      setHovering(t !== null);
      setCursor(t);
    },
    [playing, pinned, setCursor],
  );
  const onPick = useCallback(
    (t: number | null) => {
      setPinned(t !== null);
      setHovering(false);
      setCursor(t);
    },
    [setCursor],
  );
  /** Go to an event: pin the cursor at its peak (or onset) and pan the map there. */
  const goToEvent = useCallback(
    (e: DetectedEvent) => {
      setPlaying(false);
      setPinned(true);
      setHovering(false);
      selectEvent(e.id);
      setCursor(e.peakAtS ?? e.onsetS);
      setFocusKey((k) => k + 1);
    },
    [selectEvent, setCursor],
  );

  const sample = useMemo(
    () => (ride && cursorT !== null ? nearestSample(ride.samples, cursorT) : null),
    [ride, cursorT],
  );
  const bands = useMemo(
    () =>
      events.map((e) => ({
        id: e.id,
        startS: e.onsetS,
        endS: e.endS,
        tone: e.severity,
        active: e.id === selectedEventId,
      })),
    [events, selectedEventId],
  );
  const markers = useMemo(() => events.map((e) => e.onsetS), [events]);
  const gps = useMemo(() => {
    if (!ride) return { valid: 0, total: 0 };
    return { valid: ride.samples.filter(hasPosition).length, total: ride.samples.length };
  }, [ride]);

  if (!ride) {
    return (
      <EmptyState
        icon={<Bike className="h-4 w-4" aria-hidden="true" />}
        title="No ride selected"
        message="Pick a ride in the top bar to replay its route."
      />
    );
  }
  const legend = MAP_LEGENDS[signal];
  const colors = BAND_COLORS[signal];
  const noFix = gps.total - gps.valid;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Map Replay"
        description="Replay the route with the shared cursor: the map, the charts and the sample panel move together."
        meta={
          <>
            <MetaChip icon={Bike}>
              <span className="font-medium text-foreground">{ride.label}</span>
              {ride.scenario ? ` · ${ride.scenario}` : ""}
            </MetaChip>
            <MetaChip icon={gps.valid > 0 ? MapPin : MapPinOff}>
              {gps.valid.toLocaleString("en-US")} GPS points
              {noFix > 0 ? ` · ${noFix} without fix` : ""}
            </MetaChip>
            <MetaChip>Synthetic GPS · © OpenStreetMap contributors</MetaChip>
          </>
        }
      />

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel
          icon={MapIcon}
          title="Route"
          description={`Coloured by ${legend.label.toLowerCase()} · hover or click the route to inspect`}
          bodyClassName="p-0"
          actions={
            <Segmented
              size="sm"
              ariaLabel="Colour the route by"
              value={signal}
              onChange={setSignal}
              options={(["speed", "temp", "power"] as MapSignal[]).map((s) => ({
                value: s,
                label: s === "speed" ? "Speed" : s === "temp" ? "Temperature" : "Power",
              }))}
            />
          }
        >
          <div className="relative h-[460px] overflow-hidden 2xl:h-[540px]">
            {mounted ? (
              <Suspense fallback={<div className="h-full w-full animate-pulse bg-surface-2" />}>
                <RouteMap
                  ride={ride}
                  signal={signal}
                  events={events}
                  cursorT={cursorT}
                  onHover={onHover}
                  onPick={onPick}
                  onEventClick={goToEvent}
                  focusT={cursorT}
                  focusKey={focusKey}
                  showTooltip={hovering || pinned}
                />
              </Suspense>
            ) : (
              <div className="h-full w-full bg-surface-2" aria-busy="true" />
            )}
            {gps.valid > 0 && (
              <div className="pointer-events-none absolute bottom-3 left-3 z-[400] rounded-lg border border-border-strong bg-surface/95 px-3 py-2.5 shadow-[var(--shadow-pop)]">
                <div className="text-[12px] font-medium text-foreground">
                  {legend.label}
                  <Unit>{legend.unit}</Unit>
                </div>
                <ul className="mt-1.5 space-y-1">
                  {legend.bands.map((b, i) => (
                    <li
                      key={b}
                      className="flex items-center gap-2 text-[12px] text-muted-foreground"
                    >
                      <span
                        className="inline-block h-[4px] w-5 rounded-full"
                        style={{ background: colors[i] }}
                        aria-hidden="true"
                      />
                      <span className="num">{b}</span>
                    </li>
                  ))}
                  <li className="flex items-center gap-2 pt-0.5 text-[11.5px] text-dim">
                    <span
                      className="inline-block h-0 w-5 border-t border-dashed border-dim"
                      aria-hidden="true"
                    />
                    No line: no valid GPS or a gap
                  </li>
                </ul>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border px-4 py-3">
            <Button
              onClick={() => {
                if (!playing && (cursorT === null || cursorT >= full.endS)) setCursor(full.startS);
                setPinned(false);
                setPlaying((p) => !p);
              }}
              variant="secondary"
              aria-label={playing ? "Pause playback" : "Play"}
              className="w-[92px] [&_svg]:text-primary"
            >
              {playing ? <Pause /> : <Play />} {playing ? "Pause" : "Play"}
            </Button>
            <Segmented
              size="sm"
              ariaLabel="Playback speed"
              value={String(rate)}
              onChange={(v) => setRate(Number(v))}
              options={RATES.map((r) => ({
                value: String(r),
                label: <span className="tabular-nums">{r}×</span>,
                title: `${r}× real time`,
              }))}
            />
            <span className="num w-12 text-right text-[13px] text-foreground">
              {fmtTime(cursorT ?? full.startS)}
            </span>
            <Slider
              className="min-w-[160px] flex-1"
              min={full.startS}
              max={Math.max(full.startS + 1, full.endS)}
              step={1}
              value={[cursorT ?? full.startS]}
              thumbLabels={["Playback position"]}
              onValueChange={(v) => {
                setPinned(true);
                setCursor(v[0] ?? null);
              }}
            />
            <span className="num w-12 text-[13px] text-dim">{fmtTime(full.endS)}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setPlaying(false);
                setPinned(false);
                setCursor(null);
                selectEvent(null);
              }}
            >
              <RotateCcw /> Reset
            </Button>
          </div>
        </Panel>

        <div className="space-y-4">
          <SampleInspector
            title="Selected sample"
            sample={sample}
            endS={full.endS}
            events={events}
            channels={MAP_CHANNELS}
            emptyHint="Hover the route or a chart, click a point, or press Play."
            footer={
              sample && (
                <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-border bg-background/40 px-3 py-2 text-[13px]">
                  <span className="text-muted-foreground">GPS</span>
                  {hasPosition(sample) ? (
                    <span className="num text-foreground">
                      {sample.lat.toFixed(5)}, {sample.lon.toFixed(5)}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-warn">
                      <MapPinOff className="h-3.5 w-3.5" aria-hidden="true" /> No valid fix
                    </span>
                  )}
                </div>
              )
            }
          />
          <Panel
            icon={TriangleAlert}
            title="Events on route"
            description={
              events.length === 0 ? "None detected" : "Click to go to the location and time"
            }
            bodyClassName="p-2"
          >
            {events.length === 0 ? (
              <p className="px-2 py-3 text-[13px] text-muted-foreground">
                No events were detected in this ride.
              </p>
            ) : (
              <ul className="space-y-1">
                {events.map((e) => (
                  <li key={e.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => goToEvent(e)}
                      aria-pressed={e.id === selectedEventId}
                      className={cn(
                        "flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors duration-150",
                        e.id === selectedEventId
                          ? "bg-primary/[0.08] ring-1 ring-primary/40"
                          : "hover:bg-surface-2",
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-foreground">
                          {RULE_LABELS[e.ruleId]}
                        </span>
                        <span className="block text-[12px] tabular-nums text-muted-foreground">
                          {fmtTime(e.onsetS)} · {peakText(e)}
                        </span>
                      </span>
                      <SeverityTag severity={e.severity} />
                    </button>
                    <Button variant="ghost" size="icon-xs" asChild>
                      <Link
                        to="/events/$eventId"
                        params={{ eventId: e.id }}
                        aria-label={`Open details of ${RULE_LABELS[e.ruleId]} at ${fmtTime(e.onsetS)}`}
                        title="Open event details"
                      >
                        <ArrowUpRight />
                      </Link>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {pinned && (
            <p className="px-1 text-[12px] text-dim">
              Sample pinned. Click the map away from the route, or Reset, to release it.
            </p>
          )}
        </div>
      </div>

      <Panel
        icon={Activity}
        title="Synchronized telemetry"
        description="Same cursor as the map · shaded bands are detected events"
        bodyClassName="px-2 pb-2 pt-1"
      >
        <ChartStack
          ride={ride}
          window={full}
          signals={CHARTS}
          height={110}
          bands={bands}
          markers={markers}
          cursorT={cursorT}
          onCursor={(t) => {
            if (playing) return;
            setPinned(false);
            setCursor(t);
          }}
        />
      </Panel>
    </div>
  );
}
