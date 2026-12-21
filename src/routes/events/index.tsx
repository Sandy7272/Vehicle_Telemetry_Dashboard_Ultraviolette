import { useMemo, useState, type ReactNode } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CircleCheck,
  ListFilter,
  OctagonAlert,
  Search,
  TriangleAlert,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  DataGate,
  EmptyState,
  PageHeader,
  Panel,
  ReviewChip,
  SEVERITY_LABEL,
  SEVERITY_STRIPE,
  SeverityTag,
} from "@/components/common/ui-kit";
import { magnitudeText } from "@/components/overview/event-summary";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { THRESHOLDS } from "@/config/thresholds";
import { useAllEvents } from "@/hooks/use-selection";
import { RULE_LABELS, type DetectedEvent, type RuleId, type Severity } from "@/lib/events";
import { fmtNum, fmtTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  REVIEW_LABELS,
  reviewOf,
  useReviews,
  type Review,
  type ReviewStatus,
} from "@/store/reviews";
import { useTelemetry } from "@/store/telemetry";

export const Route = createFileRoute("/events/")({
  head: () => ({ meta: [{ title: "Events · Motor Lab · Vehicle Telemetry" }] }),
  component: () => (
    <DataGate>
      <EventsPage />
    </DataGate>
  ),
});

const SEVERITY_RANK: Record<Severity, number> = { critical: 3, warning: 2, info: 1 };
const REVIEW_RANK: Record<ReviewStatus, number> = {
  unreviewed: 0,
  investigate: 1,
  reviewed: 2,
  false_alarm: 3,
};

type SortKey = "ride" | "event" | "severity" | "onset" | "duration" | "magnitude" | "review";
type Sort = { key: SortKey; dir: "asc" | "desc" };

/** First click on a column sorts the way an investigator usually wants it. */
const FIRST_DIR: Record<SortKey, "asc" | "desc"> = {
  ride: "asc",
  event: "asc",
  severity: "desc",
  onset: "asc",
  duration: "desc",
  magnitude: "desc",
  review: "asc",
};

function Filter(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  const active = props.value !== "all";
  return (
    <Select value={props.value} onValueChange={props.onChange}>
      <SelectTrigger
        className={cn(
          "w-full gap-3 sm:w-auto sm:min-w-[150px]",
          active && "border-primary/50 text-foreground",
        )}
        aria-label={props.label}
      >
        <span className="!flex min-w-0 items-center gap-1.5">
          <span className="text-dim">{props.label}</span>
          <SelectValue />
        </span>
      </SelectTrigger>
      <SelectContent>
        {props.options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** A count that also works as a quick filter. */
function StatCard(props: {
  label: string;
  value: number;
  sub: ReactNode;
  icon: LucideIcon;
  tone: string;
  pressed: boolean;
  onClick: () => void;
}) {
  const Icon = props.icon;
  return (
    <button
      type="button"
      aria-pressed={props.pressed}
      onClick={props.onClick}
      className={cn(
        "group flex min-w-0 flex-col rounded-xl border bg-surface px-4 py-3.5 text-left transition-colors duration-150",
        props.pressed
          ? "border-primary/60 bg-primary/[0.06]"
          : "border-border hover:border-border-strong hover:bg-surface-2/40",
      )}
    >
      <span className="flex items-center gap-2">
        <span
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-md bg-surface-2",
            props.tone,
          )}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="text-[12px] font-medium uppercase tracking-[0.06em] text-muted-foreground">
          {props.label}
        </span>
      </span>
      <span className="figure mt-2.5 text-[30px] font-semibold leading-9 text-foreground">
        {props.value}
      </span>
      <span className="mt-0.5 truncate text-[12.5px] text-dim max-sm:whitespace-normal">
        {props.sub}
      </span>
    </button>
  );
}

function SortHeader(props: {
  label: string;
  k: SortKey;
  sort: Sort;
  onSort: (k: SortKey) => void;
  align?: "right";
}) {
  const active = props.sort.key === props.k;
  const Icon = !active ? ArrowUpDown : props.sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th
      scope="col"
      aria-sort={active ? (props.sort.dir === "asc" ? "ascending" : "descending") : "none"}
      className={cn("px-2 py-1.5 font-medium", props.align === "right" && "text-right")}
    >
      <button
        type="button"
        onClick={() => props.onSort(props.k)}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md px-2 py-1 transition-colors hover:bg-surface-2 hover:text-foreground",
          active ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {props.label}
        <Icon className={cn("h-3.5 w-3.5", !active && "opacity-50")} aria-hidden="true" />
      </button>
    </th>
  );
}

