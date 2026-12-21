import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, CheckCircle2, Crosshair, ShieldCheck, TriangleAlert, X } from "lucide-react";
import { SIGNALS } from "@/config/signals";
import {
  EmptyState,
  LineKey,
  Panel,
  ReviewChip,
  SEVERITY_STRIPE,
  Segmented,
  SeverityTag,
} from "@/components/common/ui-kit";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { eventFocusWindow, RULE_INFO, RULE_LABELS, type DetectedEvent } from "@/lib/events";
import { fmtNum, fmtTime } from "@/lib/format";
import type { SignalKey } from "@/lib/metrics";
import { nearestSample } from "@/lib/telemetry/lookup";
import type { Ride, TimeWindow } from "@/lib/telemetry/types";
import { cn } from "@/lib/utils";
import { REVIEW_LABELS, reviewOf, useReviews, type ReviewStatus } from "@/store/reviews";
import { useTelemetry } from "@/store/telemetry";

export function magnitudeText(e: DetectedEvent): string {
  const info = RULE_INFO[e.ruleId];
  if (e.peak === null) return "—";
  if (e.ruleId === "SOC_JUMP")
    return `${info.peakLabel} +${fmtNum(e.peak, info.digits)} ${info.unit}`;
  return `${info.peakLabel} ${fmtNum(e.peak, info.digits)} ${info.unit}`;
}

/** The event's peak value with its unit, without the label: "57.9 °C", "+2.4 pp". */
export function peakText(e: DetectedEvent): string {
  const info = RULE_INFO[e.ruleId];
  if (e.peak === null) return "—";
  return `${e.ruleId === "SOC_JUMP" ? "+" : ""}${fmtNum(e.peak, info.digits)} ${info.unit}`;
}

const SUPPORT: SignalKey[] = ["speedKmh", "powerKw", "batteryTempC", "socPct"];

const STATUS_OPTIONS: { value: ReviewStatus; label: string }[] = [
  { value: "reviewed", label: "Reviewed" },
  { value: "false_alarm", label: "False alarm" },
  { value: "investigate", label: "Follow up" },
];

function Meta({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11.5px] text-dim">{label}</dt>
      <dd className="truncate text-[13px] font-medium tabular-nums text-foreground">{children}</dd>
    </div>
  );
}

