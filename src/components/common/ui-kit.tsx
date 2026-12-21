import type { ReactNode } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { RULE_LABELS, type RuleId, type Severity } from "@/lib/events";
import { cn } from "@/lib/utils";
import { REVIEW_LABELS, type ReviewStatus } from "@/store/reviews";
import { useTelemetry } from "@/store/telemetry";

/** Original simple bolt mark. Not derived from any brand logo. */
export function BoltGlyph({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className={cn("h-4 w-4 text-foreground", className)}
    >
      <path d="M9.6 0.8 3.2 9.2h4.1L6.2 15.2l6.6-8.6H8.6l1-5.8Z" fill="currentColor" />
    </svg>
  );
}

/** View header: a compact title, a short dimmed note on the same line, actions on the right. */
export function PageHeader(props: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2">
      <h1 className="text-[15px] font-semibold leading-6 text-foreground">{props.title}</h1>
      {props.sub && <p className="min-w-0 flex-1 truncate text-[12px] text-dim">{props.sub}</p>}
      {props.actions && (
        <div className="ml-auto flex flex-wrap items-center gap-2">{props.actions}</div>
      )}
    </div>
  );
}

export function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h2 className={cn("text-[12px] font-semibold leading-4 text-foreground", className)}>
      {children}
    </h2>
  );
}

/** A pane: hairline border, a 36px title bar, then the body. */
export function Panel(props: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** Kept for callers; every pane with a title bar is ruled under it. */
  divided?: boolean;
}) {
  const head = !!(props.title || props.actions);
  return (
    <section className={cn("rounded-md border border-border bg-surface", props.className)}>
      {head && (
        <header className="flex min-h-9 flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-1">
          {typeof props.title === "string" ? (
            <SectionTitle>{props.title}</SectionTitle>
          ) : (
            props.title
          )}
          {props.actions && (
            <div className="flex flex-wrap items-center gap-2">{props.actions}</div>
          )}
        </header>
      )}
      <div className={cn("p-3", props.bodyClassName)}>{props.children}</div>
    </section>
  );
}

export interface KpiItem {
  label: string;
  value: string;
  unit?: string;
  /** One muted line under the value. */
  sub?: ReactNode;
  /** Full text of the sub line, for the tooltip when it is cut off. */
  subTitle?: string;
}

/** One panel, one row of metrics separated by 1px dividers. Values are always neutral. */
export function KpiStrip({ items, className }: { items: KpiItem[]; className?: string }) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-3 xl:grid-cols-6",
        className,
      )}
    >
      {items.map((k) => (
        <KpiCell key={k.label} {...k} />
      ))}
    </div>
  );
}

export function KpiCell(props: KpiItem) {
  return (
    <div className="min-w-0 bg-surface px-3 py-2.5">
      <div className="truncate text-[12px] text-muted-foreground">{props.label}</div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="num text-[22px] font-medium leading-7 text-foreground">{props.value}</span>
        {props.unit && <span className="text-[12px] text-dim">{props.unit}</span>}
      </div>
      <div className="mt-0.5 truncate text-[11px] text-dim" title={props.subTitle}>
        {props.sub ?? " "}
      </div>
    </div>
  );
}

const SEVERITY_DOT: Record<Severity, string> = {
  critical: "bg-danger",
  warning: "bg-warn",
  info: "bg-info",
};
const SEVERITY_LABEL: Record<Severity, string> = {
  critical: "Critical",
  warning: "Warning",
  info: "Info",
};

/** 8px status dot. Pair it with text: colour never carries meaning alone. */
export function SeverityDot({ severity, className }: { severity: Severity; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block h-2 w-2 shrink-0 rounded-full",
        SEVERITY_DOT[severity],
        className,
      )}
    />
  );
}

/** Dot plus label, for tables and headers. */
export function SeverityTag({ severity }: { severity: Severity }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
      <SeverityDot severity={severity} />
      {SEVERITY_LABEL[severity]}
    </span>
  );
}

const REVIEW_STYLE: Record<ReviewStatus, string> = {
  unreviewed: "border-border text-muted-foreground",
  reviewed: "border-ok/40 text-ok",
  false_alarm: "border-border text-dim line-through decoration-1",
  investigate: "border-warn/40 text-warn",
};

/** Tiny tag for the review status. */
export function ReviewChip({ status }: { status: ReviewStatus }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded-sm border px-1.5 text-[11px]",
        REVIEW_STYLE[status],
      )}
    >
      {REVIEW_LABELS[status]}
    </span>
  );
}

