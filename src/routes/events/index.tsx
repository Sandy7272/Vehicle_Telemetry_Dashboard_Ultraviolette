import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import {
  DataGate,
  EmptyState,
  PageHeader,
  Panel,
  ReviewChip,
  SeverityTag,
} from "@/components/common/ui-kit";
import { magnitudeText } from "@/components/overview/event-summary";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAllEvents } from "@/hooks/use-selection";
import { RULE_LABELS, type RuleId } from "@/lib/events";
import { fmtNum, fmtTime } from "@/lib/format";
import { REVIEW_LABELS, reviewOf, useReviews, type ReviewStatus } from "@/store/reviews";
import { useTelemetry } from "@/store/telemetry";

export const Route = createFileRoute("/events/")({
  head: () => ({ meta: [{ title: "Events · Motor Lab · Telemetry Explorer" }] }),
  component: () => (
    <DataGate>
      <EventsPage />
    </DataGate>
  ),
});

function Filter(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <Select value={props.value} onValueChange={props.onChange}>
      <SelectTrigger className="w-auto min-w-[150px] gap-3" aria-label={props.label}>
        <span className="!flex items-center gap-1.5">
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

function EventsPage() {
  const events = useAllEvents();
  const rides = useTelemetry((s) => s.rides);
  const reviews = useReviews((s) => s.reviews);
  const navigate = useNavigate();
  const [ride, setRide] = useState("all");
  const [rule, setRule] = useState("all");
  const [status, setStatus] = useState("all");

  const rows = useMemo(
    () =>
      events.filter(
        (e) =>
          (ride === "all" || e.rideId === ride) &&
          (rule === "all" || e.ruleId === rule) &&
          (status === "all" || reviewOf(reviews, e.id).status === status),
      ),
    [events, ride, rule, status, reviews],
  );
  const label = (id: string) => rides.find((r) => r.id === id)?.label ?? id;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Events"
        sub={`${events.length} event${events.length === 1 ? "" : "s"} across ${rides.length} ride${rides.length === 1 ? "" : "s"}, from fixed rules. The file's event_label column is never used for detection.`}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Filter
          label="Ride"
          value={ride}
          onChange={setRide}
          options={[
            { value: "all", label: "All rides" },
            ...rides.map((r) => ({ value: r.id, label: r.label })),
          ]}
        />
        <Filter
          label="Rule"
          value={rule}
          onChange={setRule}
          options={[
            { value: "all", label: "All rules" },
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
            { value: "all", label: "Any status" },
            ...(Object.keys(REVIEW_LABELS) as ReviewStatus[]).map((s) => ({
              value: s,
              label: REVIEW_LABELS[s],
            })),
          ]}
        />
        <span className="ml-auto text-[12px] tabular-nums text-dim">
          {rows.length} of {events.length} shown
        </span>
      </div>

      <Panel bodyClassName="p-0">
        {rows.length === 0 ? (
          <EmptyState
            title="No matching events"
            message={
              events.length === 0
                ? "The detector found no events in the loaded rides."
                : "Change the filters to see more events."
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-[13px]">
              <thead>
                <tr className="border-b border-border text-left">
                  {[
                    "Ride",
                    "Rule",
                    "Onset",
                    "End",
                    "Duration",
                    "Magnitude",
                    "Severity",
                    "Review",
                    "",
                  ].map((h) => (
                    <th key={h} className="px-4 py-2 text-[12px] font-medium text-muted-foreground">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr
                    key={e.id}
                    className="cursor-pointer border-b border-grid transition-colors last:border-0 hover:bg-surface-2/60"
                    onClick={() =>
                      void navigate({ to: "/events/$eventId", params: { eventId: e.id } })
                    }
                  >
                    <td className="px-4 py-2 text-foreground">{label(e.rideId)}</td>
                    <td className="px-4 py-2">
                      <div className="text-foreground">{RULE_LABELS[e.ruleId]}</div>
                      <div className="num text-[11px] text-dim">{e.ruleId}</div>
                    </td>
                    <td className="num px-4 py-2 text-muted-foreground">{fmtTime(e.onsetS)}</td>
                    <td className="num px-4 py-2 text-muted-foreground">{fmtTime(e.endS)}</td>
                    <td className="px-4 py-2 tabular-nums text-muted-foreground">
                      {fmtNum(e.durationS, 0)} s
                    </td>
                    <td className="px-4 py-2 tabular-nums text-foreground">{magnitudeText(e)}</td>
                    <td className="px-4 py-2">
                      <SeverityTag severity={e.severity} />
                    </td>
                    <td className="px-4 py-2">
                      <ReviewChip status={reviewOf(reviews, e.id).status} />
                    </td>
                    <td className="px-2 py-2 text-right">
                      <Link
                        to="/events/$eventId"
                        params={{ eventId: e.id }}
                        onClick={(ev) => ev.stopPropagation()}
                        className="inline-flex h-7 w-7 items-center justify-center rounded text-dim transition-colors hover:bg-accent hover:text-foreground"
                        aria-label={`Open ${RULE_LABELS[e.ruleId]} in ${label(e.rideId)} at ${fmtTime(e.onsetS)}`}
                      >
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
