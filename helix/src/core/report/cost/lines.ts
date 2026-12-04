// Reads rendered function text: command lines, call sites, clock gates and bare `@e` scans.

/** A helix clock gate (`timing.phaseGate`): an exact residue, not the `N..` wrap. */
export const CLOCK_GATE = /if score t(\d+) clock matches \d+(?![.\d])/g;

const gcd = (left: number, right: number): number => (right ? gcd(right, left % right) : left);
const lcm = (left: number, right: number) => (left * right) / gcd(left, right);

/** A selector narrowed by any of these is treated as bounded (a small scan). */
const BOUNDED_PREDICATES = ["limit=", "type=", "tag=", "name="];

/** Unbounded `@e` selectors in a line: no `type`, `limit`, `tag` or `name`. */
export function unboundedScansIn(line: string): string[] {
  const out: string[] = [];
  // `@e` optionally followed by a `[...]` predicate block.
  const re = /@e(\[[^\]]*\])?/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(line)) !== null) {
    const predicates = match[1] ?? "";
    if (!BOUNDED_PREDICATES.some((predicate) => predicates.includes(predicate))) {
      out.push(match[0]);
    }
  }
  return out;
}

/** Command lines paired with their line index in the file - the index `dp.sourceMap` uses. */
export function indexedCommandLines(text: string): [string, number][] {
  const out: [string, number][] = [];
  const raw = text.split("\n");
  for (let i = 0; i < raw.length; i++) {
    const line = raw[i].trim();
    if (line.length > 0 && !line.startsWith("#")) out.push([line, i]);
  }
  return out;
}

/** A direct call and the `execute` guard before it (`""` if none). */
export interface CallSite {
  callee: string;
  guard: string;
}

/**
 * A pack's rendered functions, split into command lines once for every pass to share.
 *
 * Re-splitting each file per pass is what made reports on big generated packs slow.
 */
export class PackLines {
  private readonly lines = new Map<string, [string, number][]>();
  private readonly sites = new Map<string, CallSite[]>();
  private readonly callRe: RegExp;

  constructor(
    readonly files: Map<string, string>,
    ns: string,
  ) {
    this.callRe = new RegExp(`function ${ns}:([\\w/.\\-]+)`);
    for (const [fn, text] of files) this.lines.set(fn, indexedCommandLines(text));
  }

  /** Function names, in `dp.files` order. */
  names(): IterableIterator<string> {
    return this.lines.keys();
  }

  /** Command lines of `fn`, empty if it has no file. */
  of(fn: string): [string, number][] {
    return this.lines.get(fn) ?? [];
  }

  /** Direct call sites of `fn` in body order, one per line. */
  callSites(fn: string): CallSite[] {
    let out = this.sites.get(fn);
    if (out) return out;
    out = [];
    for (const [line] of this.of(fn)) {
      const match = this.callRe.exec(line);
      if (!match) continue;
      const guard = line
        .slice(0, match.index)
        .replace(/^execute\s+/, "")
        .replace(/\s*run\s*$/, "")
        .trim();
      out.push({ callee: match[1], guard });
    }
    this.sites.set(fn, out);
    return out;
  }
}

/** A gate on the line itself (`execute if score t20 ... run data get ...`) slows it further. */
export const linePeriod = (line: string, every: number) =>
  [...line.matchAll(CLOCK_GATE)].reduce((acc, match) => lcm(acc, Number(match[1])), every);
