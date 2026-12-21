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

/**
 * Page title in the display face, two-tone: the last word carries the red accent
 * (a one-word title stays white). An optional one-line description and right-aligned actions.
 */
export function PageHeader(props: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  const cut = props.title.trimEnd().lastIndexOf(" ");
  const lead = cut > 0 ? props.title.slice(0, cut) : props.title;
  const key = cut > 0 ? props.title.slice(cut + 1) : "";
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-border pb-3">
      <div className="min-w-0">
        <h1 className="font-wordmark text-[17px] leading-7 text-foreground">
          {lead}
          {key && <span className="text-primary"> {key}</span>}
        </h1>
        {props.sub && <p className="mt-0.5 text-[13px] text-muted-foreground">{props.sub}</p>}
      </div>
      {props.actions && <div className="flex flex-wrap items-center gap-2">{props.actions}</div>}
    </div>
  );
}

export function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h2 className={cn("font-wordmark text-[10px] leading-4 text-foreground", className)}>
      {children}
    </h2>
  );
}

/** A square panel drawn with a hairline; its header is a ruled label strip. */
export function Panel(props: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** Draw a hairline under the header (for tables and long bodies). */
  divided?: boolean;
}) {
  return (
    <section className={cn("rounded-md border border-border bg-surface", props.className)}>
      {(props.title || props.actions) && (
        <header
          className={cn(
            "flex min-h-10 flex-wrap items-center justify-between gap-2 px-4 py-1.5",
            props.divided && "border-b border-border",
          )}
        >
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
      <div
        className={cn("px-4 pb-4", !(props.title || props.actions) && "pt-4", props.bodyClassName)}
      >
        {props.children}
      </div>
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
    <div className="min-w-0 bg-surface px-4 pb-3 pt-3.5">
      <div className="caption truncate">{props.label}</div>
      <div className="mt-2 flex items-baseline gap-1.5">
        <span className="num text-[28px] font-medium leading-8 tracking-[-0.02em] text-foreground">
          {props.value}
        </span>
        {props.unit && <span className="text-[12px] text-muted-foreground">{props.unit}</span>}
      </div>
      <div className="mt-1 truncate text-[12px] text-dim" title={props.subTitle}>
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
        "inline-flex h-5 items-center rounded border px-1.5 text-[10px] font-medium uppercase tracking-[0.08em]",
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
        "inline-flex h-5 items-center whitespace-nowrap rounded border border-border px-1.5 text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground",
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
