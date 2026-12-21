import type { ReactNode } from "react";
import {
  AlertTriangle,
  Check,
  CircleDashed,
  Database,
  Loader2,
  Search,
  type LucideIcon,
} from "lucide-react";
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

/** The product mark: the bolt on a tinted tile. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10",
        className,
      )}
      aria-hidden="true"
    >
      <BoltGlyph className="h-4 w-4 text-primary" />
    </span>
  );
}

/** Page heading: title, one-line description, context chips, and actions on the right. */
export function PageHeader(props: {
  title: ReactNode;
  description?: ReactNode;
  /** @deprecated use description */
  sub?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  className?: string | undefined;
}) {
  const description = props.description ?? props.sub;
  return (
    <header
      className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-3", props.className)}
    >
      <div className="min-w-0 max-w-full">
        <h1 className="text-[26px] font-semibold leading-8 tracking-[-0.02em] text-foreground">
          {props.title}
        </h1>
        {description && (
          <p className="mt-1 max-w-3xl text-[14px] leading-5 text-muted-foreground">
            {description}
          </p>
        )}
        {props.meta && <div className="mt-3 flex flex-wrap items-center gap-2">{props.meta}</div>}
      </div>
      {props.actions && <div className="flex flex-wrap items-center gap-2">{props.actions}</div>}
    </header>
  );
}

/** Small context chip under a page title: "Ride C · Hot climb", "demo_rides.csv". */
export function MetaChip({
  icon: Icon,
  children,
  className,
  title,
}: {
  icon?: LucideIcon;
  children: ReactNode;
  className?: string | undefined;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex h-7 max-w-full items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 text-[12px] text-muted-foreground",
        className,
      )}
    >
      {Icon && <Icon className="h-3.5 w-3.5 shrink-0 text-dim" aria-hidden="true" />}
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}

export function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h2 className={cn("text-[16px] font-semibold leading-6 text-foreground", className)}>
      {children}
    </h2>
  );
}

/** A card with an optional header (title, description, actions) and a padded body. */
export function Panel(props: {
  title?: ReactNode;
  description?: ReactNode;
  icon?: LucideIcon;
  actions?: ReactNode;
  children: ReactNode;
  className?: string | undefined;
  bodyClassName?: string;
  headerClassName?: string;
  /** Kept for callers; every panel with a header is ruled under it. */
  divided?: boolean;
  id?: string;
  "aria-label"?: string;
}) {
  const head = !!(props.title || props.actions);
  const Icon = props.icon;
  return (
    <section
      id={props.id}
      aria-label={props["aria-label"]}
      className={cn("min-w-0 rounded-xl border border-border bg-surface", props.className)}
    >
      {head && (
        <header
          className={cn(
            "flex min-h-[52px] flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border px-4 py-2.5",
            props.headerClassName,
          )}
        >
          <div className="flex min-w-[140px] flex-1 items-center gap-2.5">
            {Icon && <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
            <div className="min-w-0">
              {typeof props.title === "string" ? (
                <SectionTitle>{props.title}</SectionTitle>
              ) : (
                props.title
              )}
              {props.description && (
                <p className="truncate text-[12px] leading-4 text-dim">{props.description}</p>
              )}
            </div>
          </div>
          {props.actions && (
            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
              {props.actions}
            </div>
          )}
        </header>
      )}
      <div className={cn("p-4", props.bodyClassName)}>{props.children}</div>
    </section>
  );
}

export type Tone = "critical" | "warning" | "success" | "neutral" | "accent";

const TONE_BADGE: Record<Tone, string> = {
  critical: "border-danger/35 bg-danger/10 text-danger",
  warning: "border-warn/35 bg-warn/10 text-warn",
  success: "border-ok/35 bg-ok/10 text-ok",
  neutral: "border-border-strong bg-surface-2 text-muted-foreground",
  accent: "border-primary/35 bg-primary/10 text-primary",
};
const TONE_TEXT: Record<Tone, string> = {
  critical: "text-danger",
  warning: "text-warn",
  success: "text-ok",
  neutral: "text-muted-foreground",
  accent: "text-primary",
};

/** Pill with a dot and a label. Colour always comes with text. */
export function StatusBadge({
  tone,
  children,
  className,
  icon: Icon,
  dot = true,
  title,
}: {
  tone: Tone;
  children: ReactNode;
  className?: string | undefined;
  icon?: LucideIcon | undefined;
  dot?: boolean;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 text-[12px] font-medium",
        TONE_BADGE[tone],
        className,
      )}
    >
      {Icon ? (
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      ) : dot ? (
        <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      ) : null}
      {children}
    </span>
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
  icon?: LucideIcon;
  /** Replaces the sub line with a coloured status (with its own text). */
  status?: { tone: Tone; label: string } | undefined;
  spark?: ReactNode;
}