/** Values at the event's peak (or onset), review status and a note. Shown on the selected card. */
function Investigation({ event, ride }: { event: DetectedEvent; ride: Ride }) {
  const review = useReviews((s) => reviewOf(s.reviews, event.id));
  const setStatus = useReviews((s) => s.setStatus);
  const setNote = useReviews((s) => s.setNote);
  const at = event.peakAtS ?? event.onsetS;
  const s = nearestSample(ride.samples, at);
  const noteId = `note-${event.id}`;
  return (
    <div className="mt-3 space-y-3 border-t border-border pt-3">
      <div>
        <div className="mb-1.5 flex items-baseline justify-between text-[12px]">
          <span className="font-medium text-muted-foreground">
            Supporting telemetry at {event.peakAtS !== null ? "peak" : "onset"}
          </span>
          <span className="num text-dim">{fmtTime(at)}</span>
        </div>
        <dl className="grid grid-cols-2 gap-1.5">
          {SUPPORT.map((k) => (
            <div
              key={k}
              className="flex items-center gap-1.5 rounded-md bg-background/50 px-2 py-1.5"
            >
              <LineKey color={SIGNALS[k].color} />
              <dt className="sr-only">{SIGNALS[k].label}</dt>
              <dd className="num truncate text-[12.5px] text-foreground">
                {s ? fmtNum(s[k], SIGNALS[k].digits) : "—"}{" "}
                <span className="text-[11px] text-dim">{SIGNALS[k].unit}</span>
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="space-y-1.5">
        <div className="text-[12px] font-medium text-muted-foreground">Review</div>
        <Segmented
          size="sm"
          ariaLabel="Review status"
          className="w-full"
          {...(review.status === "unreviewed" ? {} : { value: review.status })}
          onChange={(v) => setStatus(event.id, v === review.status ? "unreviewed" : v)}
          options={STATUS_OPTIONS.map((o) => ({
            value: o.value,
            label: o.label,
            title: REVIEW_LABELS[o.value],
          }))}
        />
        <label htmlFor={noteId} className="sr-only">
          Review note
        </label>
        <Textarea
          id={noteId}
          value={review.note}
          onChange={(e) => setNote(event.id, e.target.value)}
          placeholder="Add a review note…"
          rows={2}
          className="resize-none text-[13px]"
        />
        <p className="text-[11.5px] text-dim">Saved in this browser.</p>
      </div>
    </div>
  );
}

/** Event investigation list for the selected ride: one card per detected event. */
export function EventSummary({
  ride,
  events,
  full,
}: {
  ride: Ride;
  events: readonly DetectedEvent[];
  full: TimeWindow;
}) {
  const selectedEventId = useTelemetry((s) => s.selectedEventId);
  const focusEvent = useTelemetry((s) => s.focusEvent);
  const selectEvent = useTelemetry((s) => s.selectEvent);
  const setTimeWindow = useTelemetry((s) => s.setTimeWindow);
  const reviews = useReviews((s) => s.reviews);
  const critical = events.filter((e) => e.severity === "critical").length;
  const warning = events.filter((e) => e.severity === "warning").length;

  return (
    <Panel
      icon={TriangleAlert}
      title="Events"
      description={
        events.length === 0
          ? "Nothing detected in this ride"
          : [
              `${events.length} detected`,
              critical ? `${critical} critical` : null,
              warning ? `${warning} warning` : null,
            ]
              .filter(Boolean)
              .join(" · ")
      }
      actions={
        <Link
          to="/events"
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground"
        >
          All events <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      }
      bodyClassName="p-3"
    >
      {events.length === 0 ? (
        <EmptyState
          bare
          className="py-8"
          icon={<ShieldCheck className="h-4 w-4 text-ok" aria-hidden="true" />}
          title="No events in this ride"
          message="The detector checks battery temperature, SOC jumps and data gaps."
        />
      ) : (
        <ul className="space-y-2">
          {events.map((e) => {
            const active = e.id === selectedEventId;
            const review = reviewOf(reviews, e.id).status;
            return (
              <li key={e.id}>
                <article
                  aria-label={`${RULE_LABELS[e.ruleId]} at ${fmtTime(e.onsetS)}`}
                  className={cn(
                    "relative overflow-hidden rounded-lg border bg-background/40 py-3 pl-4 pr-3 transition-colors duration-150",
                    "before:absolute before:inset-y-0 before:left-0 before:w-[3px]",
                    SEVERITY_STRIPE[e.severity],
                    active
                      ? "border-primary/50 bg-primary/[0.05]"
                      : "border-border hover:border-border-strong",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-[14px] font-semibold leading-5 text-foreground">
                      {RULE_LABELS[e.ruleId]}
                    </h3>
                    <SeverityTag severity={e.severity} />
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
                    <Meta label="Start">{fmtTime(e.onsetS)}</Meta>
                    <Meta label="Duration">{fmtNum(e.durationS, 0)} s</Meta>
                    <Meta label={RULE_INFO[e.ruleId].peakLabel}>{peakText(e)}</Meta>
                    <Meta label="Rule">
                      <span className="num text-[12px] font-normal">{e.ruleId}</span>
                    </Meta>
                  </dl>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <ReviewChip status={review} />
                    <div className="ml-auto flex items-center gap-1">
                      {active ? (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => {
                            selectEvent(null);
                            setTimeWindow(null);
                          }}
                        >
                          <X /> Close
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => focusEvent(e, eventFocusWindow(e, full))}
                          aria-label={`Investigate ${RULE_LABELS[e.ruleId]} at ${fmtTime(e.onsetS)}`}
                        >
                          <Crosshair /> Investigate
                        </Button>
                      )}
                      <Button variant="ghost" size="icon-xs" asChild>
                        <Link
                          to="/events/$eventId"
                          params={{ eventId: e.id }}
                          aria-label={`Open full details of ${RULE_LABELS[e.ruleId]} at ${fmtTime(e.onsetS)}`}
                          title="Open full details"
                        >
                          <ArrowUpRight />
                        </Link>
                      </Button>
                    </div>
                  </div>
                  {active && <Investigation event={e} ride={ride} />}
                </article>
              </li>
            );
          })}
        </ul>
      )}
      {events.length > 0 && !selectedEventId && (
        <p className="mt-3 flex items-center gap-1.5 px-1 text-[12px] text-dim">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          Investigate zooms every chart to the event and opens its review.
        </p>
      )}
    </Panel>
  );
}
