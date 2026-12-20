import { Fragment } from "react";
import { FileDown, Menu, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSelection } from "@/hooks/use-selection";
import { eventFocusWindow } from "@/lib/events";
import { fmtTime, fmtWindow } from "@/lib/format";
import type { TimeWindow } from "@/lib/telemetry/types";
import { useTelemetry } from "@/store/telemetry";

const FIVE_MIN = 300;

interface Preset {
  key: string;
  label: string;
  window: TimeWindow | null;
}

function presets(full: TimeWindow, events: ReturnType<typeof useSelection>["events"]): Preset[] {
  const span = full.endS - full.startS;
  const out: Preset[] = [{ key: "full", label: "Full ride", window: null }];
  if (span > FIVE_MIN * 1.5) {
    out.push({
      key: "first5",
      label: "First 5 min",
      window: { startS: full.startS, endS: full.startS + FIVE_MIN },
    });
    out.push({
      key: "last5",
      label: "Last 5 min",
      window: { startS: full.endS - FIVE_MIN, endS: full.endS },
    });
  }
  for (const e of events) {
    out.push({
      key: `ev:${e.id}`,
      label: `${e.ruleId} · ${fmtTime(e.onsetS)}`,
      window: eventFocusWindow(e, full),
    });
  }
  return out;
}

function same(a: TimeWindow | null, b: TimeWindow | null) {
  if (a === null || b === null) return a === b;
  return Math.abs(a.startS - b.startS) < 0.5 && Math.abs(a.endS - b.endS) < 0.5;
}

export function RideSelect({ className, label = "Ride" }: { className?: string; label?: string }) {
  const rides = useTelemetry((s) => s.rides);
  const selected = useTelemetry((s) => s.selectedRideId);
  const selectRide = useTelemetry((s) => s.selectRide);
  const current = rides.find((r) => r.id === selected);
  return (
    <Select value={selected ?? ""} onValueChange={selectRide} disabled={rides.length === 0}>
      <SelectTrigger aria-label={label} className={className ?? "h-9 w-[150px] rounded-sm"}>
        {/* The trigger shows the ride label only; the list also shows the scenario. */}
        <SelectValue placeholder="No ride">{current?.label}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {rides.map((r) => (
          <SelectItem key={r.id} value={r.id}>
            {r.label}
            {r.scenario ? <span className="text-muted-foreground"> · {r.scenario}</span> : null}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function TimeRangeSelect() {
  const { ride, full, events } = useSelection();
  const timeWindow = useTelemetry((s) => s.timeWindow);
  const setTimeWindow = useTelemetry((s) => s.setTimeWindow);
  const selectEvent = useTelemetry((s) => s.selectEvent);
  const list = ride ? presets(full, events) : [];
  const current = list.find((p) => same(p.window, timeWindow));
  const value = current?.key ?? "custom";
  return (
    <Select
      value={value}
      disabled={!ride}
      onValueChange={(key) => {
        const p = list.find((x) => x.key === key);
        if (!p) return;
        setTimeWindow(p.window);
        selectEvent(key.startsWith("ev:") ? key.slice(3) : null);
      }}
    >
      <SelectTrigger aria-label="Time range" className="h-9 w-[190px] rounded-sm">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {list.map((p, i) => (
          <Fragment key={p.key}>
            {i > 0 && p.key.startsWith("ev:") && !list[i - 1]!.key.startsWith("ev:") && (
              <SelectSeparator />
            )}
            <SelectItem value={p.key}>{p.label}</SelectItem>
          </Fragment>
        ))}
        {value === "custom" && timeWindow && (
          <>
            <SelectSeparator />
            <SelectItem value="custom" disabled>
              Custom · {fmtWindow(timeWindow.startS, timeWindow.endS)}
            </SelectItem>
          </>
        )}
      </SelectContent>
    </Select>
  );
}

export function TopBar({ onMenu }: { onMenu: () => void }) {
  const { ride, window, isLive } = useSelection();
  const status = useTelemetry((s) => s.status);
  const setUploadOpen = useTelemetry((s) => s.setUploadOpen);
  const setReportOpen = useTelemetry((s) => s.setReportOpen);
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 md:px-6">
        <button
          type="button"
          onClick={onMenu}
          className="inline-flex h-9 w-9 items-center justify-center border border-border lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-4 w-4" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-display-caps text-[9px] text-dim">Context</span>
            <span
              className="inline-flex items-center border border-primary/60 px-1.5 py-0.5 font-display-caps text-[8px] leading-none"
              title="All data in this app is synthetic. This is not an official product of any manufacturer."
            >
              <span className="text-primary">Synthetic data demo</span>
              <span className="mx-1 text-dim">·</span>
              <span className="text-muted-foreground">Not an official product</span>
            </span>
          </div>
          <div
            className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 text-[13px]"
            aria-live="polite"
          >
            {ride ? (
              <>
                <span className="font-medium text-foreground">{ride.label}</span>
                {ride.scenario && <span className="text-muted-foreground">· {ride.scenario}</span>}
                <span className="num text-muted-foreground">
                  · {fmtWindow(window.startS, window.endS)} elapsed
                </span>
                {isLive && (
                  <span className="inline-flex items-center gap-1.5 font-display-caps text-[9px] text-primary">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary motion-reduce:animate-none" />
                    Live · simulated
                  </span>
                )}
              </>
            ) : (
              <span className="text-muted-foreground">
                {status === "loading" ? "Loading data…" : "No ride loaded"}
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RideSelect />
          <TimeRangeSelect />
          <Button variant="outline" onClick={() => setUploadOpen(true)}>
            <Upload /> Upload CSV
          </Button>
          <Button onClick={() => setReportOpen(true)} disabled={!ride}>
            <FileDown /> Export report
          </Button>
        </div>
      </div>
    </header>
  );
}
