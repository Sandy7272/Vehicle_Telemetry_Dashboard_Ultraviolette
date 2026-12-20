import { create } from "zustand";
import { DEMO_FILE_NAME, generateDemoCsv } from "@/data/generator";
import { detectEvents, type DetectedEvent } from "@/lib/events";
import { ingestCsv, type IngestResult } from "@/lib/ingest";
import type { SignalKey } from "@/lib/metrics";
import { parseFeedMessage, replayMatches, startSimulatedFeed, type FeedHandle } from "@/lib/replay";
import { clampWindow, fullWindow } from "@/lib/telemetry/lookup";
import type { DataQualityReport, Ride, Sample, TimeWindow } from "@/lib/telemetry/types";

type Status = "loading" | "ready" | "error";

export interface LiveState {
  rideId: string;
  /** Samples received so far, decoded from feed messages. */
  samples: Sample[];
  rate: number;
  status: "running" | "done";
  /** Set when the feed ends: replayed metrics equal the offline calculation. */
  verified: { match: boolean; mismatched: string[] } | null;
}

interface TelemetryState {
  status: Status;
  error: string | null;
  sourceName: string;
  rides: Ride[];
  eventsByRide: Record<string, DetectedEvent[]>;
  report: DataQualityReport | null;
  selectedRideId: string | null;
  /** null = the whole ride. */
  timeWindow: TimeWindow | null;
  cursorTime: number | null;
  selectedEventId: string | null;
  hiddenSignals: SignalKey[];
  qualityOpen: boolean;
  uploadOpen: boolean;
  reportOpen: boolean;
  live: LiveState | null;

  loadDemo: () => Promise<void>;
  regenerateDemo: () => void;
  applyIngest: (result: IngestResult) => void;
  selectRide: (id: string) => void;
  setTimeWindow: (w: TimeWindow | null) => void;
  setCursorTime: (t: number | null) => void;
  selectEvent: (id: string | null) => void;
  /** Select the event's ride and zoom every chart to the event window. */
  focusEvent: (event: DetectedEvent, window: TimeWindow) => void;
  toggleSignal: (key: SignalKey) => void;
  applyView: (v: { rideId: string; window: TimeWindow | null; hidden: SignalKey[] }) => boolean;
  setQualityOpen: (open: boolean) => void;
  setUploadOpen: (open: boolean) => void;
  setReportOpen: (open: boolean) => void;
  startLive: (rideId: string, rate: number) => void;
  setLiveRate: (rate: number) => void;
  stopLive: () => void;
}

let demoRequested = false;
let feed: FeedHandle | null = null;

export const useTelemetry = create<TelemetryState>((set, get) => ({
  status: "loading",
  error: null,
  sourceName: DEMO_FILE_NAME,
  rides: [],
  eventsByRide: {},
  report: null,
  selectedRideId: null,
  timeWindow: null,
  cursorTime: null,
  selectedEventId: null,
  hiddenSignals: [],
  qualityOpen: false,
  uploadOpen: false,
  reportOpen: false,
  live: null,

  loadDemo: async () => {
    if (demoRequested) return;
    demoRequested = true;
    try {
      const res = await fetch(`/${DEMO_FILE_NAME}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      get().applyIngest(ingestCsv(await res.text(), DEMO_FILE_NAME));
    } catch {
      // The bundled file could not be fetched: build the same data in the browser.
      get().regenerateDemo();
    }
  },

  regenerateDemo: () => {
    get().applyIngest(ingestCsv(generateDemoCsv(), DEMO_FILE_NAME));
  },

  applyIngest: ({ rides, report }) => {
    get().stopLive();
    if (report.fatalError || rides.length === 0) {
      set({
        status: "error",
        error: report.fatalError ?? "No rides found.",
        report,
        sourceName: report.sourceName,
        rides: [],
        eventsByRide: {},
        selectedRideId: null,
      });
      return;
    }
    const eventsByRide: Record<string, DetectedEvent[]> = {};
    for (const ride of rides) eventsByRide[ride.id] = detectEvents(ride);
    const preferred = rides.find((r) => r.id === "ride_c") ?? rides[0];
    set({
      status: "ready",
      error: null,
      rides,
      eventsByRide,
      report,
      sourceName: report.sourceName,
      selectedRideId: preferred ? preferred.id : null,
      timeWindow: null,
      cursorTime: null,
      selectedEventId: null,
    });
  },

  selectRide: (id) => {
    if (id === get().selectedRideId) return;
    if (get().live && get().live?.rideId !== id) get().stopLive();
    set({ selectedRideId: id, timeWindow: null, cursorTime: null, selectedEventId: null });
  },
  setTimeWindow: (w) => {
    if (w && w.endS - w.startS < 1) return;
    set({ timeWindow: w });
  },
  setCursorTime: (t) => {
    if (t !== get().cursorTime) set({ cursorTime: t });
  },
  selectEvent: (id) => set({ selectedEventId: id }),
  focusEvent: (event, window) => {
    if (get().selectedRideId !== event.rideId) get().selectRide(event.rideId);
    set({
      selectedEventId: event.id,
      timeWindow: window,
      cursorTime: event.peakAtS ?? event.onsetS,
    });
  },
  toggleSignal: (key) => {
    const hidden = get().hiddenSignals;
    set({
      hiddenSignals: hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key],
    });
  },
  applyView: ({ rideId, window, hidden }) => {
    const ride = get().rides.find((r) => r.id === rideId);
    if (!ride) return false;
    get().selectRide(rideId);
    set({
      timeWindow: window ? clampWindow(window, fullWindow(ride)) : null,
      hiddenSignals: hidden,
      cursorTime: null,
    });
    return true;
  },
  setQualityOpen: (open) => set({ qualityOpen: open }),
  setUploadOpen: (open) => set({ uploadOpen: open }),
  setReportOpen: (open) => set({ reportOpen: open }),

  startLive: (rideId, rate) => {
    const ride = get().rides.find((r) => r.id === rideId);
    if (!ride) return;
    get().stopLive();
    get().selectRide(rideId);
    set({
      timeWindow: null,
      cursorTime: null,
      selectedEventId: null,
      live: { rideId, samples: [], rate, status: "running", verified: null },
    });
    const received: Sample[] = [];
    feed = startSimulatedFeed({
      rideId,
      samples: ride.samples,
      rate,
      onMessage: (raw) => {
        const msg = parseFeedMessage(raw);
        const live = get().live;
        if (!msg || !live || live.rideId !== msg.ride_id) return;
        if (msg.type === "sample" && msg.data) {
          received.push(msg.data);
          set({ live: { ...live, samples: received.slice() } });
        } else if (msg.type === "end") {
          feed = null;
          set({
            live: {
              ...live,
              samples: received.slice(),
              status: "done",
              verified: replayMatches(received, ride.samples),
            },
          });
        }
      },
    });
  },
  setLiveRate: (rate) => {
    feed?.setRate(rate);
    const live = get().live;
    if (live) set({ live: { ...live, rate } });
  },
  stopLive: () => {
    feed?.stop();
    feed = null;
    if (get().live) set({ live: null });
  },
}));
