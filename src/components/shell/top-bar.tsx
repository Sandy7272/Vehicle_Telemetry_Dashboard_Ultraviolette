import { Fragment } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { ChevronRight, Clock, FileDown, Menu, Upload } from "lucide-react";
import { LiveControls, SavedViewsMenu } from "@/components/overview/live-and-views";
import { PAGE_TITLES } from "@/components/shell/sidebar";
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
      <SelectTrigger aria-label={label} className={cn("w-[200px]", className)}>
        <SelectValue placeholder="No ride">
          {current && (
            <span className="inline-flex min-w-0 items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
              <span className="font-medium">{current.label}</span>
              {current.scenario && (
                <span className="truncate text-muted-foreground">{current.scenario}</span>
              )}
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
      <SelectTrigger aria-label="Time range" className="w-[180px]">
        <span className="!flex min-w-0 items-center gap-2">
          <Clock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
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

function Breadcrumb() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const detail = path.startsWith("/events/");
  const page = PAGE_TITLES[detail ? "/events" : path] ?? {
    section: "Workspace",
    title: "Not found",
  };
  return (
    <nav
      aria-label="Breadcrumb"
      className="hidden min-w-0 items-center gap-1.5 text-[13px] sm:flex"
    >
      {!detail && (
        <>
          <span className="shrink-0 text-dim">{page.section}</span>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-dim" aria-hidden="true" />
        </>
      )}
      {detail ? (
        <>
          <Link to="/events" className="truncate text-muted-foreground hover:text-foreground">
            {page.title}
          </Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-dim" aria-hidden="true" />
          <span className="truncate font-medium text-foreground" aria-current="page">
            Event detail
          </span>
        </>
      ) : (
        <span className="truncate font-medium text-foreground" aria-current="page">
          {page.title}
        </span>
      )}
    </nav>
  );
}

export function TopBar({ onMenu }: { onMenu: () => void }) {
  const { ride } = useSelection();
  const status = useTelemetry((s) => s.status);
  const setUploadOpen = useTelemetry((s) => s.setUploadOpen);
  const setReportOpen = useTelemetry((s) => s.setReportOpen);
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-border bg-background/95 px-4 backdrop-blur-sm md:px-6">
      <Button
        variant="ghost"
        size="icon"
        onClick={onMenu}
        className="-ml-2 lg:hidden"
        aria-label="Open navigation"
      >
        <Menu />
      </Button>
      <Breadcrumb />
      {status === "loading" && (
        <span className="hidden text-[12px] text-dim md:inline" aria-live="polite">
          Loading data…
        </span>
      )}
      <div className="ml-auto flex min-w-0 items-center gap-2">
        <div className="hidden items-center gap-1 md:flex">
          <LiveControls />
          <SavedViewsMenu />
        </div>
        <div className="hidden h-6 w-px bg-border md:block" aria-hidden="true" />
        <RideSelect className="w-[168px] sm:w-[200px]" />
        <div className="hidden lg:block">
          <TimeRangeSelect />
        </div>
        <Button variant="outline" onClick={() => setUploadOpen(true)} aria-label="Upload CSV">
          <Upload />
          <span className="hidden xl:inline">Upload CSV</span>
        </Button>
        <Button onClick={() => setReportOpen(true)} disabled={!ride} aria-label="Export report">
          <FileDown />
          <span className="hidden lg:inline">Export Report</span>
        </Button>
      </div>
    </header>
  );
}
