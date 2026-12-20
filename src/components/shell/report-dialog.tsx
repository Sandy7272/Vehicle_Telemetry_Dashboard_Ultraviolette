import { useMemo } from "react";
import { Copy, FileDown, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSelection } from "@/hooks/use-selection";
import { buildReport, reportToMarkdown } from "@/lib/report";
import { useReviews } from "@/store/reviews";
import { useTelemetry } from "@/store/telemetry";

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[140px_1fr] gap-3 py-1 text-[13px]">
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
      <DialogContent className="report-dialog max-h-[92vh] max-w-3xl overflow-y-auto rounded-sm border-border bg-background">
        <DialogHeader className="print:hidden">
          <DialogTitle className="font-display-caps text-[16px] font-normal">
            Export <span className="text-primary">report</span>
          </DialogTitle>
          <DialogDescription>
            A summary of the selected ride and time window. "Download PDF" opens the print dialog
            with a white, print-styled version; choose "Save as PDF".
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2 print:hidden">
          <Button variant="outline" onClick={copy} disabled={!data}>
            <Copy /> Copy as Markdown
          </Button>
          <Button variant="outline" onClick={downloadMd} disabled={!data}>
            <FileDown /> Download .md
          </Button>
          <Button onClick={print} disabled={!data}>
            <Printer /> Download PDF
          </Button>
        </div>

        {data && (
          <article className="report-print border border-border bg-surface p-6">
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div>
                <div className="font-display-caps text-[9px] text-muted-foreground">
                  Motor Lab · Telemetry explorer
                </div>
                <h2 className="mt-2 font-display-caps text-[18px] text-foreground">{data.title}</h2>
              </div>
              <div className="border border-primary px-2 py-1 font-display-caps text-[8px] text-primary">
                Synthetic data demo
              </div>
            </div>
            <div className="mt-4">
              <Row label="Ride" value={data.ride} />
              <Row label="Time window" value={data.windowText} />
              <Row label="Data source" value={data.source} />
              <Row label="Rows" value={data.rowsText} />
              <Row label="Generated" value={data.generatedAt} />
            </div>

            <h3 className="mt-6 font-display-caps text-[11px] text-foreground">Data quality</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-muted-foreground">
              {data.qualityNotes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>

            <h3 className="mt-6 font-display-caps text-[11px] text-foreground">Key metrics</h3>
            <table className="mt-2 w-full text-[13px]">
              <tbody>
                {data.metrics.map((m) => (
                  <tr key={m.label} className="border-b border-border/70">
                    <td className="py-1.5 text-muted-foreground">{m.label}</td>
                    <td className="num py-1.5 text-right text-foreground">{m.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <h3 className="mt-6 font-display-caps text-[11px] text-foreground">Detected events</h3>
            {data.events.length === 0 ? (
              <p className="mt-2 text-[13px] text-muted-foreground">
                No events detected in this window.
              </p>
            ) : (
              <table className="mt-2 w-full text-[12px]">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="py-1.5 font-normal">Event</th>
                    <th className="py-1.5 font-normal">Onset</th>
                    <th className="py-1.5 font-normal">Duration</th>
                    <th className="py-1.5 font-normal">Peak</th>
                    <th className="py-1.5 font-normal">Review</th>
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
                        <div className="num text-[10px] text-muted-foreground">{e.rule}</div>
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

            <h3 className="mt-6 font-display-caps text-[11px] text-foreground">Methodology</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[12px] text-muted-foreground">
              {data.methodology.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
            <p className="mt-6 border-t border-border pt-3 text-[11px] text-muted-foreground">
              {data.disclaimer}
            </p>
          </article>
        )}
      </DialogContent>
    </Dialog>
  );
}
