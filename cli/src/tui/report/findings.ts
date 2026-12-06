// Every warning in a cost report as one flat list, and those lists grouped by where they come from.
import type { CostReport } from "@helix-mc/helix";

/** One warning from any of the report's lists. */
export interface Finding {
  /** The lint rule, or `nbt-read`, `unbounded-scan`, `stale-allow`. */
  rule: string;
  fn: string;
  line: string;
  hint: string;
  /** How often it runs, e.g. `every 1t` or `up to every 20t`; empty when not tick-reachable. */
  every: string;
  source?: string;
  /** The `dp.allow` call that silences it, when one can. */
  allow?: string;
}

/** Findings that share a rule and the TS line (or, without one, the function) behind them. */
export interface FindingGroup {
  key: string;
  rule: string;
  /** The TS line, or the function when there is none. */
  where: string;
  source?: string;
  /** From a library (`@twine/...`), so the pack author can't change it there. */
  library: boolean;
  findings: Finding[];
}

const every = (period?: number, guarded?: boolean) =>
  period ? `${guarded ? "up to " : ""}every ${period}t` : "";

/** The report's unallowed lints, fast nbt reads, unbounded scans and stale allows. */
export function findingsOf(report: CostReport): Finding[] {
  const found: Finding[] = [];
  for (const read of report.warnings)
    found.push({
      rule: "nbt-read",
      fn: read.fn,
      line: read.count ? `${read.line} (×${read.count})` : read.line,
      hint: read.hint ?? "move it to a t5/t10/t20 clock",
      every: every(read.period, read.guarded),
      source: read.source,
      allow: `dp.allow("nbt-read", "${read.fn}", why)`,
    });
  for (const lint of report.lints)
    found.push({
      rule: lint.rule,
      fn: lint.fn,
      line: lint.count
        ? `${lint.line} (+${lint.count - 1} similar)`
        : lint.line,
      hint: lint.hint,
      every: every(lint.period, lint.guarded),
      source: lint.source,
      allow: `dp.allow("${lint.rule}", "${lint.fn}", why)`,
    });
  for (const scanner of report.unboundedScanners)
    scanner.unboundedScans.forEach((scan, i) =>
      found.push({
        rule: "unbounded-scan",
        fn: scanner.name,
        line: scan,
        hint: "give the selector a tag, type, distance or limit",
        every: "",
        source: scanner.scanSources[i],
      }),
    );
  for (const { rule, fn } of report.staleAllows)
    found.push({
      rule: "stale-allow",
      fn,
      line: `dp.allow("${rule}", "${fn}")`,
      hint: "names no function - renamed or moved? It silences nothing",
      every: "",
    });
  return found;
}

/** Groups findings by rule and source; the pack's own first, then most hits first. */
export function groupFindings(findings: Finding[]): FindingGroup[] {
  const groups = new Map<string, FindingGroup>();
  for (const finding of findings) {
    const where = finding.source ?? finding.fn;
    const key = `${finding.rule} ${where}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        rule: finding.rule,
        where,
        source: finding.source,
        library: !!finding.source?.startsWith("@"),
        findings: [],
      };
      groups.set(key, group);
    }
    group.findings.push(finding);
  }
  return [...groups.values()].sort(
    (a, b) =>
      Number(a.library) - Number(b.library) ||
      b.findings.length - a.findings.length,
  );
}
