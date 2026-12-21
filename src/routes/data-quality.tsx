import { createFileRoute } from "@tanstack/react-router";
import { Database, Download, FileSpreadsheet, ListChecks, ShieldCheck, Upload } from "lucide-react";
import { MetaChip, PageHeader, PageSkeleton, Panel, StatusBadge } from "@/components/common/ui-kit";
import {
  DataContract,
  QualitySummary,
  downloadText,
  templateCsv,
} from "@/components/shell/data-quality";
import { Button } from "@/components/ui/button";
import { THRESHOLDS } from "@/config/thresholds";
import { useTelemetry } from "@/store/telemetry";

export const Route = createFileRoute("/data-quality")({
  head: () => ({ meta: [{ title: "Data Quality · Motor Lab · Vehicle Telemetry" }] }),
  component: DataQualityPage,
});

function DataQualityPage() {
  const status = useTelemetry((s) => s.status);
  const report = useTelemetry((s) => s.report);
  const sourceName = useTelemetry((s) => s.sourceName);
  const regenerate = useTelemetry((s) => s.regenerateDemo);
  const setUploadOpen = useTelemetry((s) => s.setUploadOpen);
  if (status === "loading") return <PageSkeleton />;
  const warnings = report?.warnings.length ?? 0;
  const verdict =
    status === "error" || report?.fatalError
      ? ({ tone: "critical", label: "Cannot be loaded" } as const)
      : warnings > 0
        ? ({
            tone: "warning",
            label: `Loaded with ${warnings} warning${warnings === 1 ? "" : "s"}`,
          } as const)
        : ({ tone: "success", label: "Valid" } as const);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Data Quality"
        description="How the loaded file was validated: what was accepted, rejected, repaired or skipped."
        meta={
          <>
            <MetaChip icon={FileSpreadsheet}>
              <span className="num">{sourceName}</span>
            </MetaChip>
            <StatusBadge tone={verdict.tone}>{verdict.label}</StatusBadge>
          </>
        }
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => downloadText("motorlab_template.csv", templateCsv())}
            >
              <Download /> Sample CSV
            </Button>
            <Button variant="outline" onClick={regenerate}>
              <Database /> Load demo data
            </Button>
            <Button onClick={() => setUploadOpen(true)}>
              <Upload /> Upload CSV
            </Button>
          </>
        }
      />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel
          icon={ShieldCheck}
          title="Validation summary"
          description="Nothing is dropped silently: every rejected row is listed with its reason"
        >
          {report ? (
            <QualitySummary report={report} />
          ) : (
            <p className="text-[13px] text-muted-foreground">No file has been loaded yet.</p>
          )}
        </Panel>
        <Panel
          icon={ListChecks}
          title="Data contract"
          description="One row per sample; rides may have uneven time steps"
          bodyClassName="p-4"
        >
          <DataContract />
          <ul className="mt-4 space-y-1.5 text-[13px] text-muted-foreground">
            <li>Rows that fail validation are rejected and listed, never silently discarded.</li>
            <li>
              Rows out of time order are re-sorted; a repeated timestamp is rejected as a duplicate.
            </li>
            <li>
              Steps longer than {THRESHOLDS.gapFactor} × the median step are gaps and are not
              integrated.
            </li>
            <li>Rows without a GPS fix keep their telemetry but are not drawn on the map.</li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}
