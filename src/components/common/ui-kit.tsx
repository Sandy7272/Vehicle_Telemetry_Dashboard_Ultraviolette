import type { ReactNode } from "react";
import { AlertTriangle, Database, Loader2 } from "lucide-react";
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
    <svg viewBox="0 0 16 16" aria-hidden="true" className={cn("h-4 w-4", className)}>
      <path d="M9.6 0.8 3.2 9.2h4.1L6.2 15.2l6.6-8.6H8.6l1-5.8Z" fill="var(--primary)" />
    </svg>
  );
}

/** Two-tone heading: first words white, the key word red. */
export function PageHeader(props: {
  white: string;
  red: string;
  sub?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
      <div className="min-w-0">
        <h1 className="font-display-caps text-[22px] leading-tight text-foreground md:text-[26px]">
          {props.white} <span className="text-primary">{props.red}</span>
        </h1>
        {props.sub && <div className="mt-2 text-[13px] text-muted-foreground">{props.sub}</div>}
      </div>
      {props.actions && <div className="flex flex-wrap items-center gap-2">{props.actions}</div>}
    </div>
  );
}

export function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h2 className={cn("font-display-caps text-[11px] text-foreground", className)}>{children}</h2>
  );
}

export function Panel(props: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  active?: boolean;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={cn(
        "border border-border bg-surface",
        props.active && "corner-tick",
        props.className,
      )}
    >
      {(props.title || props.actions) && (
        <header className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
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
      <div className={cn("p-4", props.bodyClassName)}>{props.children}</div>
    </section>
  );
}

export function KpiCard(props: {
  label: string;
  value: string;
  unit?: string;
  sub?: ReactNode;
  active?: boolean;
  tone?: "default" | "danger" | "warn";
}) {
  return (
    <div
      className={cn(
        "flex min-h-[112px] flex-col justify-between gap-2 border border-border bg-surface px-4 py-3",
        props.active && "corner-tick",
      )}
    >
      <div className="font-display-caps text-[10px] text-muted-foreground">{props.label}</div>
      <div className="flex items-baseline gap-1.5">
        <span
          className={cn(
            "num text-[30px] leading-none xl:text-[34px]",
            props.tone === "danger"
              ? "text-danger"
              : props.tone === "warn"
                ? "text-warn"
                : "text-foreground",
          )}
        >
          {props.value}
        </span>
        {props.unit && <span className="num text-[13px] text-muted-foreground">{props.unit}</span>}
      </div>
      <div className="line-clamp-2 min-h-4 text-[12px] text-muted-foreground">{props.sub}</div>
    </div>
  );
}

const SEVERITY_STYLE: Record<Severity, string> = {
  critical: "border-danger/60 bg-danger/15 text-danger",
  warning: "border-warn/50 bg-warn/10 text-warn",
  info: "border-info/50 bg-info/10 text-info",
};

export function SeverityChip({ severity }: { severity: Severity }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 border px-1.5 py-px font-display-caps text-[9px]",
        SEVERITY_STYLE[severity],
      )}
    >
      <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
      {severity}
    </span>
  );
}

const REVIEW_STYLE: Record<ReviewStatus, string> = {
  unreviewed: "border-border text-muted-foreground",
  reviewed: "border-ok/50 text-ok",
  false_alarm: "border-border text-dim line-through decoration-1",
  investigate: "border-warn/50 text-warn",
};

export function ReviewChip({ status }: { status: ReviewStatus }) {
  return (
    <span className={cn("inline-flex border px-1.5 py-px text-[11px]", REVIEW_STYLE[status])}>
      {REVIEW_LABELS[status]}
    </span>
  );
}

export function RuleTag({ rule }: { rule: RuleId }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="num text-[11px] text-foreground">{rule}</span>
      <span className="text-[12px] text-muted-foreground">{RULE_LABELS[rule]}</span>
    </span>
  );
}

export function EmptyState(props: {
  title: string;
  message: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 border border-dashed border-border px-6 py-12 text-center",
        props.className,
      )}
    >
      <div className="font-display-caps text-[12px] text-foreground">{props.title}</div>
      <div className="max-w-md text-[13px] text-muted-foreground">{props.message}</div>
      {props.action}
    </div>
  );
}

/** Skeleton shaped like a page: header, KPI row, two panels. Same height as the real thing. */
export function PageSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading data">
      <div className="space-y-3 border-b border-border pb-5">
        <Skeleton className="h-7 w-72 rounded-none bg-surface-2" />
        <Skeleton className="h-4 w-96 rounded-none bg-surface-2" />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-[112px] rounded-none bg-surface" />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_300px]">
        <Skeleton className="h-[640px] rounded-none bg-surface" />
        <Skeleton className="h-[400px] rounded-none bg-surface" />
      </div>
      <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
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
        title="No data loaded"
        message={
          <>
            <span className="block text-danger">{error}</span>
            <span className="mt-2 block">
              Check the file against the data contract, or go back to the demo dataset.
            </span>
          </>
        }
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={regenerate}>
              <Database /> Load demo data
            </Button>
            <Button variant="outline" onClick={() => setUploadOpen(true)}>
              Upload another CSV
            </Button>
            <Button variant="ghost" onClick={() => setQualityOpen(true)}>
              View data quality report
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
        "text-[12px] text-foreground underline decoration-primary decoration-1 underline-offset-4 hover:decoration-2",
        props.className,
      )}
    >
      {props.children}
    </Link>
  );
}

/** Short legend key: a stroke of the series colour. */
export function LineKey({ color, dashed }: { color: string; dashed?: boolean }) {
  return (
    <svg width="16" height="8" aria-hidden="true" className="shrink-0">
      <line
        x1="0"
        x2="16"
        y1="4"
        y2="4"
        stroke={color}
        strokeWidth="2"
        {...(dashed ? { strokeDasharray: "4 3" } : {})}
      />
    </svg>
  );
}

/**
 * Unit suffix for display-caps titles. The display face has no good glyphs for
 * "°" or "%", so units render in the mono face, in their own case.
 */
export function Unit({ children }: { children: ReactNode }) {
  return <span className="num text-[10px] normal-case tracking-normal">({children})</span>;
}
