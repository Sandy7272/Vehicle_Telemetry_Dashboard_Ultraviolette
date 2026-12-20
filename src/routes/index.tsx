import { createFileRoute } from "@tanstack/react-router";
import { DataGate, EmptyState, PageHeader } from "@/components/common/ui-kit";
import { EventSummary } from "@/components/overview/event-summary";
import { KpiRow } from "@/components/overview/kpi-row";
import { LiveControls, SavedViewsMenu } from "@/components/overview/live-and-views";
import { Timeline } from "@/components/overview/timeline";
import { useRideMetrics, useSelection } from "@/hooks/use-selection";
import { fmtNum } from "@/lib/format";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [{ title: "Ride overview · Motor Lab · Telemetry Explorer" }],
  }),
  component: OverviewPage,
});

function OverviewPage() {
  return (
    <DataGate>
      <Overview />
    </DataGate>
  );
}

function Overview() {
  const { ride, full, window, isZoomed, events, isLive } = useSelection();
  const metrics = useRideMetrics(ride, window);
  if (!ride || !metrics) {
    return <EmptyState title="No ride selected" message="Pick a ride in the top bar." />;
  }
  return (
    <div className="space-y-6">
      <PageHeader
        white="Ride"
        red="Overview"
        sub={
          <span className="num">
            {ride.label}
            {ride.scenario ? ` · ${ride.scenario}` : ""} ·{" "}
            {ride.samples.length.toLocaleString("en-US")} samples · median step{" "}
            {fmtNum(ride.medianDtS, 1)} s{isZoomed ? " · zoomed" : ""}
          </span>
        }
        actions={
          <>
            <LiveControls />
            <SavedViewsMenu />
          </>
        }
      />
      <KpiRow metrics={metrics} events={events} window={window} />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <Timeline ride={ride} full={full} window={window} isZoomed={isZoomed} events={events} />
        <div className={isLive ? "" : "xl:sticky xl:top-[92px]"}>
          <EventSummary events={events} full={full} />
        </div>
      </div>
    </div>
  );
}