/** One metric: icon, label, large value with unit, a supporting line and an optional sparkline. */
export function MetricCard(props: KpiItem & { className?: string }) {
  const Icon = props.icon;
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col rounded-xl border border-border bg-surface px-4 pb-3 pt-3.5 transition-colors duration-150 hover:border-border-strong",
        props.className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        {Icon && (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-surface-2 text-muted-foreground">
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
        )}
        <span className="truncate text-[12px] font-medium uppercase tracking-[0.06em] text-muted-foreground">
          {props.label}
        </span>
      </div>
      <div className="mt-2.5 flex min-w-0 items-baseline gap-1.5">
        <span className="figure truncate text-[30px] font-semibold leading-9 text-foreground">
          {props.value}
        </span>
        {props.unit && (
          <span className="shrink-0 text-[14px] font-medium text-muted-foreground">
            {props.unit}
          </span>
        )}
      </div>
      <div
        className="mt-0.5 min-h-5 truncate text-[12.5px] leading-5 max-sm:whitespace-normal"
        title={props.subTitle}
      >
        {props.status ? (
          <span
            className={cn(
              "inline-flex items-center gap-1.5 font-medium",
              TONE_TEXT[props.status.tone],
            )}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
            {props.status.label}
          </span>
        ) : (
          <span className="text-dim">{props.sub ?? " "}</span>
        )}
      </div>
      {props.spark !== undefined && <div className="mt-2.5 h-8">{props.spark}</div>}
    </div>
  );
}

/** A responsive row of metric cards. */
export function KpiStrip({ items, className }: { items: KpiItem[]; className?: string }) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-3 md:grid-cols-3",
        items.length === 4
          ? "xl:grid-cols-4"
          : items.length === 5
            ? "xl:grid-cols-5"
            : "xl:grid-cols-6",
        className,
      )}
    >
      {items.map((k) => (
        <MetricCard key={k.label} {...k} />
      ))}
    </div>
  );
}

/** @deprecated use MetricCard */
export const KpiCell = MetricCard;

const SEVERITY_DOT: Record<Severity, string> = {
  critical: "bg-danger",
  warning: "bg-warn",
  info: "bg-info",
};
export const SEVERITY_LABEL: Record<Severity, string> = {
  critical: "Critical",
  warning: "Warning",
  info: "Info",
};
export const SEVERITY_TONE: Record<Severity, Tone> = {
  critical: "critical",
  warning: "warning",
  info: "neutral",
};
/** Left accent stripe colour for event cards and rows (use with a before: pseudo-element). */
export const SEVERITY_STRIPE: Record<Severity, string> = {
  critical: "before:bg-danger",
  warning: "before:bg-warn",
  info: "before:bg-info",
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

/** Severity pill: critical red, warning amber, info neutral. */
export function SeverityTag({ severity, className }: { severity: Severity; className?: string }) {
  return (
    <StatusBadge tone={SEVERITY_TONE[severity]} className={className}>
      {SEVERITY_LABEL[severity]}
    </StatusBadge>
  );
}

const REVIEW_TONE: Record<ReviewStatus, Tone> = {
  unreviewed: "neutral",
  reviewed: "success",
  false_alarm: "neutral",
  investigate: "warning",
};

/** Review status pill. */
export function ReviewChip({ status, className }: { status: ReviewStatus; className?: string }) {
  return (
    <StatusBadge
      tone={REVIEW_TONE[status]}
      icon={status === "reviewed" ? Check : status === "unreviewed" ? CircleDashed : undefined}
      dot={status !== "false_alarm"}
      className={cn(status === "false_alarm" && "line-through decoration-1", className)}
    >
      {REVIEW_LABELS[status]}
    </StatusBadge>
  );
}

/** Neutral tag (e.g. "Synthetic demo"). */
export function Tag({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center whitespace-nowrap rounded-md border border-border-strong bg-surface-2 px-2 text-[12px] font-medium text-muted-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function RuleTag({ rule }: { rule: RuleId }) {
  return (
    <span className="inline-flex flex-col">
      <span className="text-[13px] font-medium text-foreground">{RULE_LABELS[rule]}</span>
      <span className="num text-[11px] text-dim">{rule}</span>
    </span>
  );
}

export function EmptyState(props: {
  title: string;
  message: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string | undefined;
  /** Inside a card: no border of its own. */
  bare?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-2 px-6 py-12 text-center",
        !props.bare && "rounded-xl border border-dashed border-border-strong bg-surface",
        props.className,
      )}
    >
      <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface-2 text-muted-foreground">
        {props.icon ?? <Search className="h-4 w-4" aria-hidden="true" />}
      </div>
      <div className="text-[15px] font-semibold text-foreground">{props.title}</div>
      <div className="max-w-md text-[13px] leading-5 text-muted-foreground">{props.message}</div>
      {props.action && <div className="mt-3">{props.action}</div>}
    </div>
  );
}

/** Skeleton shaped like the overview: title, metric cards, chart area and side panel. */
export function PageSkeleton() {
  const sourceName = useTelemetry((s) => s.sourceName);
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading data">
      <div className="space-y-2">
        <Skeleton className="h-8 w-56 rounded-lg bg-surface" />
        <Skeleton className="h-4 w-80 rounded-md bg-surface" />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-[148px] rounded-xl bg-surface" />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(320px,1fr)]">
        <Skeleton className="h-[560px] rounded-xl bg-surface" />
        <Skeleton className="h-[420px] rounded-xl bg-surface" />
      </div>
      <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" /> Loading{" "}
        <span className="num">{sourceName}</span>…
      </div>
    </div>
  );
}