function EventsPage() {
  const events = useAllEvents();
  const rides = useTelemetry((s) => s.rides);
  const reviews = useReviews((s) => s.reviews);
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [ride, setRide] = useState("all");
  const [severity, setSeverity] = useState("all");
  const [rule, setRule] = useState("all");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState<Sort>({ key: "severity", dir: "desc" });

  const label = (id: string) => rides.find((r) => r.id === id)?.label ?? id;

  const counts = useMemo(() => {
    let critical = 0;
    let warning = 0;
    let reviewed = 0;
    let falseAlarm = 0;
    let followUp = 0;
    for (const e of events) {
      if (e.severity === "critical") critical++;
      if (e.severity === "warning") warning++;
      const st = reviewOf(reviews, e.id).status;
      if (st !== "unreviewed") reviewed++;
      if (st === "false_alarm") falseAlarm++;
      if (st === "investigate") followUp++;
    }
    return { critical, warning, reviewed, falseAlarm, followUp };
  }, [events, reviews]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rideLabel = (id: string) => rides.find((r) => r.id === id)?.label ?? id;
    const filtered = events.filter((e) => {
      const st = reviewOf(reviews, e.id).status;
      if (ride !== "all" && e.rideId !== ride) return false;
      if (severity !== "all" && e.severity !== severity) return false;
      if (rule !== "all" && e.ruleId !== rule) return false;
      if (status === "reviewed_any" ? st === "unreviewed" : status !== "all" && st !== status)
        return false;
      if (!q) return true;
      return [RULE_LABELS[e.ruleId], e.ruleId, rideLabel(e.rideId), e.summary, e.id]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
    return sortEvents(filtered, sort, reviews, rideLabel);
  }, [events, rides, reviews, query, ride, severity, rule, status, sort]);

  const anyFilter =
    query !== "" || ride !== "all" || severity !== "all" || rule !== "all" || status !== "all";
  const clear = () => {
    setQuery("");
    setRide("all");
    setSeverity("all");
    setRule("all");
    setStatus("all");
  };
  const onSort = (key: SortKey) =>
    setSort((s) =>
      s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: FIRST_DIR[key] },
    );
  const toggle = (get: string, set: (v: string) => void, value: string) =>
    set(get === value ? "all" : value);
  const open = (e: DetectedEvent) =>
    void navigate({ to: "/events/$eventId", params: { eventId: e.id } });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Events"
        description="Rule-based detections across every loaded ride. The detector reads measured signals only, never the file's labels."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Total events"
          value={events.length}
          sub={`${rides.length} ride${rides.length === 1 ? "" : "s"} scanned`}
          icon={ListFilter}
          tone="text-muted-foreground"
          pressed={!anyFilter}
          onClick={clear}
        />
        <StatCard
          label="Critical"
          value={counts.critical}
          sub={`Temperature peak ≥ ${THRESHOLDS.tempHighC + THRESHOLDS.tempCriticalMarginC} °C (demo)`}
          icon={OctagonAlert}
          tone="text-danger"
          pressed={severity === "critical"}
          onClick={() => toggle(severity, setSeverity, "critical")}
        />
        <StatCard
          label="Warning"
          value={counts.warning}
          sub="Temperature and SOC rules"
          icon={TriangleAlert}
          tone="text-warn"
          pressed={severity === "warning"}
          onClick={() => toggle(severity, setSeverity, "warning")}
        />
        <StatCard
          label="Reviewed"
          value={counts.reviewed}
          sub={`${counts.falseAlarm} false alarm · ${counts.followUp} follow-up`}
          icon={CircleCheck}
          tone="text-ok"
          pressed={status === "reviewed_any"}
          onClick={() => toggle(status, setStatus, "reviewed_any")}
        />
      </div>

      <Panel bodyClassName="p-0">
        <div className="flex flex-col gap-2 border-b border-border p-3 lg:flex-row lg:flex-wrap lg:items-center">
          <div className="relative w-full lg:w-[260px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dim"
              aria-hidden="true"
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search events, rides, rules"
              aria-label="Search events"
              className="pl-9"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <Filter
              label="Ride"
              value={ride}
              onChange={setRide}
              options={[
                { value: "all", label: "All" },
                ...rides.map((r) => ({ value: r.id, label: r.label })),
              ]}
            />
            <Filter
              label="Severity"
              value={severity}
              onChange={setSeverity}
              options={[
                { value: "all", label: "All" },
                ...(["critical", "warning", "info"] as Severity[]).map((s) => ({
                  value: s,
                  label: SEVERITY_LABEL[s],
                })),
              ]}
            />
            <Filter
              label="Rule"
              value={rule}
              onChange={setRule}
              options={[
                { value: "all", label: "All" },
                ...(Object.keys(RULE_LABELS) as RuleId[]).map((r) => ({
                  value: r,
                  label: RULE_LABELS[r],
                })),
              ]}
            />
            <Filter
              label="Review"
              value={status}
              onChange={setStatus}
              options={[
                { value: "all", label: "Any" },
                { value: "reviewed_any", label: "Any reviewed" },
                ...(Object.keys(REVIEW_LABELS) as ReviewStatus[]).map((s) => ({
                  value: s,
                  label: REVIEW_LABELS[s],
                })),
              ]}
            />
          </div>
          <div className="flex items-center gap-3 lg:ml-auto">
            {anyFilter && (
              <Button variant="ghost" size="sm" onClick={clear}>
                <X /> Clear filters
              </Button>
            )}
            <span className="text-[13px] tabular-nums text-dim" aria-live="polite">
              {rows.length} of {events.length}
            </span>
          </div>
        </div>

        {rows.length === 0 ? (
          <EmptyState
            bare
            title={events.length === 0 ? "No events detected" : "No matching events"}
            message={
              events.length === 0
                ? "The detector found nothing above its thresholds in the loaded rides."
                : "No event matches these filters."
            }
            action={
              anyFilter ? (
                <Button variant="outline" size="sm" onClick={clear}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="relative hidden overflow-x-auto md:block">
              <table className="w-full min-w-[900px] text-[13.5px]">
                <thead>
                  <tr className="border-b border-border bg-surface-2/50 text-left text-[12.5px]">
                    <SortHeader label="Ride" k="ride" sort={sort} onSort={onSort} />
                    <SortHeader label="Event" k="event" sort={sort} onSort={onSort} />
                    <SortHeader label="Severity" k="severity" sort={sort} onSort={onSort} />
                    <SortHeader label="Onset" k="onset" sort={sort} onSort={onSort} />
                    <SortHeader label="Duration" k="duration" sort={sort} onSort={onSort} />
                    <SortHeader label="Magnitude" k="magnitude" sort={sort} onSort={onSort} />
                    <SortHeader label="Review" k="review" sort={sort} onSort={onSort} />
                    <th scope="col" className="px-4 py-1.5 text-right font-medium">
                      <span className="sr-only">Action</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((e) => (
                    <tr
                      key={e.id}
                      onClick={() => open(e)}
                      className="group cursor-pointer border-b border-border/70 transition-colors duration-150 last:border-0 hover:bg-surface-2/50"
                    >
                      <td
                        className={cn(
                          "relative px-4 py-3 text-foreground before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-r",
                          SEVERITY_STRIPE[e.severity],
                        )}
                      >
                        {label(e.rideId)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">{RULE_LABELS[e.ruleId]}</div>
                        <div className="num text-[11.5px] text-dim">{e.ruleId}</div>
                      </td>
                      <td className="px-4 py-3">
                        <SeverityTag severity={e.severity} />
                      </td>
                      <td className="num px-4 py-3 text-muted-foreground">
                        {fmtTime(e.onsetS)}
                        <span className="text-dim"> – {fmtTime(e.endS)}</span>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-muted-foreground">
                        {fmtNum(e.durationS, 0)} s
                      </td>
                      <td className="px-4 py-3 tabular-nums text-foreground">{magnitudeText(e)}</td>
                      <td className="px-4 py-3">
                        <ReviewChip status={reviewOf(reviews, e.id).status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button asChild variant="outline" size="sm">
                          <Link
                            to="/events/$eventId"
                            params={{ eventId: e.id }}
                            onClick={(ev) => ev.stopPropagation()}
                            aria-label={`Investigate ${RULE_LABELS[e.ruleId]} in ${label(e.rideId)} at ${fmtTime(e.onsetS)}`}
                          >
                            Investigate
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-border md:hidden">
              {rows.map((e) => (
                <li key={e.id}>
                  <Link
                    to="/events/$eventId"
                    params={{ eventId: e.id }}
                    className={cn(
                      "relative block px-4 py-3 transition-colors before:absolute before:inset-y-3 before:left-0 before:w-[3px] before:rounded-r hover:bg-surface-2/50",
                      SEVERITY_STRIPE[e.severity],
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-medium text-foreground">{RULE_LABELS[e.ruleId]}</div>
                        <div className="text-[12.5px] text-dim">
                          {label(e.rideId)} · <span className="num">{fmtTime(e.onsetS)}</span> ·{" "}
                          {fmtNum(e.durationS, 0)} s
                        </div>
                      </div>
                      <SeverityTag severity={e.severity} />
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <span className="text-[13px] tabular-nums text-foreground">
                        {magnitudeText(e)}
                      </span>
                      <ReviewChip status={reviewOf(reviews, e.id).status} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
    </div>
  );
}

function sortEvents(
  rows: DetectedEvent[],
  sort: Sort,
  reviews: Record<string, Review>,
  rideLabel: (id: string) => string,
): DetectedEvent[] {
  const value = (e: DetectedEvent): number | string => {
    switch (sort.key) {
      case "ride":
        return rideLabel(e.rideId);
      case "event":
        return RULE_LABELS[e.ruleId];
      case "severity":
        return SEVERITY_RANK[e.severity];
      case "onset":
        return e.onsetS;
      case "duration":
        return e.durationS;
      case "magnitude":
        return e.peak ?? Number.NEGATIVE_INFINITY;
      case "review":
        return REVIEW_RANK[reviewOf(reviews, e.id).status];
    }
  };
  const sign = sort.dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    const c =
      typeof va === "number" && typeof vb === "number"
        ? va - vb
        : String(va).localeCompare(String(vb));
    if (c !== 0) return c * sign;
    // Stable tie-break: ride, then onset.
    return rideLabel(a.rideId).localeCompare(rideLabel(b.rideId)) || a.onsetS - b.onsetS;
  });
}
