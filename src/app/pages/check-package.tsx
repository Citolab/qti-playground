import { useCallback, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Download,
  EyeOff,
  FileText,
  Info,
  Layers,
  Loader2,
  MinusCircle,
  MousePointerClick,
  Package,
  RotateCcw,
  ShieldCheck,
  Upload,
  Workflow,
  X,
} from "lucide-react";
import {
  checkQtiPackage,
  checkQtiXml,
  checkResults,
  filterReport,
  QTI_CHECKS,
  summarizeChecks,
  type QtiCheckIssue,
  type QtiCheckReport,
  type QtiCheckResult,
  type QtiCheckSeverity,
  type QtiCheckSnippet,
  type QtiCheckSummary,
  type QtiCheckTarget,
  type QtiCheckTargetKind,
} from "@citolab/qti-convert/qti-checker";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { PageShell } from "../components/page-shell";

// Runs the @citolab/qti-convert package checker on a zip or a single XML file, in the browser, and shows per
// document, interaction, processing block and test part which checks ran and whether they passed. The XSD is
// downloaded from purl.imsglobal.org (to the browser); the package itself never leaves the machine.

const LEVELS: { value: QtiCheckSeverity; label: string }[] = [
  { value: "error", label: "Errors" },
  { value: "warning", label: "Warnings" },
  { value: "info", label: "Everything" },
];

const SEVERITY_STYLE: Record<
  QtiCheckSeverity,
  { icon: typeof AlertCircle; badge: string; text: string; border: string }
> = {
  error: {
    icon: AlertCircle,
    badge: "bg-red-50 text-red-700 ring-red-200",
    text: "text-red-600",
    border: "border-red-200",
  },
  warning: {
    icon: AlertTriangle,
    badge: "bg-amber-50 text-amber-800 ring-amber-200",
    text: "text-amber-600",
    border: "border-amber-200",
  },
  info: { icon: Info, badge: "bg-sky-50 text-sky-700 ring-sky-200", text: "text-sky-600", border: "border-sky-200" },
};

const KIND_ICON: Record<QtiCheckTargetKind, typeof FileText> = {
  package: Package,
  item: FileText,
  test: FileText,
  stimulus: FileText,
  manifest: FileText,
  file: FileText,
  interaction: MousePointerClick,
  "response-processing": Workflow,
  "outcome-processing": Workflow,
  "test-part": Layers,
};

const KIND_LABEL: Partial<Record<QtiCheckTargetKind, string>> = {
  item: "Item",
  test: "Test",
  stimulus: "Stimulus",
  manifest: "Manifest",
  file: "File",
};

function SeverityBadge({ severity, count }: { severity: QtiCheckSeverity; count?: number }) {
  const style = SEVERITY_STYLE[severity];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
        style.badge,
      )}
    >
      <style.icon className="h-3.5 w-3.5" aria-hidden="true" />
      {count != null ? `${count} ${severity === "info" ? "info" : `${severity}${count === 1 ? "" : "s"}`}` : severity}
    </span>
  );
}

function Tally({ results }: { results: QtiCheckResult[] }) {
  const passed = results.filter((r) => r.status === "pass").length;
  const failed = results.filter((r) => r.status === "fail").length;
  return (
    <span className="flex shrink-0 items-center gap-2 text-xs">
      <span className="inline-flex items-center gap-1 text-green-700">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> {passed}
      </span>
      {failed ? (
        <span className="inline-flex items-center gap-1 text-red-700">
          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" /> {failed}
        </span>
      ) : null}
    </span>
  );
}

