import { Fragment } from "react";
import { Clock, FileDown, Menu, Upload } from "lucide-react";
import { Tag } from "@/components/common/ui-kit";
import { LiveControls, SavedViewsMenu } from "@/components/overview/live-and-views";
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
import { cn } from "@/lib/utils";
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
      <SelectTrigger aria-label={label} className={cn("w-[124px]", className)}>
        {/* The trigger shows the ride label only; the list also shows the scenario. */}
        <SelectValue placeholder="No ride">
          {current && (
            <span className="inline-flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
              {current.label}
            </span>
          )}
        </SelectValue>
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
      <SelectTrigger aria-label="Time range" className="w-[176px]">
        <span className="!flex min-w-0 items-center gap-2">
          <Clock className="h-3.5 w-3.5 shrink-0 text-dim" aria-hidden="true" />
          <SelectValue />
        </span>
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
  const { ride } = useSelection();
  const status = useTelemetry((s) => s.status);
  const setUploadOpen = useTelemetry((s) => s.setUploadOpen);
  const setReportOpen = useTelemetry((s) => s.setReportOpen);
  return (
    <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-3 border-b border-border bg-background px-4 md:px-6">
      <Button
        variant="ghost"
        size="icon"
        onClick={onMenu}
        className="-ml-2 lg:hidden"
        aria-label="Open navigation"
      >
        <Menu />
      </Button>
      <nav
        aria-label="Context"
        className="flex min-w-0 items-center gap-2 text-[13px]"
        aria-live="polite"
      >
        {ride ? (
          <>
            <span className="font-wordmark truncate text-[11px] text-foreground">{ride.label}</span>
            {ride.scenario && (
              <>
                <span className="text-dim" aria-hidden="true">
                  /
                </span>
                <span className="truncate text-muted-foreground">{ride.scenario}</span>
              </>
            )}
          </>
        ) : (
          <span className="text-muted-foreground">
            {status === "loading" ? "Loading data…" : "No ride loaded"}
          </span>
        )}
      </nav>
      <Tag className="hidden shrink-0 border-border-strong md:inline-flex">
        Synthetic data demo
        <span className="hidden text-dim 2xl:inline">&nbsp;· Not an official product</span>
      </Tag>
      <div className="ml-auto flex items-center gap-1">
        <LiveControls />
        <SavedViewsMenu />
      </div>
      <div className="hidden h-5 w-px bg-border md:block" aria-hidden="true" />
      <div className="flex items-center gap-2">
        <RideSelect />
        <div className="hidden sm:block">
          <TimeRangeSelect />
        </div>
        <Button variant="ghost" onClick={() => setUploadOpen(true)} aria-label="Upload CSV">
          <Upload />
          <span className="hidden xl:inline">Upload</span>
        </Button>
        <Button onClick={() => setReportOpen(true)} disabled={!ride} aria-label="Export report">
          <FileDown />
          <span className="hidden md:inline">Export</span>
        </Button>
      </div>
    </header>
  );
}
