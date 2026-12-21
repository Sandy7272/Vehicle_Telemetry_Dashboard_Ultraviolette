import { useRef, useState, type DragEvent } from "react";
import { Download, FileSpreadsheet, FileUp, FileWarning, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/common/ui-kit";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { ingestCsv, OPTIONAL_COLUMNS, REQUIRED_COLUMNS, type IngestResult } from "@/lib/ingest";
import { cn } from "@/lib/utils";
import { useTelemetry } from "@/store/telemetry";
import { QualitySummary, downloadText, templateCsv } from "@/components/shell/data-quality";

const MAX_BYTES = 25 * 1024 * 1024;

type Phase =
  | { kind: "idle" }
  | { kind: "reading"; pct: number; name: string }
  | { kind: "validating"; name: string };

/** Read a file as text, reporting real progress from the FileReader. */
function readWithProgress(file: File, onProgress: (pct: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Read failed"));
    reader.readAsText(file);
  });
}

export function UploadDialog() {
  const open = useTelemetry((s) => s.uploadOpen);
  const setOpen = useTelemetry((s) => s.setUploadOpen);
  const applyIngest = useTelemetry((s) => s.applyIngest);
  const [result, setResult] = useState<IngestResult | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const busy = phase.kind !== "idle";

  const reset = () => {
    setResult(null);
    setPhase({ kind: "idle" });
    setDrag(false);
  };
  const close = () => {
    setOpen(false);
    reset();
  };

  const parse = async (name: string, text: string) => {
    setPhase({ kind: "validating", name });
    // Let the progress state paint before a large file blocks the main thread.
    await new Promise((r) => setTimeout(r, 30));
    setResult(ingestCsv(text, name));
    setPhase({ kind: "idle" });
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.csv$/i.test(file.name) && file.type !== "text/csv") {
      toast.error(`${file.name} is not a .csv file.`);
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error(`${file.name} is larger than 25 MB.`);
      return;
    }
    setPhase({ kind: "reading", pct: 0, name: file.name });
    try {
      const text = await readWithProgress(file, (pct) =>
        setPhase({ kind: "reading", pct, name: file.name }),
      );
      await parse(file.name, text);
    } catch {
      setPhase({ kind: "idle" });
      toast.error(`${file.name} could not be read.`);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    void onFile(e.dataTransfer.files[0]);
  };

  const loadSample = async () => {
    setPhase({ kind: "validating", name: "bad_rides.csv" });
    try {
      const res = await fetch("/bad_rides.csv");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await parse("bad_rides.csv", await res.text());
    } catch {
      setPhase({ kind: "idle" });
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
          <DialogTitle className="text-[18px] font-semibold">Upload telemetry CSV</DialogTitle>
          <DialogDescription className="text-[13px]">
            The file is validated before anything replaces the loaded data. Nothing is dropped
            silently: rejected rows are listed with a reason.
          </DialogDescription>
        </DialogHeader>

        {!result && (
          <>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={onDrop}
              className={cn(
                "flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors duration-150",
                drag ? "border-primary bg-primary/[0.06]" : "border-border-strong bg-background/40",
              )}
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface-2 text-muted-foreground">
                {busy ? (
                  <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
                ) : (
                  <FileUp className="h-5 w-5" aria-hidden="true" />
                )}
              </span>
              {phase.kind === "idle" ? (
                <>
                  <div>
                    <div className="text-[15px] font-medium text-foreground">
                      Drag and drop a .csv file
                    </div>
                    <div className="text-[13px] text-muted-foreground">
                      or browse your computer · up to 25 MB
                    </div>
                  </div>
                  <Button onClick={() => inputRef.current?.click()}>Browse files</Button>
                </>
              ) : (
                <div className="w-full max-w-sm space-y-2" role="status" aria-live="polite">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="num truncate text-foreground">{phase.name}</span>
                    <span className="text-muted-foreground">
                      {phase.kind === "reading" ? `Reading ${phase.pct}%` : "Validating rows…"}
                    </span>
                  </div>
                  <Progress
                    value={phase.kind === "reading" ? phase.pct : 100}
                    className={cn("h-1.5", phase.kind === "validating" && "animate-pulse")}
                    aria-label="Upload progress"
                  />
                </div>
              )}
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
            <div className="rounded-lg border border-border bg-background/40 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13px] font-medium text-foreground">
                  <FileSpreadsheet className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  Supported format
                </div>
                <div className="flex flex-wrap gap-1">
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => downloadText("motorlab_template.csv", templateCsv())}
                  >
                    <Download /> Sample CSV
                  </Button>
                  <Button variant="ghost" size="xs" onClick={loadSample} disabled={busy}>
                    <FileWarning /> Try a file with errors
                  </Button>
                </div>
              </div>
              <p className="mt-2 text-[12px] leading-5 text-muted-foreground">
                Required: <span className="num text-foreground">{REQUIRED_COLUMNS.join(", ")}</span>
                . Optional:{" "}
                <span className="num text-foreground">{OPTIONAL_COLUMNS.join(", ")}</span>. Current
                is signed: positive = discharge, negative = regeneration.
              </p>
            </div>
          </>
        )}

        {report && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background/40 px-3 py-2.5">
              <span className="flex min-w-0 items-center gap-2">
                <FileSpreadsheet
                  className="h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="num truncate text-[13px] text-foreground">
                  {report.sourceName}
                </span>
              </span>
              <StatusBadge
                tone={report.fatalError ? "critical" : issues > 0 ? "warning" : "success"}
              >
                {report.fatalError
                  ? "Cannot be loaded"
                  : issues > 0
                    ? "Loadable, with issues"
                    : "Valid"}
              </StatusBadge>
            </div>
            <QualitySummary report={report} compact />
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={result ? reset : close}>
            {result ? "Choose another file" : "Cancel"}
          </Button>
          {result && (
            <Button variant="outline" onClick={close}>
              Cancel
            </Button>
          )}
          {result && (
            <Button
              disabled={!canLoad}
              onClick={() => {
                applyIngest(result);
                toast.success(
                  `Loaded ${result.report.acceptedRows.toLocaleString("en-US")} rows from ${result.report.sourceName}.`,
                );
                close();
              }}
            >
              {issues > 0 ? "Load anyway" : "Load data"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
