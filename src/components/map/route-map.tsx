import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import {
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { MapPinOff, Maximize2 } from "lucide-react";
import { THRESHOLDS } from "@/config/thresholds";
import type { DetectedEvent } from "@/lib/events";
import { fmtNum, fmtTime } from "@/lib/format";
import {
  hasPosition,
  nearestRoutePoint,
  routeSegments,
  type MapSignal,
  type ScreenPoint,
} from "@/lib/geo";
import { nearestSample } from "@/lib/telemetry/lookup";
import type { Ride, Sample } from "@/lib/telemetry/types";
import { BAND_COLORS } from "@/components/map/band-colors";

const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/**
 * Basemap. Default: OpenStreetMap's free standard tiles (demo use only), darkened
 * in CSS so the coloured route stays the brightest thing on screen. Another tile
 * provider can be set with VITE_MAP_TILE_URL and VITE_MAP_TILE_ATTRIBUTION; its
 * tiles are used as-is and its attribution is shown next to OpenStreetMap's.
 */
const TILES = (() => {
  const url = import.meta.env["VITE_MAP_TILE_URL"] as string | undefined;
  if (url) {
    return {
      url,
      attribution: (import.meta.env["VITE_MAP_TILE_ATTRIBUTION"] as string | undefined) ?? "",
      darken: false,
    };
  }
  return {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "",
    darken: true,
  };
})();

/**
 * "© OpenStreetMap contributors" belongs to the map control, not the tile layer,
 * so it stays visible when tiles fail and the schematic basemap shows instead.
 */
function OsmAttribution() {
  const map = useMap();
  useEffect(() => {
    const control = map.attributionControl;
    control.addAttribution(OSM_ATTRIBUTION);
    return () => {
      control.removeAttribution(OSM_ATTRIBUTION);
    };
  }, [map]);
  return null;
}

const pin = (text: string, kind: "start" | "finish") =>
  L.divIcon({
    className: "",
    html: `<div class="ml-pin ml-pin-${kind}">${text}</div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });

/** Event onset: a 14px severity dot (critical red, warning amber, info grey). */
const eventPin = (severity: DetectedEvent["severity"]) =>
  L.divIcon({
    className: "",
    html: `<div class="ml-pin-event${severity === "critical" ? "" : ` ml-pin-${severity}`}"></div>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  });

function positioned(ride: Ride) {
  return ride.samples.filter(hasPosition);
}

function FitControl({ bounds, fitKey }: { bounds: L.LatLngBounds | null; fitKey: number }) {
  const map = useMap();
  useEffect(() => {
    if (bounds) map.fitBounds(bounds, { padding: [32, 32] });
  }, [map, bounds, fitKey]);
  return null;
}

/** Pans to the sample at focusT whenever focusKey changes (an explicit "go to event"). */
function FocusControl({
  samples,
  focusT,
  focusKey,
}: {
  samples: (Sample & { lat: number; lon: number })[];
  focusT: number | null;
  focusKey: number;
}) {
  const map = useMap();
  useEffect(() => {
    if (focusKey === 0 || focusT === null) return;
    const s = nearestSample(samples, focusT);
    if (s && hasPosition(s))
      map.flyTo([s.lat, s.lon], Math.max(map.getZoom(), 15), { duration: 0.4 });
    // Only an explicit focus request moves the map, never a hover.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);
  return null;
}

function HoverLayer(props: {
  samples: (Sample & { lat: number; lon: number })[];
  cursorT: number | null;
  onHover: (t: number | null) => void;
  onPick: (t: number | null) => void;
}) {
  const map = useMap();
  const points = useRef<ScreenPoint[]>([]);
  const project = () => {
    points.current = props.samples.map((s) => {
      const p = map.latLngToContainerPoint([s.lat, s.lon]);
      return { t: s.t, x: p.x, y: p.y };
    });
  };
  // Re-project when the view or the data changes.
  useEffect(project, [props.samples, map]);
  useMapEvents({
    zoomend: project,
    moveend: project,
    resize: project,
    mousemove(e) {
      const hit = nearestRoutePoint(
        points.current,
        e.containerPoint.x,
        e.containerPoint.y,
        props.cursorT,
      );
      props.onHover(hit ? hit.t : null);
    },
    mouseout() {
      props.onHover(null);
    },
    click(e) {
      const hit = nearestRoutePoint(
        points.current,
        e.containerPoint.x,
        e.containerPoint.y,
        props.cursorT,
        THRESHOLDS.mapHitPx * 1.5,
      );
      props.onPick(hit ? hit.t : null);
    },
  });
  return null;
}

export default function RouteMap(props: {
  ride: Ride;
  signal: MapSignal;
  events: readonly DetectedEvent[];
  cursorT: number | null;
  /** Hover over the route (null when the pointer leaves the hit area). */
  onHover: (t: number | null) => void;
  /** Click / tap: pin a sample, or null to clear. */
  onPick: (t: number | null) => void;
  showTooltip: boolean;
  /** Clicking an event pin. */
  onEventClick?: (e: DetectedEvent) => void;
  /** Pan to the sample at this time when focusKey changes. */
  focusT?: number | null;
  focusKey?: number;
}) {
  const { ride, signal, events, cursorT } = props;
  const [tilesFailed, setTilesFailed] = useState(false);
  const [fitKey, setFitKey] = useState(0);
  const tileErrors = useRef(0);
  const samples = useMemo(() => positioned(ride), [ride]);
  const segments = useMemo(() => routeSegments(ride, signal), [ride, signal]);
  const bounds = useMemo(
    () =>
      samples.length > 0
        ? L.latLngBounds(samples.map((s) => [s.lat, s.lon] as [number, number]))
        : null,
    [samples],
  );
  const first = samples[0];
  const last = samples[samples.length - 1];
  const eventPins = useMemo(
    () =>
      events
        .map((e) => ({ e, s: nearestSample(samples, e.onsetS) }))
        .filter(
          (x): x is { e: DetectedEvent; s: Sample & { lat: number; lon: number } } =>
            !!x.s && Math.abs(x.s.t - x.e.onsetS) <= 2,
        ),
    [events, samples],
  );

  // The marker shows the sample at the cursor time only if it has a valid position.
  const atCursor = cursorT === null ? null : nearestSample(ride.samples, cursorT);
  const marker = atCursor && hasPosition(atCursor) ? atCursor : null;
  const colors = BAND_COLORS[signal];

  if (!bounds) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface-2 text-muted-foreground">
          <MapPinOff className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="text-[15px] font-semibold text-foreground">
          No GPS positions in this ride
        </div>
        <p className="max-w-sm text-[13px] text-muted-foreground">
          The telemetry is still analysed on every other page. The map never invents positions for
          samples without a valid GPS fix.
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full">
      <MapContainer
        bounds={bounds}
        boundsOptions={{ padding: [32, 32] }}
        scrollWheelZoom
        className="h-full w-full"
        attributionControl
      >
        {!tilesFailed && (
          <TileLayer
            url={TILES.url}
            attribution={TILES.attribution}
            className={TILES.darken ? "ml-tiles-dark" : ""}
            maxZoom={19}
            eventHandlers={{
              tileerror: () => {
                tileErrors.current += 1;
                if (tileErrors.current >= 4) setTilesFailed(true);
              },
            }}
          />
        )}
        <OsmAttribution />
        <FitControl bounds={bounds} fitKey={fitKey} />
        <FocusControl
          samples={samples}
          focusT={props.focusT ?? null}
          focusKey={props.focusKey ?? 0}
        />
        {segments.map((seg, i) => (
          <Polyline
            key={`${signal}-${i}`}
            positions={seg.points}
            pathOptions={{
              color: colors[seg.band],
              weight: 4.5,
              opacity: 0.95,
              lineCap: "round",
              lineJoin: "round",
            }}
            interactive={false}
          />
        ))}
        {first && (
          <Marker
            position={[first.lat, first.lon]}
            icon={pin("S", "start")}
            interactive={false}
            title="Start"
          />
        )}
        {last && (
          <Marker
            position={[last.lat, last.lon]}
            icon={pin("F", "finish")}
            interactive={false}
            title="Finish"
          />
        )}
        {eventPins.map(({ e, s }) => (
          <Marker
            key={e.id}
            position={[s.lat, s.lon]}
            icon={eventPin(e.severity)}
            interactive={!!props.onEventClick}
            keyboard={false}
            title={`${e.ruleId} at ${fmtTime(e.onsetS)}: click to go to this event`}
            eventHandlers={{ click: () => props.onEventClick?.(e) }}
          />
        ))}
        {marker && (
          <CircleMarker
            center={[marker.lat, marker.lon]}
            radius={7}
            pathOptions={{ color: "#35c5d9", weight: 3, fillColor: "#f1f5f9", fillOpacity: 1 }}
            interactive={false}
          >
            {props.showTooltip && (
              <Tooltip
                permanent
                direction="top"
                offset={[0, -10]}
                className="!rounded-lg !border-border-strong !bg-surface-2 !px-2.5 !py-1.5 !text-foreground !shadow-lg"
              >
                <span className="num text-[12px]">
                  {fmtTime(marker.t)} · {fmtNum(marker.speedKmh, 1)} km/h ·{" "}
                  {fmtNum(marker.batteryTempC, 1)} °C
                </span>
              </Tooltip>
            )}
          </CircleMarker>
        )}
        <HoverLayer
          samples={samples}
          cursorT={cursorT}
          onHover={props.onHover}
          onPick={props.onPick}
        />
      </MapContainer>
      <div className="pointer-events-none absolute left-14 top-3 z-[400] flex flex-col gap-2">
        {tilesFailed && (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-2/95 px-2.5 py-1 text-[12px] text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-warn" aria-hidden="true" />
            Map tiles unavailable: schematic basemap
          </span>
        )}
      </div>
      <button
        type="button"
        onClick={() => setFitKey((k) => k + 1)}
        className="absolute right-3 top-3 z-[400] inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong bg-surface-2/95 px-3 text-[12px] font-medium text-foreground shadow-[var(--shadow-pop)] transition-colors hover:bg-surface-3"
      >
        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" /> Fit route
      </button>
    </div>
  );
}
