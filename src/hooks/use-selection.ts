import { useMemo } from "react";
import { detectEvents, type DetectedEvent } from "@/lib/events";
import { computeRideMetrics, type RideMetrics } from "@/lib/metrics";
import { fullWindow } from "@/lib/telemetry/lookup";
import type { Ride, TimeWindow } from "@/lib/telemetry/types";
import { useTelemetry } from "@/store/telemetry";

const NO_EVENTS: DetectedEvent[] = [];

export interface Selection {
  /** The selected ride. In live replay: only the samples received so far. */
  ride: Ride | null;
  /** The whole ride (in live replay: the whole recorded ride, so the line grows into it). */
  full: TimeWindow;
  /** The active window: the zoom selection, or the whole ride. */
  window: TimeWindow;
  isZoomed: boolean;
  events: DetectedEvent[];
  isLive: boolean;
}

export function useSelection(): Selection {
  const rides = useTelemetry((s) => s.rides);
  const id = useTelemetry((s) => s.selectedRideId);
  const timeWindow = useTelemetry((s) => s.timeWindow);
  const eventsByRide = useTelemetry((s) => s.eventsByRide);
  const live = useTelemetry((s) => s.live);
  return useMemo(() => {
    const recorded = rides.find((r) => r.id === id) ?? null;
    const full = recorded ? fullWindow(recorded) : { startS: 0, endS: 0 };
    const isLive = !!recorded && live?.rideId === recorded.id;
    const ride = recorded && isLive ? { ...recorded, samples: live!.samples } : recorded;
    return {
      ride,
      full,
      window: timeWindow ?? full,
      isZoomed: timeWindow !== null,
      // Live: run the detector on what has arrived, so events pop in as they are found.
      events: ride
        ? isLive
          ? detectEvents(ride)
          : (eventsByRide[ride.id] ?? NO_EVENTS)
        : NO_EVENTS,
      isLive,
    };
  }, [rides, id, timeWindow, eventsByRide, live]);
}

export function useRideMetrics(ride: Ride | null, window?: TimeWindow): RideMetrics | null {
  return useMemo(
    () => (ride ? computeRideMetrics(ride.samples, { window }) : null),
    [ride, window],
  );
}

/** Every detected event across all loaded rides. */
export function useAllEvents(): DetectedEvent[] {
  const rides = useTelemetry((s) => s.rides);
  const eventsByRide = useTelemetry((s) => s.eventsByRide);
  return useMemo(() => rides.flatMap((r) => eventsByRide[r.id] ?? []), [rides, eventsByRide]);
}

/** Look up a ride by id. */
export function useRide(id: string | null): Ride | null {
  const rides = useTelemetry((s) => s.rides);
  return useMemo(() => rides.find((r) => r.id === id) ?? null, [rides, id]);
}
