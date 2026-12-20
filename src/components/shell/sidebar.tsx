import { Link, useRouterState } from "@tanstack/react-router";
import {
  AlertTriangle,
  BookOpen,
  GitCompareArrows,
  Gauge,
  Keyboard,
  Map as MapIcon,
  MessageSquareText,
  type LucideIcon,
} from "lucide-react";
import { BoltGlyph } from "@/components/common/ui-kit";
import { useAllEvents } from "@/hooks/use-selection";
import { fmtNum } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useReviews } from "@/store/reviews";
import { useTelemetry } from "@/store/telemetry";

interface NavItem {
  to: "/" | "/map" | "/compare" | "/events" | "/ai" | "/methodology";
  label: string;
  icon: LucideIcon;
}

const WORKSPACE: NavItem[] = [
  { to: "/", label: "Ride overview", icon: Gauge },
  { to: "/map", label: "Map replay", icon: MapIcon },
  { to: "/compare", label: "Compare rides", icon: GitCompareArrows },
  { to: "/events", label: "Events", icon: AlertTriangle },
  { to: "/ai", label: "AI analysis", icon: MessageSquareText },
];
const REFERENCE: NavItem[] = [{ to: "/methodology", label: "Methodology", icon: BookOpen }];

const ROW =
  "relative mx-2 flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] transition-colors";

function NavLink({
  item,
  onNavigate,
  badge,
}: {
  item: NavItem;
  onNavigate?: () => void;
  badge?: { count: number; alert: boolean; label: string };
}) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const active =
    item.to === "/" ? path === "/" : path === item.to || path.startsWith(`${item.to}/`);
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        ROW,
        active
          ? "bg-surface-2 font-medium text-foreground"
          : "text-muted-foreground hover:bg-surface hover:text-foreground",
      )}
    >
      {active && (
        <span
          className="absolute -left-2 top-1.5 bottom-1.5 w-[2px] rounded-r bg-primary"
          aria-hidden="true"
        />
      )}
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="flex-1 truncate">{item.label}</span>
      {badge && badge.count > 0 && (
        <span
          className={cn(
            "num inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-[11px]",
            badge.alert
              ? "bg-primary text-primary-foreground"
              : "bg-surface-2 text-muted-foreground",
          )}
          title={badge.label}
        >
          {badge.count}
          <span className="sr-only"> ({badge.label})</span>
        </span>
      )}
    </Link>
  );
}

function DataSource() {
  const status = useTelemetry((s) => s.status);
  const sourceName = useTelemetry((s) => s.sourceName);
  const rides = useTelemetry((s) => s.rides);
  const report = useTelemetry((s) => s.report);
  const setQualityOpen = useTelemetry((s) => s.setQualityOpen);
  const meds = rides.map((r) => r.medianDtS).sort((a, b) => a - b);
  const med = meds[Math.floor(meds.length / 2)] ?? 1;
  const hz = 1 / med;
  const warnings = report ? report.warnings.length : 0;
  const tone = status === "error" ? "bg-danger" : warnings > 0 ? "bg-warn" : "bg-ok";

  return (
    <div className="px-4 py-3">
      <div className="caption mb-1.5">Data source</div>
      {status === "loading" ? (
        <div className="space-y-1.5" aria-busy="true">
          <div className="h-3 w-32 rounded bg-surface-2" />
          <div className="h-3 w-24 rounded bg-surface-2" />
        </div>
      ) : (
        <>
          <div className="num truncate text-[12px] text-foreground" title={sourceName}>
            {sourceName}
          </div>
          {status === "ready" && (
            <div className="mt-0.5 text-[12px] tabular-nums text-dim">
              {rides.length} ride{rides.length === 1 ? "" : "s"} ·{" "}
              {fmtNum(hz, hz < 10 ? (Number.isInteger(hz) ? 0 : 1) : 0)} Hz ·{" "}
              {(report?.acceptedRows ?? 0).toLocaleString("en-US")} rows
            </div>
          )}
          <button
            type="button"
            onClick={() => setQualityOpen(true)}
            className="-mx-1.5 mt-1.5 flex w-[calc(100%+12px)] items-center gap-2 rounded px-1.5 py-1 text-[12px] text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
          >
            <span className={cn("h-2 w-2 shrink-0 rounded-full", tone)} aria-hidden="true" />
            {status === "error"
              ? "Load failed"
              : warnings > 0
                ? `${warnings} data warning${warnings === 1 ? "" : "s"}`
                : "No data issues"}
            <span className="ml-auto text-dim">View</span>
            <span className="sr-only">: open the data quality report</span>
          </button>
        </>
      )}
    </div>
  );
}

export function SidebarContent({
  onNavigate,
  onShortcuts,
}: {
  onNavigate?: () => void;
  onShortcuts: () => void;
}) {
  const events = useAllEvents();
  const reviews = useReviews((s) => s.reviews);
  const openCritical = events.filter(
    (e) => e.severity === "critical" && (reviews[e.id]?.status ?? "unreviewed") === "unreviewed",
  ).length;
  return (
    <div className="flex h-full flex-col bg-background">
      <Link to="/" onClick={onNavigate} className="flex h-12 shrink-0 items-center gap-2 px-4">
        <BoltGlyph className="h-4 w-4" />
        <span className="font-wordmark text-[12px] leading-none text-foreground">Motor Lab</span>
      </Link>
      <nav aria-label="Workspace" className="flex-1 overflow-y-auto pb-4 pt-2">
        <div className="caption mb-1 px-4">Workspace</div>
        <div className="space-y-px">
          {WORKSPACE.map((item) => (
            <NavLink
              key={item.to}
              item={item}
              {...(onNavigate ? { onNavigate } : {})}
              {...(item.to === "/events"
                ? {
                    badge: {
                      count: events.length,
                      alert: openCritical > 0,
                      label:
                        openCritical > 0
                          ? `${openCritical} unreviewed critical`
                          : `${events.length} detected`,
                    },
                  }
                : {})}
            />
          ))}
        </div>
        <div className="caption mb-1 mt-5 px-4">Reference</div>
        <div className="space-y-px">
          {REFERENCE.map((item) => (
            <NavLink key={item.to} item={item} {...(onNavigate ? { onNavigate } : {})} />
          ))}
          <button
            type="button"
            onClick={onShortcuts}
            className={cn(
              ROW,
              "w-[calc(100%-16px)] text-muted-foreground hover:bg-surface hover:text-foreground",
            )}
          >
            <Keyboard className="h-4 w-4" aria-hidden="true" />
            <span className="flex-1 text-left">Shortcuts</span>
            <kbd className="num rounded bg-surface-2 px-1.5 text-[11px] text-dim">?</kbd>
          </button>
        </div>
      </nav>
      <DataSource />
    </div>
  );
}