/** Neutral tag (e.g. "Synthetic demo data"). */
export function Tag({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center whitespace-nowrap rounded-sm border border-border px-1.5 text-[11px] text-muted-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function RuleTag({ rule }: { rule: RuleId }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="text-[13px] text-foreground">{RULE_LABELS[rule]}</span>
      <span className="num text-[11px] text-dim">{rule}</span>
    </span>
  );
}

export function EmptyState(props: {
  title: string;
  message: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-2 rounded-md border border-border bg-surface px-6 py-14 text-center",
        props.className,
      )}
    >
      {props.icon && <div className="mb-1 text-dim">{props.icon}</div>}
      <div className="text-[13px] font-semibold text-foreground">{props.title}</div>
      <div className="max-w-md text-[13px] text-muted-foreground">{props.message}</div>
      {props.action && <div className="mt-2">{props.action}</div>}
    </div>
  );
}

/** Skeleton shaped like the overview: title, KPI strip, chart stack and side panel. */
export function PageSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading data">
      <Skeleton className="h-7 w-48 bg-surface" />
      <Skeleton className="h-[84px] w-full bg-surface" />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-px overflow-hidden rounded-md">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-[140px] rounded-[0px] bg-surface" />
          ))}
        </div>
        <Skeleton className="h-[300px] bg-surface" />
      </div>
      <div className="flex items-center gap-2 text-[12px] text-dim">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Loading demo_rides.csv…
      </div>
    </div>
  );
}

/** Renders children only when data is loaded; otherwise a skeleton or a clear error. */
export function DataGate({ children }: { children: ReactNode }) {
  const status = useTelemetry((s) => s.status);
  const error = useTelemetry((s) => s.error);
  const setUploadOpen = useTelemetry((s) => s.setUploadOpen);
  const setQualityOpen = useTelemetry((s) => s.setQualityOpen);
  const regenerate = useTelemetry((s) => s.regenerateDemo);
  if (status === "loading") return <PageSkeleton />;
  if (status === "error") {
    return (
      <EmptyState
        icon={<AlertTriangle className="h-5 w-5 text-danger" />}
        title="No data loaded"
        message={
          <>
            <span className="block text-foreground">{error}</span>
            <span className="mt-1 block">
              Check the file against the data contract, or go back to the demo dataset.
            </span>
          </>
        }
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="secondary" onClick={regenerate}>
              Load demo data
            </Button>
            <Button variant="ghost" onClick={() => setUploadOpen(true)}>
              Upload another CSV
            </Button>
            <Button variant="ghost" onClick={() => setQualityOpen(true)}>
              Data quality report
            </Button>
          </div>
        }
      />
    );
  }
  return <>{children}</>;
}

export function TextLink(props: {
  to: string;
  children: ReactNode;
  className?: string;
  params?: Record<string, string>;
}) {
  return (
    <Link
      to={props.to}
      {...(props.params ? { params: props.params } : {})}
      className={cn(
        "text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline",
        props.className,
      )}
    >
      {props.children}
    </Link>
  );
}

/** Legend key: a short stroke of the series colour. */
export function LineKey({ color, dashed }: { color: string; dashed?: boolean }) {
  return (
    <svg width="12" height="8" aria-hidden="true" className="shrink-0">
      <line
        x1="0"
        x2="12"
        y1="4"
        y2="4"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        {...(dashed ? { strokeDasharray: "3 2" } : {})}
      />
    </svg>
  );
}

/** Unit after a chart or column title: "Speed · km/h". */
export function Unit({ children }: { children: ReactNode }) {
  return <span className="font-normal text-dim"> · {children}</span>;
}

/**
 * Small segmented control: one raised track, the selected segment one step lighter.
 * Single choice (value/onChange) or several (values/onToggle).
 */
export function Segmented<T extends string>(props: {
  options: readonly { value: T; label: ReactNode; title?: string }[];
  ariaLabel: string;
  className?: string;
  value?: T;
  onChange?: (v: T) => void;
  values?: readonly T[];
  onToggle?: (v: T) => void;
}) {
  const multi = props.values !== undefined;
  return (
    <div
      role={multi ? "group" : "radiogroup"}
      aria-label={props.ariaLabel}
      className={cn(
        "inline-flex items-center gap-px rounded-md border border-border bg-background p-px",
        props.className,
      )}
    >
      {props.options.map((o) => {
        const on = multi ? props.values!.includes(o.value) : props.value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            {...(multi ? { "aria-pressed": on } : { role: "radio", "aria-checked": on })}
            title={o.title}
            onClick={() => (multi ? props.onToggle?.(o.value) : props.onChange?.(o.value))}
            className={cn(
              "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded px-2 text-[12px] font-medium transition-colors",
              on
                ? "bg-accent text-foreground"
                : "text-dim hover:bg-surface-2 hover:text-muted-foreground",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
