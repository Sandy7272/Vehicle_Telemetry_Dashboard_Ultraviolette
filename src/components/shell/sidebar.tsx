import type { ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  ArrowLeftRight,
  BookOpen,
  ChevronsLeft,
  ChevronsRight,
  FileSpreadsheet,
  FlaskConical,
  Gauge,
  Keyboard,
  Map as MapIcon,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { LogoMark } from "@/components/common/ui-kit";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DEMO_FILE_NAME } from "@/data/generator";
import { useAllEvents } from "@/hooks/use-selection";
import { cn } from "@/lib/utils";
import { useReviews } from "@/store/reviews";
import { useTelemetry } from "@/store/telemetry";

type Path = "/" | "/map" | "/compare" | "/events" | "/ai" | "/methodology" | "/data-quality";

interface NavItem {
  to: Path;
  label: string;
  icon: LucideIcon;
}

const WORKSPACE: NavItem[] = [
  { to: "/", label: "Ride Overview", icon: Gauge },
  { to: "/map", label: "Map Replay", icon: MapIcon },
  { to: "/compare", label: "Compare Rides", icon: ArrowLeftRight },
  { to: "/events", label: "Events", icon: TriangleAlert },
  { to: "/ai", label: "AI Analysis", icon: Sparkles },
];
const REFERENCE: NavItem[] = [
  { to: "/methodology", label: "Methodology", icon: BookOpen },
  { to: "/data-quality", label: "Data Quality", icon: ShieldCheck },
];

export const PAGE_TITLES: Record<string, { section: string; title: string }> = Object.fromEntries([
  ...WORKSPACE.map((i) => [i.to, { section: "Workspace", title: i.label }]),
  ...REFERENCE.map((i) => [i.to, { section: "Reference", title: i.label }]),
] as [string, { section: string; title: string }][]);

interface Badge {
  count: number;
  tone: "alert" | "warn" | "neutral";
  label: string;
}

