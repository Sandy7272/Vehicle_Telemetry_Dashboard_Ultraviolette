import { useMemo } from "react";
import type { DetectedEvent } from "@/lib/events";
import { computeRideMetrics, type RideMetrics } from "@/lib/metrics";
import { fullWindow } from "@/lib/telemetry/lookup";
import type { Ride, TimeWindow } from "@/lib/telemetry/types";
import { useTelemetry } from "@/store/telemetry";

const NO_EVENTS: DetectedEvent[] = [];

export interface Selection {
  ride: Ride | null;
  /** The whole ride. */
  full: TimeWindow;
  /** The active window: the zoom selection, or the whole ride. */
  window: TimeWindow;
  isZoomed: boolean;
  events: DetectedEvent[];
}

export function useSelection(): Selection {
  const rides = useTelemetry((s) => s.rides);
  const id = useTelemetry((s) => s.selectedRideId);
  const timeWindow = useTelemetry((s) => s.timeWindow);
  const eventsByRide = useTelemetry((s) => s.eventsByRide);
  return useMemo(() => {
    const ride = rides.find((r) => r.id === id) ?? null;
    const full = ride ? fullWindow(ride) : { startS: 0, endS: 0 };
    return {
      ride,
      full,
      window: timeWindow ?? full,
      isZoomed: timeWindow !== null,
      events: ride ? (eventsByRide[ride.id] ?? NO_EVENTS) : NO_EVENTS,
    };
  }, [rides, id, timeWindow, eventsByRide]);
}

export function useRideMetrics(ride: Ride | null, window?: TimeWindow): RideMetrics | null {
  return useMemo(
    () =>
      ride
        ? computeRideMetrics(ride.samples, {
            window,
            gapThresholdS: undefined,
          })
        : null,
    [ride, window],
  );
}

/** Every detected event across all loaded rides. */
export function useAllEvents(): DetectedEvent[] {
  const rides = useTelemetry((s) => s.rides);
  const eventsByRide = useTelemetry((s) => s.eventsByRide);
  return useMemo(() => rides.flatMap((r) => eventsByRide[r.id] ?? []), [rides, eventsByRide]);
}
