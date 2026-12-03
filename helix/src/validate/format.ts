// Formats mcdoc diagnostics for logging.
import type { McdocDiagnostic } from "./types";

/** Render diagnostics as a compact, `file:line:col` block for logging. */
export function formatMcdocDiagnostics(diagnostics: McdocDiagnostic[]): string {
  if (diagnostics.length === 0) return "mcdoc: no problems found.";
  const lines = diagnostics.map(
    (diagnostic) => `  ${diagnostic.file}:${diagnostic.line}:${diagnostic.column} [${diagnostic.severity}] ${diagnostic.message}`,
  );
  const errors = diagnostics.filter((diagnostic) => diagnostic.severity === "error").length;
  return (
    `mcdoc: ${diagnostics.length} problem(s), ${errors} error(s):\n` +
    lines.join("\n")
  );
}
