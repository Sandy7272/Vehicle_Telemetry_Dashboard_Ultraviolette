import type { SignalKey } from "@/lib/metrics";
import type { TimeWindow } from "@/lib/telemetry/types";

/** A saved view: ride + time window + chart toggles. Stored in this browser, shareable as a URL. */
export interface SavedView {
  id: string;
  name: string;
  rideId: string;
  window: TimeWindow | null;
  hidden: SignalKey[];
  createdAt: string;
}

const KEY = "motorlab.views.v1";
const SIGNAL_KEYS: SignalKey[] = ["speedKmh", "motorRpm", "batteryTempC", "powerKw", "socPct"];

export function loadViews(): SavedView[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as SavedView[]) : [];
  } catch {
    return [];
  }
}

export function storeViews(views: SavedView[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(views));
  } catch {
    // Storage unavailable: views stay for this session only.
  }
}

/** Query string for a view, e.g. "ride=ride_c&from=449&to=534&hide=motorRpm". */
export function viewToQuery(v: Pick<SavedView, "rideId" | "window" | "hidden">): string {
  const p = new URLSearchParams();
  p.set("ride", v.rideId);
  if (v.window) {
    p.set("from", String(Math.round(v.window.startS)));
    p.set("to", String(Math.round(v.window.endS)));
  }
  if (v.hidden.length > 0) p.set("hide", v.hidden.join(","));
  return p.toString();
}

export function viewFromQuery(
  search: string,
): Pick<SavedView, "rideId" | "window" | "hidden"> | null {
  const p = new URLSearchParams(search);
  const rideId = p.get("ride");
  if (!rideId) return null;
  const from = Number(p.get("from"));
  const to = Number(p.get("to"));
  const hasWindow =
    p.has("from") && p.has("to") && Number.isFinite(from) && Number.isFinite(to) && to > from;
  const hidden = (p.get("hide") ?? "")
    .split(",")
    .filter((s): s is SignalKey => (SIGNAL_KEYS as string[]).includes(s));
  return { rideId, window: hasWindow ? { startS: from, endS: to } : null, hidden };
}
