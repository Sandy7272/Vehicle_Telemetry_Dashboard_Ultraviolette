import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Pause, Play, RotateCcw } from "lucide-react";
import { SIGNALS } from "@/config/signals";
import { ChartStack } from "@/components/charts/chart-stack";
import {
  DataGate,
  EmptyState,
  PageHeader,
  Panel,
  Segmented,
  SeverityDot,
  Unit,
} from "@/components/common/ui-kit";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { useSelection } from "@/hooks/use-selection";
import { RULE_LABELS } from "@/lib/events";
import { fmtNum, fmtTime } from "@/lib/format";
import { MAP_LEGENDS, hasPosition, type MapSignal } from "@/lib/geo";
import type { SignalKey } from "@/lib/metrics";
import { nearestSample } from "@/lib/telemetry/lookup";
import { useTelemetry } from "@/store/telemetry";
import { BAND_COLORS } from "@/components/map/band-colors";

// Leaflet needs `window` at import time: load it in the browser only.
const RouteMap = lazy(() => import("@/components/map/route-map"));

export const Route = createFileRoute("/map")({
  head: () => ({ meta: [{ title: "Map replay · Motor Lab · Telemetry Explorer" }] }),
  component: () => (
    <DataGate>
      <MapPage />
    </DataGate>
  ),
});

const RATES = [1, 5, 10];
const MINI: SignalKey[] = ["speedKmh", "batteryTempC"];

