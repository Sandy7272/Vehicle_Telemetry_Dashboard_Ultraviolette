import { useRef, useState, type DragEvent } from "react";
import { FileWarning, FileUp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CSV_HEADER, generateRides, rowsToCsv } from "@/data/generator";
import { ingestCsv, type IngestResult } from "@/lib/ingest";
import { cn } from "@/lib/utils";
import { useTelemetry } from "@/store/telemetry";
import { QualitySummary } from "@/components/shell/data-quality";

const MAX_BYTES = 25 * 1024 * 1024;

function download(name: string, text: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Header plus a few real rows from the generator, so the template is valid as-is. */
function templateCsv(): string {
  const rows = generateRides()[0]!.rows.slice(0, 5);
  return rowsToCsv(rows);
}

export function UploadDialog() {
  const open = useTelemetry((s) => s.uploadOpen);
  const setOpen = useTelemetry((s) => s.setUploadOpen);
  const applyIngest = useTelemetry((s) => s.applyIngest);
  const [result, setResult] = useState<IngestResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const reset = () => {
    setResult(null);
    setBusy(false);
    setDrag(false);
  };
  const close = () => {
    setOpen(false);
    reset();
  };

  const parse = async (name: string, text: string) => {
    setBusy(true);
    // Let the spinner paint before a large file blocks the main thread.
    await new Promise((r) => setTimeout(r, 30));
    setResult(ingestCsv(text, name));
    setBusy(false);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      toast.error(`${file.name} is larger than 25 MB.`);
      return;
    }
    await parse(file.name, await file.text());
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    void onFile(e.dataTransfer.files[0]);
  };

  const loadSample = async () => {
    setBusy(true);
    try {
      const res = await fetch("/bad_rides.csv");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await parse("bad_rides.csv", await res.text());
    } catch {
      setBusy(false);
      toast.error("bad_rides.csv could not be fetched.");
    }
  };

  const report = result?.report;
  const issues = report
    ? report.rejectedRows.length + report.gaps.length + report.sortedRides.length
    : 0;
  const canLoad = !!result && !report?.fatalError && result.rides.length > 0;

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-[15px] font-semibold">Upload CSV</DialogTitle>
          <DialogDescription>
            Rows are validated before anything replaces the loaded data. Required columns:{" "}
            <span className="num text-[11px] text-muted-foreground">
              {CSV_HEADER.filter((c) => c !== "event_label" && c !== "gps_valid").join(", ")}
            </span>
            . Optional:{" "}
            <span className="num text-[11px] text-muted-foreground">event_label, gps_valid</span>.
          </DialogDescription>
        </DialogHeader>

        {!result && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={onDrop}
            className={cn(
              "flex flex-col items-center justify-center gap-3 rounded-md border border-dashed px-6 py-10 text-center transition-colors",
              drag
                ? "border-muted-foreground bg-surface-2"
                : "border-border-strong bg-background/40",
            )}
          >
            {busy ? (
              <Loader2 className="h-5 w-5 animate-spin text-dim" aria-hidden="true" />
            ) : (
              <FileUp className="h-5 w-5 text-dim" aria-hidden="true" />
            )}
            <div className="text-[13px] text-foreground">
              {busy ? "Validating…" : "Drop a .csv file here"}
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => inputRef.current?.click()}
                disabled={busy}
              >
                Choose file
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => download("motorlab_template.csv", templateCsv())}
              >
                Download template
              </Button>
              <Button variant="ghost" size="sm" onClick={loadSample} disabled={busy}>
                <FileWarning /> Try bad_rides.csv
              </Button>
            </div>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              aria-label="CSV file"
              onChange={(e) => {
                void onFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
        )}

        {report && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="num text-[12px] text-foreground">{report.sourceName}</span>
              <span
                className={cn(
                  "inline-flex h-5 items-center gap-1.5 rounded px-1.5 text-[11px] font-medium",
                  report.fatalError
                    ? "bg-danger/10 text-danger"
                    : issues > 0
                      ? "bg-warn/10 text-warn"
                      : "bg-ok/10 text-ok",
                )}
              >
                {report.fatalError
                  ? "Cannot be loaded"
                  : issues > 0
                    ? "Loadable, with issues"
                    : "Valid"}
              </span>
            </div>
            <QualitySummary report={report} compact />
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={result ? reset : close}>
            {result ? "Choose another file" : "Cancel"}
          </Button>
          {result && (
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
          )}
          {result && (
            <Button
              variant="secondary"
              disabled={!canLoad}
              onClick={() => {
                applyIngest(result);
                toast.success(
                  `Loaded ${result.report.acceptedRows.toLocaleString("en-US")} rows from ${result.report.sourceName}.`,
                );
                close();
              }}
            >
              {issues > 0 ? "Load anyway" : "Load"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
