import { useMemo } from "react";
import { Copy, FileDown, Printer } from "lucide-react";
import { toast } from "sonner";
import { LogoMark, StatusBadge } from "@/components/common/ui-kit";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DEMO_FILE_NAME } from "@/data/generator";
import { useSelection } from "@/hooks/use-selection";
import { buildReport, reportToMarkdown } from "@/lib/report";
import { useReviews } from "@/store/reviews";
import { useTelemetry } from "@/store/telemetry";

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[130px_1fr] gap-3 py-1.5 text-[13.5px]">
      <div className="text-muted-foreground">{label}</div>
      <div className="text-foreground">{value}</div>
    </div>
  );
}

export function ReportDialog() {
  const open = useTelemetry((s) => s.reportOpen);
  const setOpen = useTelemetry((s) => s.setReportOpen);
  const quality = useTelemetry((s) => s.report);
  const sourceName = useTelemetry((s) => s.sourceName);
  const reviews = useReviews((s) => s.reviews);
  const { ride, window: span, isZoomed, events } = useSelection();

  const data = useMemo(
    () =>
      open && ride
        ? buildReport({
            ride,
            window: span,
            isZoomed,
            events,
            reviews,
            quality,
            sourceName,
            generatedAt: new Date(),
          })
        : null,
    [open, ride, span, isZoomed, events, reviews, quality, sourceName],
  );
  const markdown = useMemo(() => (data ? reportToMarkdown(data) : ""), [data]);
  const fileBase = ride
    ? `motorlab_${ride.id}_${Math.round(span.startS)}-${Math.round(span.endS)}`
    : "motorlab";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      toast.success("Report copied as Markdown.");
    } catch {
      toast.error("The clipboard is not available in this browser.");
    }
  };
  const downloadMd = () => {
    const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileBase}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const print = () => {
    const prev = document.title;
    document.title = fileBase;
    window.print();
    document.title = prev;
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="report-dialog max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader className="print:hidden">
          <DialogTitle className="text-[18px] font-semibold">Export report</DialogTitle>
          <DialogDescription>
            A summary of the selected ride and time window. Download PDF opens the print dialog with
            a print-styled version; choose “Save as PDF”.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2 print:hidden">
          <Button onClick={print} disabled={!data}>
            <Printer /> Download PDF
          </Button>
          <Button variant="outline" onClick={downloadMd} disabled={!data}>
            <FileDown /> Download .md
          </Button>
          <Button variant="ghost" onClick={copy} disabled={!data}>
            <Copy /> Copy as Markdown
          </Button>
        </div>

        {data && (
          <article className="report-print rounded-xl border border-border bg-background/60 p-6">
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div className="flex items-start gap-3">
                <LogoMark className="mt-0.5 print:hidden" />
                <div>
                  <div className="font-wordmark text-[11px] text-dim">
                    Motor Lab · Vehicle Telemetry
                  </div>
                  <h2 className="mt-1 text-[20px] font-semibold tracking-[-0.01em] text-foreground">
                    {data.title}
                  </h2>
                </div>
              </div>
              <StatusBadge tone="neutral" className="shrink-0">
                {sourceName === DEMO_FILE_NAME ? "Synthetic demo data" : "Uploaded file"}
              </StatusBadge>
            </div>
            <div className="mt-4">
              <Row label="Ride" value={data.ride} />
              <Row label="Time window" value={data.windowText} />
              <Row label="Data source" value={data.source} />
              <Row label="Rows" value={data.rowsText} />
              <Row label="Generated" value={data.generatedAt} />
            </div>

            <h3 className="mt-6 text-[14px] font-semibold text-foreground">Data quality</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[13.5px] text-muted-foreground">
              {data.qualityNotes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>

            <h3 className="mt-6 text-[14px] font-semibold text-foreground">Key metrics</h3>
            <table className="mt-2 w-full text-[13.5px]">
              <tbody>
                {data.metrics.map((m) => (
                  <tr key={m.label} className="border-b border-border/70">
                    <td className="py-2 text-muted-foreground">{m.label}</td>
                    <td className="py-2 text-right tabular-nums text-foreground">{m.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <h3 className="mt-6 text-[14px] font-semibold text-foreground">Detected events</h3>
            {data.events.length === 0 ? (
              <p className="mt-2 text-[13px] text-muted-foreground">
                No events detected in this window.
              </p>
            ) : (
              <table className="mt-2 w-full text-[13px]">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th scope="col" className="py-2 font-medium">
                      Event
                    </th>
                    <th scope="col" className="py-2 font-medium">
                      Onset
                    </th>
                    <th scope="col" className="py-2 font-medium">
                      Duration
                    </th>
                    <th scope="col" className="py-2 font-medium">
                      Peak
                    </th>
                    <th scope="col" className="py-2 font-medium">
                      Review
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.events.map((e) => (
                    <tr
                      key={`${e.rule}-${e.onset}`}
                      className="border-b border-border/70 align-top"
                    >
                      <td className="py-1.5">
                        <div className="text-foreground">{e.type}</div>
                        <div className="num text-[11px] text-dim">{e.rule}</div>
                        {e.note && (
                          <div className="mt-1 text-[11px] text-muted-foreground">
                            Note: {e.note}
                          </div>
                        )}
                      </td>
                      <td className="num py-1.5">{e.onset}</td>
                      <td className="num py-1.5">{e.duration}</td>
                      <td className="num py-1.5">{e.peak}</td>
                      <td className="py-1.5">{e.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <h3 className="mt-6 text-[14px] font-semibold text-foreground">Methodology</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[12px] text-muted-foreground">
              {data.methodology.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
            <p className="mt-6 border-t border-border pt-3 text-[12px] text-dim">
              {data.disclaimer}
            </p>
          </article>
        )}
      </DialogContent>
    </Dialog>
  );
}