/** A failed load: what went wrong and the ways forward. */
export function ErrorState(props: { title: string; message: ReactNode; action?: ReactNode }) {
  return (
    <div
      role="alert"
      className="mx-auto flex max-w-xl flex-col items-center gap-2 rounded-xl border border-danger/30 bg-surface px-6 py-12 text-center"
    >
      <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl border border-danger/30 bg-danger/10 text-danger">
        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
      </div>
      <div className="text-[15px] font-semibold text-foreground">{props.title}</div>
      <div className="text-[13px] leading-5 text-muted-foreground">{props.message}</div>
      {props.action && <div className="mt-3">{props.action}</div>}
    </div>
  );
}

/** Renders children only when data is loaded; otherwise a skeleton or a clear error. */
export function DataGate({ children }: { children: ReactNode }) {
  const status = useTelemetry((s) => s.status);
  const error = useTelemetry((s) => s.error);
  const setUploadOpen = useTelemetry((s) => s.setUploadOpen);
  const regenerate = useTelemetry((s) => s.regenerateDemo);
  if (status === "loading") return <PageSkeleton />;
  if (status === "error") {
    return (
      <ErrorState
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
            <Button onClick={regenerate}>
              <Database /> Load demo data
            </Button>
            <Button variant="outline" onClick={() => setUploadOpen(true)}>
              Upload another CSV
            </Button>
            <Button variant="ghost" asChild>
              <Link to="/data-quality">Data quality report</Link>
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
  className?: string | undefined;
  params?: Record<string, string>;
}) {
  return (
    <Link
      to={props.to}
      {...(props.params ? { params: props.params } : {})}
      className={cn(
        "text-[13px] font-medium text-primary underline-offset-4 hover:text-primary-hover hover:underline",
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
    <svg width="14" height="8" aria-hidden="true" className="shrink-0">
      <line
        x1="1"
        x2="13"
        y1="4"
        y2="4"
        stroke={color}
        strokeWidth="2.5"
        strokeLinecap="round"
        {...(dashed ? { strokeDasharray: "3 3" } : {})}
      />
    </svg>
  );
}

/** Unit after a chart or column title: "Speed · km/h". */
export function Unit({ children }: { children: ReactNode }) {
  return <span className="font-normal text-dim"> · {children}</span>;
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="num inline-flex h-5 min-w-5 items-center justify-center rounded border border-border-strong bg-surface-2 px-1.5 text-[11px] text-foreground">
      {children}
    </kbd>
  );
}

/**
 * Segmented control: one track, the selected segment raised.
 * Single choice (value/onChange) or several (values/onToggle).
 */
export function Segmented<T extends string>(props: {
  options: readonly { value: T; label: ReactNode; title?: string }[];
  ariaLabel: string;
  className?: string | undefined;
  value?: T;
  onChange?: (v: T) => void;
  values?: readonly T[];
  onToggle?: (v: T) => void;
  size?: "sm" | "md";
}) {
  const multi = props.values !== undefined;
  const sm = props.size === "sm";
  return (
    <div
      role={multi ? "group" : "radiogroup"}
      aria-label={props.ariaLabel}
      className={cn(
        "inline-flex min-w-0 max-w-full items-center gap-0.5 overflow-x-auto rounded-lg border border-border bg-background/70 p-0.5",
        sm ? "h-8" : "h-9",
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
              "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors duration-150",
              sm ? "h-6 px-2 text-[12px]" : "h-7 px-2.5 text-[13px]",
              on
                ? "bg-surface-3 text-foreground shadow-[inset_0_0_0_1px_var(--border-strong)]"
                : "text-muted-foreground hover:bg-surface-2 hover:text-foreground",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
