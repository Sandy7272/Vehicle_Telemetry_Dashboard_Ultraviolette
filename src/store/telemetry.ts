import { create } from "zustand";
import { DEMO_FILE_NAME, generateDemoCsv } from "@/data/generator";
import { detectEvents, type DetectedEvent } from "@/lib/events";
import { ingestCsv, type IngestResult } from "@/lib/ingest";
import type { DataQualityReport, Ride, TimeWindow } from "@/lib/telemetry/types";

type Status = "loading" | "ready" | "error";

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
  qualityOpen: boolean;
  uploadOpen: boolean;
  reportOpen: boolean;

  loadDemo: () => Promise<void>;
  regenerateDemo: () => void;
  applyIngest: (result: IngestResult) => void;
  selectRide: (id: string) => void;
  setTimeWindow: (w: TimeWindow | null) => void;
  setCursorTime: (t: number | null) => void;
  selectEvent: (id: string | null) => void;
  setQualityOpen: (open: boolean) => void;
  setUploadOpen: (open: boolean) => void;
  setReportOpen: (open: boolean) => void;
}

let demoRequested = false;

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
  qualityOpen: false,
  uploadOpen: false,
  reportOpen: false,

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
    set({ selectedRideId: id, timeWindow: null, cursorTime: null, selectedEventId: null });
  },
  setTimeWindow: (w) => set({ timeWindow: w }),
  setCursorTime: (t) => {
    if (t !== get().cursorTime) set({ cursorTime: t });
  },
  selectEvent: (id) => set({ selectedEventId: id }),
  setQualityOpen: (open) => set({ qualityOpen: open }),
  setUploadOpen: (open) => set({ uploadOpen: open }),
  setReportOpen: (open) => set({ reportOpen: open }),
}));
