// Prints a cost report (`dp.report()`) for a terminal.
import type { CostReport } from "@helix-mc/helix";
import { NBT_READ_MIN_PERIOD } from "@helix-mc/helix/internal";

/**
 * Human-readable summary of a {@link CostReport} for printing to a terminal.
 * Pass `color` only when writing to a TTY; the codes are noise in files and pipes.
 */
export function formatCostReport(
  report: CostReport,
  { color = false } = {},
): string {
  const sgr = (code: string) => (text: string | number) =>
    color ? `\x1b[${code}m${text}\x1b[0m` : `${text}`;
  const bold = sgr("1"),
    dim = sgr("2"),
    red = sgr("31"),
    green = sgr("32"),
    yellow = sgr("33"),
    cyan = sgr("36");
  const warn = sgr("1;33")("WARN");
  const out: string[] = [];
  out.push(bold("Per-tick cost report"));
  out.push(
    `  worst case: ${bold(report.totalWorstCaseCommandsPerTick)} commands/tick ` +
      `across ${report.tickRoots.length} tick root(s)`,
  );
  for (const root of report.tickRoots) {
    out.push(
      `    ${cyan(root.root)}: ${bold(root.worstCaseCommands)} cmds, ` +
        `${root.reachableFunctions} fn(s)${root.recursive ? yellow(" (recursive - lower bound)") : ""}`,
    );
    // Per-call-site breakdown, skipped for flat bodies.
    if (root.breakdown.length > 0) {
      if (root.selfCommands > 0)
        out.push(`      · self: ${bold(root.selfCommands)} cmds`);
      for (const call of root.breakdown) {
        const guard = call.guard ? dim(`  ⟵ ${call.guard}`) : "";
        out.push(
          `      · ${cyan(call.callee)}: ${bold(call.commands)} cmds, ${call.functions} fn(s)${guard}`,
        );
      }
    }
  }
  if (report.unboundedScanners.length === 0) {
    out.push(green("  no unbounded @e scans reachable from tick ✓"));
  } else {
    out.push(
      red(
        `  ${report.unboundedScanners.length} function(s) with unbounded @e scans:`,
      ),
    );
    for (const fn of report.unboundedScanners) {
      out.push(`    ${cyan(fn.name)}: ${fn.unboundedScans.join(", ")}`);
      for (const loc of new Set(fn.scanSources))
        if (loc) out.push(dim(`      ↳ ${loc}`));
    }
  }
  for (const warning of report.warnings) {
    const line = warning.line.length > 120 ? `${warning.line.slice(0, 117)}...` : warning.line;
    out.push(
      `  ${warn} ${yellow("nbt read")} ${warning.guarded ? "up to " : ""}every ${warning.period} tick(s) in ${cyan(warning.fn)}: ${line}${warning.count ? ` (×${warning.count})` : ""}\n` +
        (warning.hint ? green(`       → ${warning.hint}`) + "\n" : "") +
        green(
          `       → move it to a t5/t10/t20 clock, or dp.allow("nbt-read", "${warning.fn}", why)`,
        ),
    );
    if (warning.source) out.push(dim(`       ↳ ${warning.source}`));
  }
  const allowed = report.nbtReads.filter(
    (read) => read.allowed && read.period < NBT_READ_MIN_PERIOD,
  );
  if (allowed.length > 0) {
    const why = [...new Set(allowed.map((read) => `${read.fn} (${read.allowed})`))];
    out.push(
      dim(`  ${allowed.length} allowed fast nbt read(s): ${why.join(", ")}`),
    );
  }
  for (const lint of report.lints) {
    const line = lint.line.length > 120 ? `${lint.line.slice(0, 117)}...` : lint.line;
    const every = lint.period
      ? ` (${lint.guarded ? "up to " : ""}every ${lint.period} tick(s))`
      : "";
    const more = lint.count ? ` (+${lint.count - 1} similar)` : "";
    out.push(
      `  ${warn} ${yellow(lint.rule)} in ${cyan(lint.fn)}${every}: ${line}${more}\n` +
        green(`       → ${lint.hint}`) +
        "\n" +
        green(`       → or dp.allow("${lint.rule}", "${lint.fn}", why)`),
    );
    if (lint.source) out.push(dim(`       ↳ ${lint.source}`));
  }
  const byRule = new Map<string, Set<string>>();
  for (const lint of report.allowedLints) {
    byRule.set(
      lint.rule,
      (byRule.get(lint.rule) ?? new Set()).add(`${lint.fn} (${lint.allowed})`),
    );
  }
  for (const [rule, fns] of byRule)
    out.push(dim(`  allowed ${rule}: ${[...fns].join(", ")}`));
  for (const { rule, fn } of report.staleAllows) {
    out.push(
      `  ${warn} dp.allow("${rule}", "${fn}") names no function - renamed or moved? It silences nothing`,
    );
  }
  return out.join("\n");
}