function MapPage() {
  const { ride, full, events } = useSelection();
  const cursorT = useTelemetry((s) => s.cursorTime);
  const setCursor = useTelemetry((s) => s.setCursorTime);
  const [signal, setSignal] = useState<MapSignal>("speed");
  const [mounted, setMounted] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(5);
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

  const sample = useMemo(
    () => (ride && cursorT !== null ? nearestSample(ride.samples, cursorT) : null),
    [ride, cursorT],
  );
  const eventHere = sample
    ? events.find((e) => sample.t >= e.onsetS && sample.t <= e.endS)
    : undefined;
  const bands = useMemo(
    () => events.map((e) => ({ id: e.id, startS: e.onsetS, endS: e.endS })),
    [events],
  );
  const markers = useMemo(() => events.map((e) => e.onsetS), [events]);

  if (!ride) return <EmptyState title="No ride selected" message="Pick a ride in the top bar." />;
  const legend = MAP_LEGENDS[signal];
  const colors = BAND_COLORS[signal];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Map replay"
        sub={`${ride.label} GPS trace. The map, the sample panel and the charts share one cursor.`}
        actions={
          <div className="flex items-center gap-2">
            <span className="text-[12px] text-muted-foreground">Colour by</span>
            <Segmented
              ariaLabel="Colour the route by"
              value={signal}
              onChange={setSignal}
              options={(["speed", "temp", "power"] as MapSignal[]).map((s) => ({
                value: s,
                label:
                  s === "temp" ? "Temperature" : MAP_LEGENDS[s].label.replace("Battery p", "P"),
              }))}
            />
          </div>
        }
      />

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="overflow-hidden rounded-md border border-border bg-surface">
          <div className="relative h-[460px]">
            {mounted ? (
              <Suspense fallback={<div className="h-full w-full animate-pulse bg-surface" />}>
                <RouteMap
                  ride={ride}
                  signal={signal}
                  events={events}
                  cursorT={cursorT}
                  onHover={onHover}
                  onPick={onPick}
                  showTooltip={hovering || pinned}
                />
              </Suspense>
            ) : (
              <div className="h-full w-full bg-surface" aria-busy="true" />
            )}
            <div className="pointer-events-none absolute bottom-3 left-3 z-[400] rounded-md border border-border bg-surface/95 px-3 py-2">
              <div className="text-[12px] font-medium text-foreground">
                {legend.label}
                <Unit>{legend.unit}</Unit>
              </div>
              <ul className="mt-1.5 space-y-1">
                {legend.bands.map((b, i) => (
                  <li key={b} className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <span
                      className="inline-block h-[3px] w-4 rounded-full"
                      style={{ background: colors[i] }}
                      aria-hidden="true"
                    />
                    <span className="num">{b}</span>
                  </li>
                ))}
                <li className="flex items-center gap-2 text-[11px] text-dim">
                  <span
                    className="inline-block h-0 w-4 border-t border-dashed border-dim"
                    aria-hidden="true"
                  />
                  No line: no valid GPS or a gap
                </li>
              </ul>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-grid px-3 py-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                if (!playing && (cursorT === null || cursorT >= full.endS)) setCursor(full.startS);
                setPinned(false);
                setPlaying((p) => !p);
              }}
              aria-label={playing ? "Pause" : "Play"}
              className="w-[76px]"
            >
              {playing ? <Pause /> : <Play />} {playing ? "Pause" : "Play"}
            </Button>
            <Segmented
              ariaLabel="Playback speed"
              value={String(rate)}
              onChange={(v) => setRate(Number(v))}
              options={RATES.map((r) => ({
                value: String(r),
                label: <span className="num">{r}×</span>,
              }))}
            />
            <span className="num w-11 text-[12px] text-muted-foreground">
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
            <span className="num w-11 text-right text-[12px] text-dim">{fmtTime(full.endS)}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setPlaying(false);
                setPinned(false);
                setCursor(null);
              }}
            >
              <RotateCcw /> Clear
            </Button>
          </div>
        </div>

        <Panel
          title="Selected sample"
          actions={
            sample ? (
              <span className="num text-[12px] text-dim">
                <span className="text-foreground">{fmtTime(sample.t)}</span> / {fmtTime(full.endS)}
              </span>
            ) : undefined
          }
        >
          {!sample ? (
            <div className="space-y-3">
              <p className="text-[13px] text-muted-foreground">
                Hover the route or a chart, click a point, or press play to select a sample.
              </p>
              <dl aria-hidden="true" className="space-y-2.5 opacity-60">
                {(["speedKmh", "motorRpm", "batteryTempC", "powerKw", "socPct"] as SignalKey[]).map(
                  (k) => (
                    <div key={k} className="flex items-center justify-between text-[13px]">
                      <dt className="text-dim">{SIGNALS[k].label}</dt>
                      <dd className="num text-dim">—</dd>
                    </div>
                  ),
                )}
              </dl>
            </div>
          ) : (
            <div className="space-y-3">
              <dl className="divide-y divide-grid">
                {(["speedKmh", "motorRpm", "batteryTempC", "powerKw", "socPct"] as SignalKey[]).map(
                  (k) => (
                    <div key={k} className="flex items-baseline justify-between py-1.5 text-[13px]">
                      <dt className="text-muted-foreground">{SIGNALS[k].label}</dt>
                      <dd className="num text-foreground">
                        {fmtNum(sample[k], SIGNALS[k].digits)}{" "}
                        <span className="text-[12px] text-dim">{SIGNALS[k].unit}</span>
                      </dd>
                    </div>
                  ),
                )}
                <div className="flex items-baseline justify-between py-1.5 text-[13px]">
                  <dt className="text-muted-foreground">GPS</dt>
                  {hasPosition(sample) ? (
                    <dd className="num text-foreground">
                      {sample.lat.toFixed(5)}, {sample.lon.toFixed(5)}
                    </dd>
                  ) : (
                    <dd className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <span className="h-2 w-2 rounded-full bg-warn" aria-hidden="true" />
                      No valid fix
                    </dd>
                  )}
                </div>
              </dl>
              {eventHere ? (
                <div className="rounded-md bg-surface-2 px-3 py-2">
                  <div className="flex items-center gap-2 text-[13px] text-foreground">
                    <SeverityDot severity={eventHere.severity} />
                    {eventHere.ruleId === "TEMP_HIGH"
                      ? "Temperature event at this point"
                      : `${RULE_LABELS[eventHere.ruleId]} at this point`}
                  </div>
                  <Link
                    to="/events/$eventId"
                    params={{ eventId: eventHere.id }}
                    className="mt-1 inline-flex items-center gap-1 pl-4 text-[12px] text-muted-foreground hover:text-foreground hover:underline"
                  >
                    Open event details <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              ) : (
                <p className="text-[12px] text-dim">No detected event at this point.</p>
              )}
              {pinned && (
                <p className="text-[12px] text-dim">
                  Pinned. Click the map away from the route to release.
                </p>
              )}
            </div>
          )}
        </Panel>
      </div>

      <Panel
        title="Speed and temperature"
        actions={<span className="text-[12px] text-dim">Event bands shaded</span>}
        bodyClassName="px-2 pb-2"
      >
        <ChartStack
          ride={ride}
          window={full}
          signals={MINI}
          height={96}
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
