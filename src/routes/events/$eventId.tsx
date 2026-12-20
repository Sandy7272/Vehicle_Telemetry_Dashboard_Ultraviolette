import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Check, Eye, MessageSquareText, Search, X } from "lucide-react";
import { SIGNALS } from "@/config/signals";
import { ChartStack } from "@/components/charts/chart-stack";
import {
  DataGate,
  EmptyState,
  KpiCard,
  PageHeader,
  Panel,
  ReviewChip,
  SectionTitle,
  SeverityChip,
} from "@/components/common/ui-kit";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAllEvents, useRide } from "@/hooks/use-selection";
import { eventFocusWindow, RULE_INFO, RULE_LABELS, type DetectedEvent } from "@/lib/events";
import { fmtNum, fmtTime, fmtWindow } from "@/lib/format";
import { sliceWindow, type SignalKey } from "@/lib/metrics";
import { fullWindow, nearestSample } from "@/lib/telemetry/lookup";
import type { Ride } from "@/lib/telemetry/types";
import { cn } from "@/lib/utils";
import { REVIEW_LABELS, reviewOf, useReviews, type ReviewStatus } from "@/store/reviews";
import { useTelemetry } from "@/store/telemetry";

export const Route = createFileRoute("/events/$eventId")({
  head: () => ({ meta: [{ title: "Event detail · Motor Lab · Telemetry Explorer" }] }),
  component: () => (
    <DataGate>
      <EventDetailPage />
    </DataGate>
  ),
});

const PRIMARY: Record<DetectedEvent["ruleId"], SignalKey> = {
  TEMP_HIGH: "batteryTempC",
  SOC_JUMP: "socPct",
  GAP: "speedKmh",
};

function EventDetailPage() {
  const { eventId } = Route.useParams();
  const all = useAllEvents();
  const index = all.findIndex((e) => e.id === eventId);
  const event = index >= 0 ? all[index]! : null;
  const ride = useRide(event?.rideId ?? null);
  if (!event || !ride) {
    return (
      <EmptyState
        title="Event not found"
        message={`No event with id "${eventId}" exists in the loaded data. It may belong to a file that is no longer loaded.`}
        action={
          <Link
            to="/events"
            className="text-[13px] underline decoration-primary underline-offset-4"
          >
            Back to all events
          </Link>
        }
      />
    );
  }
  const prev = index > 0 ? all[index - 1]! : null;
  const next = index < all.length - 1 ? all[index + 1]! : null;
  return <EventDetail key={event.id} event={event} ride={ride} prev={prev} next={next} />;
}

const REVIEW_ACTIONS: { status: ReviewStatus; label: string; icon: typeof Check }[] = [
  { status: "reviewed", label: "Mark reviewed", icon: Check },
  { status: "false_alarm", label: "False alarm", icon: X },
  { status: "investigate", label: "Investigate further", icon: Search },
];