/** Wraps a collapsed-rail item in a tooltip naming it. */
function RailTip({
  collapsed,
  label,
  children,
}: {
  collapsed: boolean;
  label: string;
  children: ReactNode;
}) {
  if (!collapsed) return <>{children}</>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

function NavLink({
  item,
  onNavigate,
  badge,
  collapsed,
}: {
  item: NavItem;
  onNavigate?: (() => void) | undefined;
  badge?: Badge | undefined;
  collapsed: boolean;
}) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const active =
    item.to === "/" ? path === "/" : path === item.to || path.startsWith(`${item.to}/`);
  const Icon = item.icon;
  const showBadge = badge && badge.count > 0;
  return (
    <RailTip collapsed={collapsed} label={item.label}>
      <Link
        to={item.to}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        aria-label={collapsed ? item.label : undefined}
        className={cn(
          "group relative flex h-9 items-center gap-3 rounded-lg text-[14px] font-medium transition-colors duration-150",
          collapsed ? "justify-center px-0" : "px-2.5",
          active
            ? "bg-surface-2 text-foreground"
            : "text-muted-foreground hover:bg-surface/80 hover:text-foreground",
        )}
      >
        {active && (
          <span
            className="absolute -left-3 bottom-2 top-2 w-[3px] rounded-r-full bg-primary"
            aria-hidden="true"
          />
        )}
        <Icon
          className={cn(
            "h-[18px] w-[18px] shrink-0 transition-colors",
            active ? "text-primary" : "text-dim group-hover:text-muted-foreground",
          )}
          strokeWidth={1.75}
          aria-hidden="true"
        />
        {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
        {showBadge && (
          <span
            className={cn(
              "num inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-medium",
              badge.tone === "alert"
                ? "bg-danger/15 text-danger"
                : badge.tone === "warn"
                  ? "bg-warn/15 text-warn"
                  : "bg-surface-3 text-muted-foreground",
              collapsed && "absolute -right-1 -top-1 h-4 min-w-4 px-1 text-[10px]",
            )}
            title={badge.label}
          >
            {badge.count}
            <span className="sr-only"> ({badge.label})</span>
          </span>
        )}
      </Link>
    </RailTip>
  );
}

/** The loaded file, its size and health, and whether it is the synthetic demo. */
function DatasetCard({
  collapsed,
  onNavigate,
}: {
  collapsed: boolean;
  onNavigate?: (() => void) | undefined;
}) {
  const status = useTelemetry((s) => s.status);
  const sourceName = useTelemetry((s) => s.sourceName);
  const rides = useTelemetry((s) => s.rides);
  const report = useTelemetry((s) => s.report);
  const warnings = report?.warnings.length ?? 0;
  const tone =
    status === "error"
      ? "bg-danger"
      : status === "loading"
        ? "bg-dim"
        : warnings > 0
          ? "bg-warn"
          : "bg-ok";
  const health =
    status === "loading"
      ? "Loading…"
      : status === "error"
        ? "Load failed"
        : warnings > 0
          ? `Valid · ${warnings} warning${warnings === 1 ? "" : "s"}`
          : "Valid · no issues";
  const demo = sourceName === DEMO_FILE_NAME;

  if (collapsed) {
    return (
      <RailTip collapsed label={`${sourceName} · ${health}`}>
        <Link
          to="/data-quality"
          onClick={onNavigate}
          aria-label={`Active dataset ${sourceName}: ${health}`}
          className="relative mx-auto mb-3 flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground hover:text-foreground"
        >
          <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
          <span
            className={cn("absolute right-1 top-1 h-2 w-2 rounded-full", tone)}
            aria-hidden="true"
          />
        </Link>
      </RailTip>
    );
  }
  return (
    <div className="mx-3 mb-3 rounded-xl border border-border bg-surface p-3">
      <div className="caption">Active dataset</div>
      <div className="mt-2 flex min-w-0 items-center gap-2">
        <FileSpreadsheet className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="num truncate text-[13px] text-foreground" title={sourceName}>
          {sourceName}
        </span>
      </div>
      {status === "ready" && (
        <div className="mt-1 text-[12px] tabular-nums text-muted-foreground">
          {rides.length} ride{rides.length === 1 ? "" : "s"} ·{" "}
          {(report?.acceptedRows ?? 0).toLocaleString("en-US")} rows
        </div>
      )}
      <Link
        to="/data-quality"
        onClick={onNavigate}
        className="-mx-1.5 mt-1.5 flex items-center gap-2 rounded-md px-1.5 py-1 text-[12px] text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground"
      >
        <span className={cn("h-2 w-2 shrink-0 rounded-full", tone)} aria-hidden="true" />
        {health}
      </Link>
      <div
        className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-border-strong bg-surface-2 px-2 py-1 text-[11.5px] font-medium text-muted-foreground"
        title="Every ride, threshold and event is made up. Not an official product of any manufacturer."
      >
        <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
        {demo ? "Synthetic demo data" : "Uploaded file"}
      </div>
    </div>
  );
}

export function SidebarContent({
  onNavigate,
  onShortcuts,
  collapsed = false,
  onToggleCollapsed,
}: {
  onNavigate?: () => void;
  onShortcuts: () => void;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}) {
  const events = useAllEvents();
  const reviews = useReviews((s) => s.reviews);
  const report = useTelemetry((s) => s.report);
  const openCritical = events.filter(
    (e) => e.severity === "critical" && (reviews[e.id]?.status ?? "unreviewed") === "unreviewed",
  ).length;
  const warnings = report?.warnings.length ?? 0;
  const badges: Partial<Record<Path, Badge>> = {
    "/events": {
      count: events.length,
      tone: openCritical > 0 ? "alert" : "neutral",
      label: openCritical > 0 ? `${openCritical} unreviewed critical` : `${events.length} detected`,
    },
    "/data-quality": {
      count: warnings,
      tone: "warn",
      label: `${warnings} data warning${warnings === 1 ? "" : "s"}`,
    },
  };

  return (
    <div className="flex h-full flex-col bg-sidebar-bg">
      <Link
        to="/"
        onClick={onNavigate}
        aria-label="Motor Lab, Vehicle Telemetry: Ride Overview"
        className={cn(
          "flex h-16 shrink-0 items-center gap-3 border-b border-border",
          collapsed ? "justify-center px-0" : "px-4",
        )}
      >
        <LogoMark />
        {!collapsed && (
          <span className="min-w-0">
            <span className="font-wordmark block text-[13px] leading-4 text-foreground">
              Motor Lab
            </span>
            <span className="block text-[12px] leading-4 text-dim">Vehicle Telemetry</span>
          </span>
        )}
      </Link>
      <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-4">
        {collapsed ? (
          <div className="mx-2 mb-2 h-px bg-border" aria-hidden="true" />
        ) : (
          <div className="caption mb-2 px-2.5">Workspace</div>
        )}
        <div className="space-y-0.5">
          {WORKSPACE.map((item) => (
            <NavLink
              key={item.to}
              item={item}
              collapsed={collapsed}
              onNavigate={onNavigate}
              badge={badges[item.to]}
            />
          ))}
        </div>
        {collapsed ? (
          <div className="mx-2 mb-2 mt-4 h-px bg-border" aria-hidden="true" />
        ) : (
          <div className="caption mb-2 mt-6 px-2.5">Reference</div>
        )}
        <div className="space-y-0.5">
          {REFERENCE.map((item) => (
            <NavLink
              key={item.to}
              item={item}
              collapsed={collapsed}
              onNavigate={onNavigate}
              badge={badges[item.to]}
            />
          ))}
          <RailTip collapsed={collapsed} label="Keyboard shortcuts">
            <button
              type="button"
              onClick={onShortcuts}
              aria-label={collapsed ? "Keyboard shortcuts" : undefined}
              className={cn(
                "group flex h-9 w-full items-center gap-3 rounded-lg text-[14px] font-medium text-muted-foreground transition-colors duration-150 hover:bg-surface/80 hover:text-foreground",
                collapsed ? "justify-center px-0" : "px-2.5",
              )}
            >
              <Keyboard
                className="h-[18px] w-[18px] shrink-0 text-dim group-hover:text-muted-foreground"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {!collapsed && (
                <>
                  <span className="flex-1 text-left">Shortcuts</span>
                  <kbd className="num rounded border border-border-strong bg-surface-2 px-1.5 text-[11px] text-dim">
                    ?
                  </kbd>
                </>
              )}
            </button>
          </RailTip>
        </div>
      </nav>
      <DatasetCard collapsed={collapsed} onNavigate={onNavigate} />
      {onToggleCollapsed && (
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={cn(
            "flex h-10 shrink-0 items-center gap-2 border-t border-border text-[12px] font-medium text-dim transition-colors hover:bg-surface/60 hover:text-foreground",
            collapsed ? "justify-center" : "px-5",
          )}
        >
          {collapsed ? (
            <ChevronsRight className="h-4 w-4" aria-hidden="true" />
          ) : (
            <>
              <ChevronsLeft className="h-4 w-4" aria-hidden="true" /> Collapse
            </>
          )}
        </button>
      )}
    </div>
  );
}