/** Source lines with line numbers, the issue's line highlighted. */
function Code({ snippet, tone }: { snippet: QtiCheckSnippet | { code: string }; tone?: "fail" | "pass" }) {
  const first = "line" in snippet && snippet.line ? snippet.line : undefined;
  const highlight = "highlight" in snippet ? snippet.highlight : undefined;
  return (
    <pre
      className={cn(
        "rounded-lg border bg-gray-50 py-2 font-mono text-xs leading-5 text-gray-800",
        tone === "fail" ? "border-red-200" : tone === "pass" ? "border-green-200" : "border-gray-200",
      )}
    >
      {snippet.code.split("\n").map((text, i) => {
        const line = first ? first + i : undefined;
        return (
          <div key={i} className={cn("flex px-3", line != null && line === highlight && "bg-amber-100/70")}>
            {first ? (
              <span className="mr-3 w-8 shrink-0 select-none text-right text-gray-400">{line}</span>
            ) : null}
            <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{text || " "}</span>
          </div>
        );
      })}
    </pre>
  );
}

function IssueBlock({ issue, showSeverity }: { issue: QtiCheckIssue; showSeverity?: boolean }) {
  return (
    <div className="space-y-1.5">
      <p className="break-words text-gray-800">{issue.message}</p>
      <p className="text-xs text-gray-500">
        {issue.file}
        {issue.line ? `:${issue.line}` : ""}
        {showSeverity ? ` · ${issue.severity}` : ""}
      </p>
      {issue.snippet ? <Code snippet={issue.snippet} /> : null}
    </div>
  );
}

