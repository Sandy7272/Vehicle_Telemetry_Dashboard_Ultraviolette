import { Link, useRouterState } from "@tanstack/react-router";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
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

function NavLink({
  item,
  onNavigate,
  badge,
}: {
  item: NavItem;
  onNavigate?: () => void;
  badge?: number;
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
        "relative flex h-10 items-center gap-3 pl-5 pr-3 font-display-caps text-[10px] transition-colors",
        active
          ? "bg-surface-2 text-foreground"
          : "text-muted-foreground hover:bg-surface hover:text-foreground",
      )}
    >
      {active && (
        <span className="absolute inset-y-0 left-0 w-[3px] bg-primary" aria-hidden="true" />
      )}
      <Icon className={cn("h-4 w-4 shrink-0", active ? "text-primary" : "")} aria-hidden="true" />
      <span className="flex-1 truncate">{item.label}</span>
      {badge !== undefined && badge > 0 && (
        <span className="num min-w-5 border border-danger/50 px-1 text-center text-[10px] text-danger">
          {badge}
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

  return (
    <div className="border-t border-border px-5 py-4">
      <div className="mb-3 font-display-caps text-[9px] text-dim">Data source</div>
      {status === "loading" ? (
        <div className="space-y-2" aria-busy="true">
          <div className="h-3 w-32 bg-surface-2" />
          <div className="h-3 w-24 bg-surface-2" />
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="num truncate text-[12px] text-foreground" title={sourceName}>
            {sourceName}
          </div>
          {status === "ready" && (
            <>
              <div className="num text-[11px] text-muted-foreground">
                {rides.length} ride{rides.length === 1 ? "" : "s"} ·{" "}
                {fmtNum(hz, hz < 10 ? (Number.isInteger(hz) ? 0 : 1) : 0)} Hz
              </div>
              <div className="num text-[11px] text-muted-foreground">
                {(report?.acceptedRows ?? 0).toLocaleString("en-US")} rows
              </div>
            </>
          )}
          <button
            type="button"
            onClick={() => setQualityOpen(true)}
            className={cn(
              "mt-2 inline-flex items-center gap-1.5 border px-2 py-1 text-[11px] transition-colors",
              status === "error"
                ? "border-danger/60 text-danger hover:bg-danger/10"
                : warnings > 0
                  ? "border-warn/50 text-warn hover:bg-warn/10"
                  : "border-ok/40 text-ok hover:bg-ok/10",
            )}
          >
            {warnings > 0 || status === "error" ? (
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            )}
            {status === "error"
              ? "Load failed"
              : warnings > 0
                ? `${warnings} warning${warnings === 1 ? "" : "s"}`
                : "No issues"}
            <span className="sr-only">: open the data quality report</span>
          </button>
        </div>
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
  return (
    <div className="flex h-full flex-col bg-background">
      <Link
        to="/"
        onClick={onNavigate}
        className="flex items-center gap-2.5 border-b border-border px-5 py-5"
      >
        <BoltGlyph className="h-5 w-5" />
        <div>
          <div className="font-display-caps text-[14px] leading-none text-foreground">
            Motor Lab
          </div>
          <div className="mt-1.5 font-display-caps text-[8px] text-dim">Telemetry explorer</div>
        </div>
      </Link>
      <nav aria-label="Workspace" className="flex-1 overflow-y-auto py-4">
        <div className="mb-2 px-5 font-display-caps text-[9px] text-dim">Workspace</div>
        {WORKSPACE.map((item) => (
          <NavLink
            key={item.to}
            item={item}
            {...(onNavigate ? { onNavigate } : {})}
            {...(item.to === "/events" ? { badge: events.length } : {})}
          />
        ))}
        <div className="mb-2 mt-6 px-5 font-display-caps text-[9px] text-dim">Reference</div>
        {REFERENCE.map((item) => (
          <NavLink key={item.to} item={item} {...(onNavigate ? { onNavigate } : {})} />
        ))}
        <button
          type="button"
          onClick={onShortcuts}
          className="flex h-10 w-full items-center gap-3 pl-5 pr-3 font-display-caps text-[10px] text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
        >
          <Keyboard className="h-4 w-4" aria-hidden="true" />
          Shortcuts
          <kbd className="num ml-auto border border-border px-1 text-[10px] text-dim">?</kbd>
        </button>
      </nav>
      <DataSource />
    </div>
  );
}
