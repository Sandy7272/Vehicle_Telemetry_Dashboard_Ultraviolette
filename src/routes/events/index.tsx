import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import {
  DataGate,
  EmptyState,
  PageHeader,
  Panel,
  ReviewChip,
  SeverityChip,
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
    <label className="flex flex-col gap-1">
      <span className="font-display-caps text-[9px] text-dim">{props.label}</span>
      <Select value={props.value} onValueChange={props.onChange}>
        <SelectTrigger className="h-9 w-[190px] rounded-sm" aria-label={props.label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {props.options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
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
    <div className="space-y-6">
      <PageHeader
        white="Detected"
        red="Events"
        sub={`${events.length} event${events.length === 1 ? "" : "s"} across ${rides.length} ride${rides.length === 1 ? "" : "s"}, from fixed rules. The event_label column in the file is never used for detection.`}
      />
      <div className="flex flex-wrap items-end gap-3">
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
              label: `${r} · ${RULE_LABELS[r]}`,
            })),
          ]}
        />
        <Filter
          label="Review status"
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
        <span className="num ml-auto pb-2 text-[12px] text-muted-foreground">
          {rows.length} of {events.length} shown
        </span>
      </div>

      <Panel bodyClassName="p-0">
        {rows.length === 0 ? (
          <EmptyState
            className="m-4"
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
                    <th
                      key={h}
                      className="px-4 py-2.5 font-display-caps text-[9px] font-normal text-muted-foreground"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr
                    key={e.id}
                    className="cursor-pointer border-b border-border/60 transition-colors hover:bg-surface-2"
                    onClick={() =>
                      void navigate({ to: "/events/$eventId", params: { eventId: e.id } })
                    }
                  >
                    <td className="px-4 py-2.5 text-foreground">{label(e.rideId)}</td>
                    <td className="px-4 py-2.5">
                      <div className="num text-[12px] text-foreground">{e.ruleId}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {RULE_LABELS[e.ruleId]}
                      </div>
                    </td>
                    <td className="num px-4 py-2.5">{fmtTime(e.onsetS)}</td>
                    <td className="num px-4 py-2.5">{fmtTime(e.endS)}</td>
                    <td className="num px-4 py-2.5">{fmtNum(e.durationS, 0)} s</td>
                    <td className="num px-4 py-2.5">{magnitudeText(e)}</td>
                    <td className="px-4 py-2.5">
                      <SeverityChip severity={e.severity} />
                    </td>
                    <td className="px-4 py-2.5">
                      <ReviewChip status={reviewOf(reviews, e.id).status} />
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Link
                        to="/events/$eventId"
                        params={{ eventId: e.id }}
                        onClick={(ev) => ev.stopPropagation()}
                        className="inline-flex items-center gap-1 text-[12px] text-foreground underline decoration-primary underline-offset-4"
                      >
                        Open <ArrowRight className="h-3 w-3" aria-hidden="true" />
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