/** What a check verifies, where the rule comes from, and a QTI example of the problem and the fix. */
function CheckInfo({ code }: { code: string }) {
  const check = QTI_CHECKS[code];
  if (!check) return null;
  return (
    <div className="space-y-2 rounded-lg bg-gray-50/70 p-3">
      <p className="flex items-start gap-2 text-gray-700">
        <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
        <span>
          {check.description}
          {check.spec ? <span className="block text-xs text-gray-500">{check.spec}</span> : null}
        </span>
      </p>
      {check.example ? (
        <div className={cn("grid gap-2", check.example.invalid && "xl:grid-cols-2")}>
          {check.example.invalid ? (
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-medium text-red-700">Fails this check</p>
              <Code snippet={{ code: check.example.invalid }} tone="fail" />
            </div>
          ) : null}
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium text-green-700">{check.example.invalid ? "Passes" : "Example"}</p>
            <Code snippet={{ code: check.example.valid }} tone="pass" />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function HideButton({ onHide }: { onHide: () => void }) {
  return (
    <Button variant="ghost" size="sm" onClick={onHide} className="-ml-2 text-gray-500">
      <EyeOff className="mr-1 h-3.5 w-3.5" /> Hide this check everywhere
    </Button>
  );
}

function CheckDetails({ result, onHide }: { result: QtiCheckResult; onHide: () => void }) {
  return (
    <div className="space-y-3 px-4 pb-4 pl-11 text-sm">
      {result.issues.map((issue, i) => (
        <IssueBlock key={i} issue={issue} showSeverity={issue.severity !== result.severity} />
      ))}
      <CheckInfo code={result.check} />
      <HideButton onHide={onHide} />
    </div>
  );
}

// by check ---------------------------------------------------------------------------------------------------------

function CheckSummaryRow({
  summary,
  where,
  showPassed,
  onHide,
}: {
  summary: QtiCheckSummary;
  where: (id: string) => { label: string; file?: string; line?: number };
  showPassed: boolean;
  onHide: () => void;
}) {
  const [open, setOpen] = useState(false);
  const check = QTI_CHECKS[summary.check];
  const style = summary.severity ? SEVERITY_STYLE[summary.severity] : undefined;
  const Icon =
    summary.status === "fail" && style ? style.icon : summary.status === "skipped" ? MinusCircle : CheckCircle2;
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-start gap-3 px-4 py-2.5 text-left text-sm hover:bg-gray-50"
      >
        <Icon
          className={cn(
            "mt-0.5 h-4 w-4 shrink-0",
            summary.status === "fail" ? style?.text : summary.status === "skipped" ? "text-gray-400" : "text-green-600",
          )}
          aria-label={summary.status === "fail" ? summary.severity : summary.status}
        />
        <span className="min-w-0 flex-1">
          <span className={summary.status === "pass" ? "text-gray-700" : "font-medium text-gray-900"}>
            {check?.title ?? summary.check}
          </span>
          <code className="ml-2 font-mono text-xs text-gray-400">{summary.check}</code>
        </span>
        <span className="flex shrink-0 items-center gap-2 text-xs">
          {summary.failed.length ? (
            <span className="text-red-700">fails {summary.failed.length}×</span>
          ) : null}
          {summary.status === "skipped" ? <span className="text-gray-500">not run</span> : null}
          {summary.passed.length ? <span className="text-green-700">passes {summary.passed.length}×</span> : null}
        </span>
        <ChevronDown
          className={cn("mt-0.5 h-4 w-4 shrink-0 text-gray-400 transition-transform", !open && "-rotate-90")}
          aria-hidden="true"
        />
      </button>
      {open ? (
        <div className="space-y-4 px-4 pb-4 pl-11 text-sm">
          {summary.failed.length ? (
            <div className="space-y-3">
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Fails on</p>
              {summary.failed.map((result) => {
                const place = where(result.target);
                return (
                  <div key={result.target} className="space-y-2 border-l-2 border-red-200 pl-3">
                    <p className="font-medium text-gray-900">
                      {place.label}
                      {place.file ? (
                        <span className="ml-2 font-mono text-xs font-normal text-gray-500">{place.file}</span>
                      ) : null}
                    </p>
                    {result.issues.map((issue, i) => (
                      <IssueBlock key={i} issue={issue} showSeverity={issue.severity !== summary.severity} />
                    ))}
                  </div>
                );
              })}
            </div>
          ) : null}
          {showPassed && summary.passed.length ? (
            <div className="space-y-1.5">
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Passes on</p>
              <ul className="flex flex-wrap gap-1.5">
                {summary.passed.map((id) => {
                  const place = where(id);
                  return (
                    <li
                      key={id}
                      title={place.file}
                      className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 text-xs text-green-800 ring-1 ring-inset ring-green-200"
                    >
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      {place.label}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          <CheckInfo code={summary.check} />
          <HideButton onHide={onHide} />
        </div>
      ) : null}
    </li>
  );
}

const SECTIONS: { title: string; matches: (s: QtiCheckSummary) => boolean }[] = [
  { title: "Failed", matches: (s) => s.status === "fail" },
  { title: "Not run", matches: (s) => s.status === "skipped" },
  { title: "Passed", matches: (s) => s.status === "pass" },
];

function ByCheck({
  summaries,
  where,
  showPassed,
  onHide,
}: {
  summaries: QtiCheckSummary[];
  where: (id: string) => { label: string; file?: string; line?: number };
  showPassed: boolean;
  onHide: (code: string) => void;
}) {
  return (
    <>
      {SECTIONS.map(({ title, matches }) => {
        const group = summaries.filter(matches);
        if (!group.length || (!showPassed && title === "Passed")) return null;
        return (
          <section key={title} className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
            <h2 className="border-b border-gray-100 bg-gray-50/60 px-4 py-2 text-sm font-medium text-gray-900">
              {title} <span className="font-normal text-gray-500">({group.length})</span>
            </h2>
            <ul className="divide-y divide-gray-100">
              {group.map((summary) => (
                <CheckSummaryRow
                  key={summary.check}
                  summary={summary}
                  where={where}
                  showPassed={showPassed}
                  onHide={() => onHide(summary.check)}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

function CheckRow({ result, onHide }: { result: QtiCheckResult; onHide: () => void }) {
  const [open, setOpen] = useState(false);
  const check = QTI_CHECKS[result.check];
  const style = result.severity ? SEVERITY_STYLE[result.severity] : undefined;
  const Icon =
    result.status === "fail" && style ? style.icon : result.status === "skipped" ? MinusCircle : CheckCircle2;
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-start gap-3 px-4 py-2 text-left text-sm hover:bg-gray-50"
      >
        <Icon
          className={cn(
            "mt-0.5 h-4 w-4 shrink-0",
            result.status === "fail" ? style?.text : result.status === "skipped" ? "text-gray-400" : "text-green-600",
          )}
          aria-label={result.status === "fail" ? result.severity : result.status}
        />
        <span className="min-w-0 flex-1">
          <span className={cn(result.status === "pass" ? "text-gray-700" : "text-gray-900")}>
            {check?.title ?? result.check}
          </span>
          <code className="ml-2 font-mono text-xs text-gray-400">{result.check}</code>
          {result.status === "skipped" ? <span className="ml-2 text-xs text-gray-500">not run</span> : null}
          {result.issues.length > 1 ? (
            <span className="ml-2 text-xs text-gray-500">{result.issues.length}×</span>
          ) : null}
        </span>
        <ChevronDown
          className={cn("mt-0.5 h-4 w-4 shrink-0 text-gray-400 transition-transform", !open && "-rotate-90")}
          aria-hidden="true"
        />
      </button>
      {open ? <CheckDetails result={result} onHide={onHide} /> : null}
    </li>
  );
}

function CheckList({
  results,
  showPassed,
  onHide,
}: {
  results: QtiCheckResult[];
  showPassed: boolean;
  onHide: (code: string) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const rank = (r: QtiCheckResult) =>
    r.status === "skipped" ? 3 : r.severity === "error" ? 0 : r.severity === "warning" ? 1 : 2;
  const rows = results.filter((r) => r.status !== "pass").sort((a, b) => rank(a) - rank(b));
  const passed = showPassed ? results.filter((r) => r.status === "pass") : [];
  const selectedResult = passed.find((r) => r.check === selected);
  if (!rows.length && !passed.length) return null;
  return (
    <div>
      {rows.length ? (
        <ul className="divide-y divide-gray-100">
          {rows.map((result) => (
            <CheckRow key={result.check} result={result} onHide={() => onHide(result.check)} />
          ))}
        </ul>
      ) : null}
      {passed.length ? (
        <div className={cn("px-4 py-2.5", rows.length && "border-t border-gray-100")}>
          <ul className="flex flex-wrap gap-1.5" aria-label="Passed checks">
            {passed.map((result) => (
              <li key={result.check}>
                <button
                  type="button"
                  onClick={() => setSelected(selected === result.check ? null : result.check)}
                  aria-expanded={selected === result.check}
                  title={result.check}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ring-1 ring-inset transition",
                    selected === result.check
                      ? "bg-green-100 text-green-900 ring-green-300"
                      : "bg-green-50 text-green-800 ring-green-200 hover:bg-green-100",
                  )}
                >
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  {QTI_CHECKS[result.check]?.title ?? result.check}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {selectedResult ? (
        <div className="-mt-1">
          <p className="px-4 pb-2 pl-11 text-xs text-gray-500">
            <code className="font-mono">{selectedResult.check}</code> passed
          </p>
          <CheckDetails result={selectedResult} onHide={() => onHide(selectedResult.check)} />
        </div>
      ) : null}
    </div>
  );
}

function TargetSection({
  target,
  results,
  showPassed,
  onHide,
}: {
  target: QtiCheckTarget;
  results: QtiCheckResult[];
  showPassed: boolean;
  onHide: (code: string) => void;
}) {
  const Icon = KIND_ICON[target.kind];
  const failed = results.some((r) => r.status === "fail");
  if (!showPassed && !failed) return null;
  return (
    <section className="border-t border-gray-100">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-gray-50/60 px-4 py-2">
        <Icon className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-900">
          {target.label}
          {target.description ? (
            <span className="ml-2 text-xs font-normal text-gray-500">{target.description}</span>
          ) : null}
          {target.line ? (
            <span className="ml-2 text-xs font-normal text-gray-400">
              line {target.line}
              {target.endLine && target.endLine !== target.line ? `–${target.endLine}` : ""}
            </span>
          ) : null}
        </span>
        <Tally results={results} />
      </header>
      <CheckList results={results} showPassed={showPassed} onHide={onHide} />
    </section>
  );
}

function DocumentCard({
  target,
  parts,
  resultsOf,
  showPassed,
  onHide,
}: {
  target: QtiCheckTarget;
  parts: QtiCheckTarget[];
  resultsOf: (id: string) => QtiCheckResult[];
  showPassed: boolean;
  onHide: (code: string) => void;
}) {
  const own = resultsOf(target.id);
  const all = [own, ...parts.map((c) => resultsOf(c.id))].flat();
  const failed = all.some((r) => r.status === "fail");
  const [open, setOpen] = useState(failed);
  const Icon = KIND_ICON[target.kind];
  if (!showPassed && !failed) return null;
  return (
    <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-gray-50"
        aria-expanded={open}
      >
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 text-gray-400 transition-transform", !open && "-rotate-90")}
          aria-hidden="true"
        />
        <Icon className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-gray-900">
            {KIND_LABEL[target.kind] ? (
              <span className="mr-2 text-xs font-normal uppercase tracking-wide text-gray-500">
                {KIND_LABEL[target.kind]}
              </span>
            ) : null}
            {target.label}
          </span>
          {target.file && target.file !== target.label ? (
            <span className="block truncate font-mono text-xs text-gray-500">{target.file}</span>
          ) : null}
        </span>
        <Tally results={all} />
      </button>
      {open ? (
        <>
          {own.some((r) => showPassed || r.status === "fail") ? (
            <div className="border-t border-gray-100">
              <CheckList results={own} showPassed={showPassed} onHide={onHide} />
            </div>
          ) : null}
          {parts.map((child) => (
            <TargetSection
              key={child.id}
              target={child}
              results={resultsOf(child.id)}
              showPassed={showPassed}
              onHide={onHide}
            />
          ))}
        </>
      ) : null}
    </section>
  );
}

export function CheckPackagePage() {
  const [file, setFile] = useState<File | null>(null);
  const [fullReport, setFullReport] = useState<QtiCheckReport | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [level, setLevel] = useState<QtiCheckSeverity>("info");
  const [xsd, setXsd] = useState(true);
  const [showPassed, setShowPassed] = useState(true);
  const [view, setView] = useState<"check" | "file">("check");
  const [hidden, setHidden] = useState<string[]>([]);

  const run = useCallback(async (selected: File, withXsd: boolean) => {
    setRunning(true);
    setError("");
    try {
      // everything is collected once at level info; level and hidden checks filter it below without re-running
      const report = selected.name.toLowerCase().endsWith(".xml")
        ? await checkQtiXml(await selected.text(), { path: selected.name, xsd: withXsd })
        : await checkQtiPackage(selected, { xsd: withXsd });
      setFullReport(report);
    } catch (e) {
      setFullReport(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  }, []);

  const select = (selected: File | undefined) => {
    if (!selected) return;
    setFile(selected);
    void run(selected, xsd);
  };

  const report = useMemo(() => {
    if (!fullReport) return null;
    const severity = Object.fromEntries(hidden.map((code) => [code, "off" as const]));
    return filterReport(fullReport, { level, severity });
  }, [fullReport, level, hidden]);

  const results = useMemo(() => (report ? checkResults(report) : []), [report]);
  const resultsOf = useMemo(() => {
    const byTarget = new Map<string, QtiCheckResult[]>();
    for (const result of results) byTarget.set(result.target, [...(byTarget.get(result.target) ?? []), result]);
    return (id: string) => byTarget.get(id) ?? [];
  }, [results]);

  const documents = useMemo(() => {
    const targets = report?.targets ?? [];
    const isDocument = (t: QtiCheckTarget) => t.kind !== "package" && (!t.parent || t.parent === "package");
    return targets
      .filter(isDocument)
      .map((doc) => ({ doc, parts: targets.filter((t) => t.parent === doc.id) }));
  }, [report]);
  const packageTarget = report?.targets.find((t) => t.kind === "package");
  const summaries = useMemo(() => (report ? summarizeChecks(report) : []), [report]);
  const where = useMemo(() => {
    const byId = new Map((report?.targets ?? []).map((t) => [t.id, t]));
    return (id: string) => {
      const target = byId.get(id);
      if (!target) return { label: id };
      const parent = target.parent && target.parent !== "package" ? byId.get(target.parent) : undefined;
      const label = parent ? `${parent.label} › ${target.label}` : target.label;
      return { label, file: target.file && target.file !== target.label ? target.file : undefined, line: target.line };
    };
  }, [report]);

  const hide = (code: string) => setHidden((current) => (current.includes(code) ? current : [...current, code]));
  const counted: { status: string }[] = view === "check" ? summaries : results;
  const passed = counted.filter((r) => r.status === "pass").length;
  const failed = counted.filter((r) => r.status === "fail").length;
  const notRun = counted.filter((r) => r.status === "skipped").length;

  const downloadJson = () => {
    if (!report || !file) return;
    const json = JSON.stringify({ ...report, checks: summaries, results }, null, 2);
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${file.name.replace(/\.(zip|xml)$/i, "")}-check.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <PageShell
      title="Check package"
      icon={ShieldCheck}
      badge="Beta"
      description="Validate a QTI package against the XSD and the QTI rules the schema can't express. See per interaction, response processing and test part which checks ran, which failed, the markup where it goes wrong, and a QTI example of the fix."
    >
      <div className="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <aside className="space-y-5">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              select(e.dataTransfer.files[0]);
            }}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed bg-white px-4 py-8 text-center transition",
              isDragging ? "border-citolab-600 bg-citolab-50" : "border-gray-300 hover:border-citolab-300",
            )}
          >
            <Upload className="h-6 w-6 text-gray-400" aria-hidden="true" />
            <span className="text-sm font-medium text-gray-900">
              {file ? file.name : "Drop a QTI package or item"}
            </span>
            <span className="text-xs text-gray-500">.zip package or a single .xml file</span>
            <input
              type="file"
              accept=".zip,.xml"
              className="sr-only"
              onChange={(e) => {
                select(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>

          <div className="space-y-2">
            <Label className="text-sm font-medium text-gray-900">View</Label>
            <div role="radiogroup" aria-label="View" className="grid grid-cols-2 rounded-lg bg-gray-100 p-1">
              {(
                [
                  ["check", "By check"],
                  ["file", "By file"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={view === value}
                  onClick={() => setView(value)}
                  className={cn(
                    "rounded-md px-2 py-1.5 text-xs font-medium transition",
                    view === value ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="text-xs text-gray-500">
              {view === "check"
                ? "Every check, with where it passed and where it failed."
                : "Every file, interaction, processing block and test part, with its checks."}
            </p>
          </div>

          <div className="space-y-2">
            <Label className="text-sm font-medium text-gray-900">Level</Label>
            <div role="radiogroup" aria-label="Log level" className="grid grid-cols-3 rounded-lg bg-gray-100 p-1">
              {LEVELS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={level === option.value}
                  onClick={() => setLevel(option.value)}
                  className={cn(
                    "rounded-md px-2 py-1.5 text-xs font-medium transition",
                    level === option.value ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-gray-500">
              {level === "error"
                ? "Only checks that find things that are invalid or can't work."
                : level === "warning"
                  ? "Also checks for likely mistakes and settings that have no effect."
                  : "All checks, including redundant markup."}
            </p>
          </div>

          <div className="flex items-start justify-between gap-3">
            <div>
              <Label htmlFor="passed-switch" className="text-sm font-medium text-gray-900">
                Show passed checks
              </Label>
              <p className="text-xs text-gray-500">Off: only what fails.</p>
            </div>
            <Switch id="passed-switch" checked={showPassed} onCheckedChange={setShowPassed} />
          </div>

          <div className="flex items-start justify-between gap-3">
            <div>
              <Label htmlFor="xsd-switch" className="text-sm font-medium text-gray-900">
                XSD validation
              </Label>
              <p className="text-xs text-gray-500">Downloads the QTI 3 schema once (~1.5 MB).</p>
            </div>
            <Switch
              id="xsd-switch"
              checked={xsd}
              onCheckedChange={(checked) => {
                setXsd(checked);
                if (file) void run(file, checked);
              }}
            />
          </div>

          {hidden.length ? (
            <div className="space-y-2">
              <Label className="text-sm font-medium text-gray-900">Hidden checks</Label>
              <ul className="space-y-1">
                {hidden.map((code) => (
                  <li key={code}>
                    <button
                      type="button"
                      onClick={() => setHidden(hidden.filter((c) => c !== code))}
                      title="Show this check again"
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs text-gray-600 hover:bg-gray-100"
                    >
                      <EyeOff className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{QTI_CHECKS[code]?.title ?? code}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <Button variant="ghost" size="sm" onClick={() => setHidden([])}>
                <RotateCcw className="mr-1 h-3.5 w-3.5" /> Show all checks
              </Button>
            </div>
          ) : null}
        </aside>

        <section aria-label="Report" className="min-w-0 space-y-4">
          {running ? (
            <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white p-5 text-sm text-gray-600">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Checking {file?.name}…
            </div>
          ) : error ? (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
              <X className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Could not check {file?.name}: {error}
              </span>
            </div>
          ) : report ? (
            <>
              <div
                className={cn(
                  "flex flex-wrap items-center gap-3 rounded-xl border p-4",
                  report.valid ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50",
                )}
              >
                {report.valid ? (
                  <CheckCircle2 className="h-5 w-5 text-green-600" aria-hidden="true" />
                ) : (
                  <AlertCircle className="h-5 w-5 text-red-600" aria-hidden="true" />
                )}
                <span className={cn("flex-1 text-sm", report.valid ? "text-green-800" : "text-red-800")}>
                  <span className="font-medium">{report.valid ? "No errors" : "This package has errors"}</span>
                  <span className="block text-xs opacity-80">
                    {view === "check"
                      ? `${passed} checks pass everywhere, ${failed} fail somewhere`
                      : `${passed} checks passed, ${failed} failed`}
                    {notRun ? `, ${notRun} not run` : ""}
                  </span>
                </span>
                <span className="flex gap-1.5">
                  {(["error", "warning", "info"] as const).map((s) =>
                    s === "info" && level !== "info" ? null : (
                      <SeverityBadge key={s} severity={s} count={report.counts[s]} />
                    ),
                  )}
                </span>
                <Button variant="outline" size="sm" onClick={downloadJson}>
                  <Download className="mr-1 h-3.5 w-3.5" /> JSON
                </Button>
              </div>
              {view === "check" ? (
                <ByCheck summaries={summaries} where={where} showPassed={showPassed} onHide={hide} />
              ) : null}
              {view === "file" && packageTarget && resultsOf(packageTarget.id).length ? (
                <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
                  <TargetSection
                    target={packageTarget}
                    results={resultsOf(packageTarget.id)}
                    showPassed={showPassed}
                    onHide={hide}
                  />
                </div>
              ) : null}
              {view === "check" ? null : !showPassed && failed === 0 ? (
                <p className="rounded-xl border border-gray-200 bg-white p-5 text-sm text-gray-600">
                  Nothing fails at this level.
                </p>
              ) : (
                documents.map(({ doc, parts }) => (
                  <DocumentCard
                    key={doc.id}
                    target={doc}
                    parts={parts}
                    resultsOf={resultsOf}
                    showPassed={showPassed}
                    onHide={hide}
                  />
                ))
              )}
            </>
          ) : (
            <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
              Choose a package to see its report. It is checked in your browser; nothing is uploaded.
            </div>
          )}
        </section>
      </div>
    </PageShell>
  );
}