function EventDetail({
  event,
  ride,
  prev,
  next,
}: {
  event: DetectedEvent;
  ride: Ride;
  prev: DetectedEvent | null;
  next: DetectedEvent | null;
}) {
  const navigate = useNavigate();
  const focusEvent = useTelemetry((s) => s.focusEvent);
  const review = useReviews((s) => reviewOf(s.reviews, event.id));
  const setStatus = useReviews((s) => s.setStatus);
  const setNote = useReviews((s) => s.setNote);
  const [cursorT, setCursorT] = useState<number | null>(null);

  const info = RULE_INFO[event.ruleId];
  const full = fullWindow(ride);
  const window = eventFocusWindow(event, full);
  const primary = PRIMARY[event.ruleId];
  const signals = useMemo<SignalKey[]>(
    () => (primary === "speedKmh" ? ["speedKmh", "powerKw"] : [primary, "powerKw"]),
    [primary],
  );
  const bands = useMemo(
    () => [{ id: event.id, startS: event.onsetS, endS: event.endS, active: true }],
    [event],
  );
  const rows = sliceWindow(ride.samples, window);
  const peakSample = event.peakAtS !== null ? nearestSample(ride.samples, event.peakAtS) : null;
  const labels = [
    ...new Set(
      sliceWindow(ride.samples, { startS: event.onsetS - 5, endS: event.endS + 5 })
        .map((s) => s.eventLabel)
        .filter(Boolean),
    ),
  ];

  const peakValue =
    event.peak === null
      ? "—"
      : event.ruleId === "SOC_JUMP"
        ? `+${fmtNum(event.peak, info.digits)}`
        : fmtNum(event.peak, info.digits);
  const question =
    event.ruleId === "TEMP_HIGH"
      ? `Describe the temperature event in ${ride.label} between ${fmtTime(event.onsetS)} and ${fmtTime(event.endS)}: peak temperature and when, and the speed and power around it.`
      : event.ruleId === "SOC_JUMP"
        ? `Show the SOC samples around ${fmtTime(event.onsetS)} in ${ride.label} and the events in that window.`
        : `What happened around the data gap at ${fmtTime(event.onsetS)} in ${ride.label}?`;

  return (
    <div className="space-y-6">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground"
      >
        <Link to="/events" className="hover:text-foreground">
          Events
        </Link>
        <span aria-hidden="true">/</span>
        <span>{ride.label}</span>
        <span aria-hidden="true">/</span>
        <span className="num text-foreground">
          {event.ruleId} · {fmtTime(event.onsetS)}
        </span>
      </nav>
      <PageHeader
        white="Event"
        red="Detail"
        sub={
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-foreground">{RULE_LABELS[event.ruleId]}</span>
            <span>·</span>
            <span>
              {ride.label}
              {ride.scenario ? ` · ${ride.scenario}` : ""}
            </span>
            <SeverityChip severity={event.severity} />
            <ReviewChip status={review.status} />
          </span>
        }
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => {
                focusEvent(event, window);
                void navigate({ to: "/" });
              }}
            >
              <Eye /> Open in overview
            </Button>
            <Button
              onClick={() =>
                void navigate({
                  to: "/ai",
                  search: { q: question, ride: ride.id, from: window.startS, to: window.endS },
                })
              }
            >
              <MessageSquareText /> Ask AI about this event
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiCard
          label="Onset"
          value={fmtTime(event.onsetS)}
          sub={<span className="num">ends {fmtTime(event.endS)}</span>}
        />
        <KpiCard
          label="Duration"
          value={fmtNum(event.durationS, 0)}
          unit="s"
          sub={`${sliceWindow(ride.samples, { startS: event.onsetS, endS: event.endS }).length} samples`}
        />
        <KpiCard
          label={info.peakLabel}
          value={peakValue}
          unit={info.unit}
          tone={event.severity === "critical" ? "danger" : "warn"}
          active
          sub={
            event.peakAtS !== null ? <span className="num">at {fmtTime(event.peakAtS)}</span> : ""
          }
        />
        <KpiCard
          label="Demo threshold"
          value={fmtNum(info.threshold, info.digits)}
          unit={info.unit}
          sub="fictional demo value"
        />
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel
          title={`Focused view · ${fmtWindow(window.startS, window.endS)}`}
          bodyClassName="px-2 py-3"
        >
          <ChartStack
            ride={ride}
            window={window}
            signals={signals}
            height={130}
            bands={bands}
            markers={[event.onsetS]}
            cursorT={cursorT}
            onCursor={setCursorT}
          />
          <p className="px-3 pt-2 text-[11px] text-dim">
            Red band: the detected interval. The view shows the event ± 60 s.
          </p>
        </Panel>

        <div className="space-y-4">
          <Panel title="Event evidence" active>
            <dl className="space-y-3 text-[13px]">
              <div>
                <dt className="font-display-caps text-[9px] text-dim">Detection rule</dt>
                <dd className="mt-1 text-foreground">{info.ruleText}</dd>
              </div>
              {peakSample && (
                <div>
                  <dt className="font-display-caps text-[9px] text-dim">{info.peakLabel} sample</dt>
                  <dd className="num mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[12px]">
                    <span className="text-muted-foreground">Elapsed</span>
                    <span className="text-right">{fmtTime(peakSample.t)}</span>
                    {(
                      ["batteryTempC", "socPct", "speedKmh", "powerKw", "currentA"] as SignalKey[]
                    ).map((k) => (
                      <span key={k} className="contents">
                        <span className="text-muted-foreground">{SIGNALS[k].label}</span>
                        <span className="text-right">
                          {fmtNum(peakSample[k], SIGNALS[k].digits)} {SIGNALS[k].unit}
                        </span>
                      </span>
                    ))}
                  </dd>
                </div>
              )}
              <div>
                <dt className="font-display-caps text-[9px] text-dim">Suggested next step</dt>
                <dd className="mt-1 text-foreground">{info.nextStep}</dd>
              </div>
              <div>
                <dt className="font-display-caps text-[9px] text-dim">
                  Ground-truth label (validation only)
                </dt>
                <dd className="mt-1 text-[12px] text-muted-foreground">
                  {labels.length > 0 ? (
                    <>
                      File labels this interval{" "}
                      <span className="num text-foreground">{labels.join(", ")}</span>. The detector
                      did not read it.
                    </>
                  ) : (
                    "No event_label in this interval."
                  )}
                </dd>
              </div>
            </dl>
          </Panel>

          <Panel title="Review">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Review status">
              {REVIEW_ACTIONS.map(({ status, label, icon: Icon }) => {
                const on = review.status === status;
                return (
                  <Button
                    key={status}
                    variant={on ? "default" : "outline"}
                    size="sm"
                    aria-pressed={on}
                    onClick={() => setStatus(event.id, on ? "unreviewed" : status)}
                  >
                    <Icon /> {label}
                  </Button>
                );
              })}
            </div>
            <label className="mt-4 block">
              <span className="font-display-caps text-[9px] text-dim">Note</span>
              <Textarea
                value={review.note}
                onChange={(e) => setNote(event.id, e.target.value)}
                placeholder="What did you check? What is still open?"
                className="mt-1 min-h-24 rounded-sm"
                maxLength={2000}
              />
            </label>
            <p className="mt-2 text-[11px] text-dim">
              Status: {REVIEW_LABELS[review.status]}. Saved in this browser (localStorage).
            </p>
          </Panel>
        </div>
      </div>

      <Panel
        title={`Raw samples · ${fmtWindow(window.startS, window.endS)}`}
        actions={
          <span className="num text-[11px] text-muted-foreground">
            {rows.length} rows · red = inside event
          </span>
        }
        bodyClassName="p-0"
      >
        <div className="max-h-[420px] overflow-auto">
          <table className="w-full min-w-[760px] text-[12px]">
            <thead className="sticky top-0 bg-surface-2 text-left text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-normal">Elapsed</th>
                {(
                  [
                    "speedKmh",
                    "motorRpm",
                    "batteryTempC",
                    "voltageV",
                    "currentA",
                    "powerKw",
                    "socPct",
                  ] as SignalKey[]
                ).map((k) => (
                  <th key={k} className="px-3 py-2 text-right font-normal">
                    {SIGNALS[k].label} ({SIGNALS[k].unit})
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="num">
              {rows.map((s) => {
                const inside = s.t >= event.onsetS && s.t <= event.endS;
                return (
                  <tr
                    key={s.t}
                    className={cn(
                      "border-t border-border/50",
                      inside && "bg-danger/10",
                      s.t === event.peakAtS && "bg-danger/25",
                    )}
                    onMouseEnter={() => setCursorT(s.t)}
                  >
                    <td className="px-3 py-1">{fmtTime(s.t)}</td>
                    {(
                      [
                        "speedKmh",
                        "motorRpm",
                        "batteryTempC",
                        "voltageV",
                        "currentA",
                        "powerKw",
                        "socPct",
                      ] as SignalKey[]
                    ).map((k) => (
                      <td key={k} className="px-3 py-1 text-right">
                        {fmtNum(s[k], SIGNALS[k].digits)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="flex justify-between gap-2 border-t border-border pt-4">
        {prev ? (
          <Link
            to="/events/$eventId"
            params={{ eventId: prev.id }}
            className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> {prev.ruleId} ·{" "}
            {fmtTime(prev.onsetS)}
          </Link>
        ) : (
          <span />
        )}
        {next && (
          <Link
            to="/events/$eventId"
            params={{ eventId: next.id }}
            className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground hover:text-foreground"
          >
            {next.ruleId} · {fmtTime(next.onsetS)}{" "}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>
    </div>
  );
}
