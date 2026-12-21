import { Link, useRouterState } from "@tanstack/react-router";
import {
  ArrowLeftRight,
  BookOpen,
  Gauge,
  Keyboard,
  Map as MapIcon,
  MessageSquareText,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { BoltGlyph } from "@/components/common/ui-kit";
import { useAllEvents } from "@/hooks/use-selection";
import { cn } from "@/lib/utils";
import { useReviews } from "@/store/reviews";

interface NavItem {
  to: "/" | "/map" | "/compare" | "/events" | "/ai" | "/methodology";
  label: string;
  icon: LucideIcon;
}

const ANALYSIS: NavItem[] = [
  { to: "/", label: "Ride overview", icon: Gauge },
  { to: "/map", label: "Map replay", icon: MapIcon },
  { to: "/compare", label: "Compare rides", icon: ArrowLeftRight },
  { to: "/events", label: "Events", icon: TriangleAlert },
  { to: "/ai", label: "AI analysis", icon: MessageSquareText },
];
const REFERENCE: NavItem[] = [{ to: "/methodology", label: "Methodology", icon: BookOpen }];

const ROW =
  "relative mx-2 flex h-8 items-center gap-2.5 rounded-sm px-2 text-[13px] transition-colors";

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
          ? "bg-surface-2 text-foreground"
          : "text-muted-foreground hover:bg-surface-2/60 hover:text-foreground",
      )}
    >
      {active && (
        <span
          className="absolute -left-2 top-1.5 bottom-1.5 w-[2px] bg-primary"
          aria-hidden="true"
        />
      )}
      <Icon
        className={cn("h-4 w-4 shrink-0", active ? "text-foreground" : "text-dim")}
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span className="flex-1 truncate">{item.label}</span>
      {badge && badge.count > 0 && (
        <span
          className={cn(
            "num inline-flex h-4 min-w-4 items-center justify-center rounded-sm px-1 text-[10px]",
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
      <Link
        to="/"
        onClick={onNavigate}
        className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-4"
      >
        <BoltGlyph className="h-4 w-4 text-primary" />
        <span className="font-wordmark text-[13px] leading-none text-foreground">Motor Lab</span>
        <span className="text-[11px] leading-none text-dim">Telemetry</span>
      </Link>
      <nav aria-label="Workspace" className="flex-1 overflow-y-auto py-3">
        <div className="caption mb-1 px-4">Analysis</div>
        <div className="space-y-px">
          {ANALYSIS.map((item) => (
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
              "w-[calc(100%-16px)] text-muted-foreground hover:bg-surface-2/60 hover:text-foreground",
            )}
          >
            <Keyboard className="h-4 w-4 shrink-0 text-dim" strokeWidth={1.75} aria-hidden="true" />
            <span className="flex-1 text-left">Shortcuts</span>
            <kbd className="num rounded-sm bg-surface-2 px-1 text-[10px] text-dim">?</kbd>
          </button>
        </div>
      </nav>
    </div>
  );
}
