// Renders a profile as a terminal summary or as folded stacks for a flame graph.
import type {
  ProfileDumpSpan,
  ProfilePlayerState,
  ProfileReport,
  ProfileSpanReport,
  ProfileStretch,
} from "@helix-mc/helix";

/**
 * Folded-stack flame graph input (`a;b;command selfNs` per line), for speedscope or
 * flamegraph.pl.
 */
export function toFoldedStacks(raw: ProfileDumpSpan): string {
  return raw.frames
    .filter((f) => f.selfNs > 0)
    .map(
      (f) =>
        [...f.stack, f.command || "(entry)"]
          .map((s) => s.replace(/;/g, ","))
          .join(";") + ` ${f.selfNs}`,
    )
    .join("\n");
}

/** The game's tick budget, in ns. */
export const TICK_NS = 50e6;

/** Wraps a string in one SGR code (or returns it as is with colour off). */
export type Paint = (code: string) => (s: string) => string;

const clip = (s: string, n = 90) =>
  s.length > n ? `${s.slice(0, n - 3)}...` : s;

/**
 * Human-readable summary of a {@link ProfileReport} for printing to a terminal.
 *
 * Every time is per tick, never summed over the capture, so a row reads as its cost to one tick.
 * Pass `color` only when writing to a TTY; the codes are noise in files and pipes.
 */
export function formatProfileReport(
  report: ProfileReport,
  { top = 10, color = false }: { top?: number; color?: boolean } = {},
): string {
  const paint: Paint = (code) => (s) =>
    color ? `\x1b[${code}m${s}\x1b[0m` : s;
  const bold = paint("1");
  const ticks = Math.max(report.ticks, 1);
  const avg = report.totalNs / ticks;
  const w = report.worstTick;
  const out: string[] = [];
  out.push(
    bold(
      `Measured profile (${report.mc}), ${report.ticks} ticks over ${(report.wallNs / 1e9).toFixed(1)}s`,
    ),
  );
  out.push(
    `  average tick: ${heat(paint, avg, `${(avg / 1e6).toFixed(3)} ms (${share(avg)} of the 50 ms budget)`)}`,
  );
  if (w.index >= 0)
    out.push(
      `  worst tick:   ${heat(paint, w.ns, `${(w.ns / 1e6).toFixed(3)} ms (${share(w.ns)})`)}, tick #${w.index}`,
    );
  out.push(
    `  static worst case: ${report.worstCaseCommandsPerTick} commands/tick`,
  );
  if (report.activity.length) {
    out.push(
      "",
      bold("  what happened"),
      paint("2")(`    ${"avg ms".padStart(7)} ${"peak".padStart(7)}`),
    );
    pushActivity(out, paint, report.activity, top * 2);
  }
  out.push("", bold("  average tick"));
  pushSpan(out, paint, report, top, ticks);
  if (w.index >= 0) {
    out.push("", bold(`  worst tick #${w.index}`));
    pushSpan(out, paint, w, Math.min(top, 5), 1);
  }
  return out.join("\n");
}

/** `ns` as a share of the tick budget, e.g. `1.3%`. */
export const share = (ns: number) => `${((ns / TICK_NS) * 100).toFixed(1)}%`;

/** Colours `s` by how much of the tick budget `ns` is: red from 10%, yellow from 2%, else green. */
export const heat = (paint: Paint, ns: number, s: string) =>
  paint(ns >= 0.1 * TICK_NS ? "31" : ns >= 0.02 * TICK_NS ? "33" : "32")(s);

/** Prints each stretch's average and peak tick, what changed at its start, and its hottest function. */
function pushActivity(
  out: string[],
  paint: Paint,
  stretches: ProfileStretch[],
  top: number,
): void {
  const dim = paint("2");
  const ms = (ns: number) => (ns / 1e6).toFixed(3);
  for (const s of stretches.slice(0, top)) {
    const avg = heat(paint, s.avgNs, ms(s.avgNs).padStart(7));
    const peak = heat(paint, s.peakNs, ms(s.peakNs).padStart(7));
    const hot = s.commands[0] ? dim(`  hottest ${s.commands[0].fn}`) : "";
    out.push(
      `    ${avg} ${peak}  ${dim(`ticks ${s.from}–${s.to - 1}`.padEnd(16))} ${describeChanges(s) || dim("(start)")}${hot}`,
    );
  }
  if (stretches.length > top)
    out.push(dim(`    … ${stretches.length - top} more`));
}

/** What changed at a stretch's start, e.g. `Sam: crossbow, sneaking; mark "swap"`. */
export const describeChanges = (s: ProfileStretch) =>
  s.changes
    .map((c) =>
      "label" in c ? `mark "${c.label}"` : `${c.name}: ${playerState(c)}`,
    )
    .join("; ");

/** `crossbow "Scoped", sneaking`; the name only shows when it isn't the item's default. */
function playerState(p: ProfilePlayerState): string {
  const id = p.held.replace(/^minecraft:/, "");
  const plain = id.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const held = !id
    ? "empty hand"
    : p.itemName && p.itemName !== plain
      ? `${id} "${p.itemName}"`
      : id;
  const doing = [
    p.using && "using",
    p.sneaking && "sneaking",
    p.sprinting && "sprinting",
  ].filter(Boolean);
  return [held, ...doing].join(", ");
}

/** Prints a span's functions and commands, dividing every time by `ticks`. */
function pushSpan(
  out: string[],
  paint: Paint,
  span: ProfileSpanReport,
  top: number,
  ticks: number,
): void {
  const dim = paint("2"),
    cyan = paint("36");
  // Pad before painting, or the escape codes count toward the width.
  const ms = (ns: number) => (ns / 1e6).toFixed(3).padStart(8);
  const pct = (ns: number) => heat(paint, ns, share(ns).padStart(6));
  out.push(
    dim(
      `    ${"ms".padStart(8)} ${"self ms".padStart(8)} ${"tick".padStart(6)} ${"calls".padStart(6)}  function`,
    ),
  );
  for (const f of span.functions.slice(0, top)) {
    const total = f.totalNs / ticks;
    const cmds = f.commands === undefined ? "" : dim(`  (${f.commands} cmds)`);
    out.push(
      `    ${heat(paint, total, ms(total))} ${ms(f.selfNs / ticks)} ${pct(total)} ${(f.calls / ticks).toFixed(2).padStart(6)}  ${cyan(f.fn)}${cmds}`,
    );
  }
  out.push(
    "",
    dim(`    ${"self ms".padStart(8)} ${"tick".padStart(6)}  hottest commands`),
  );
  for (const c of span.commands.slice(0, top)) {
    const self = c.selfNs / ticks;
    const at = c.line === undefined ? c.fn : `${c.fn}:${c.line}`;
    out.push(
      `    ${heat(paint, self, ms(self))} ${pct(self)}  ${cyan(at)}  ${clip(c.command || "(function entry)")}`,
    );
    if (c.source) out.push(dim(`                     ↳ ${c.source}`));
  }
}
