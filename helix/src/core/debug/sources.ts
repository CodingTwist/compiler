// Debug source tracking: records which author line emitted each node, for reports, `#`
// comments and the source map.
//
// Off unless built with `debug: { sources }`; capturing stacks is slow. Browser-safe.
import type { ASTNode, FunctionNode } from "../ir/node";

/** `path/relative/to/cwd.ts:line:col` - clickable in a terminal or VS Code. */
export type SourceLoc = string;

/** Debug-only build settings. Everything is off by default. */
export interface DebugOptions {
  /** Map each command to the TS line that emitted it: report `↳`s + `helix-sources.json`. */
  sources?: boolean;
  /** Also write `# <file>:<line>` above commands in `.mcfunction` files. Implies `sources`. */
  comments?: boolean;
}

// Keyed by function, since a shared callee node sits at a different line in each caller.
const locs = new WeakMap<FunctionNode, Map<ASTNode, SourceLoc>>();
// helix's own package root first (the fallback skips only these frames).
const helixRoot = typeof __dirname === "string" ? up(__dirname, 3) : undefined;
/** Library roots whose frames are skipped; `framework` ones attribute their own lines. */
const ignored: { root: string; framework: boolean }[] = helixRoot
  ? [{ root: helixRoot, framework: false }]
  : [];
// ponytail: process-wide, so once one debug pack exists later packs capture too (output is
// still
// gated per pack). Scope per pack if that matters.
let enabled = false;

function up(dir: string, levels: number): string {
  const parts = dir.split(/[\\/]/);
  return parts.slice(0, parts.length - levels).join("/") + "/";
}

/** Turn capture on (called by a Datapack built with `debug.sources`/`comments`). */
export function enableSourceTracking(): void {
  enabled = true;
}

/**
 * Skips stack frames under `dir` so locations land in author code.
 *
 * Libraries (spool) pass nothing: lines go to their caller. Frameworks (twine) pass
 * `framework`,
 * so lines they emit themselves point at the framework instead of the shared build entry.
 */
export function ignoreSourceFrames(
  dir: string,
  opts: { framework?: boolean } = {},
): void {
  const root = dir.replace(/\\/g, "/").replace(/\/?$/, "/");
  if (!ignored.some((lib) => lib.root === root))
    ignored.push({ root, framework: !!opts.framework });
  authorCache.clear();
}

/** Where `node` was pushed into `fn`, if tracking was on at the time. */
export function sourceOf(
  fn: FunctionNode,
  node: ASTNode,
): SourceLoc | undefined {
  return locs.get(fn)?.get(node);
}

const TEST = /\.test\.[cm]?[jt]s$/;
const FRAME = /\(?(?:file:\/\/)?([^\s()]+):(\d+):(\d+)\)?$/;
/** Matches one stack line, V8 (`at f (file:1:2)`) or Firefox/Safari (`f@file:1:2`). */
const frame = (line: string) =>
  FRAME.exec(line.trim().replace(/^[^\s@()]*@/, ""));

// Cache of source-mapped locations per call site. Formatting stacks is expensive, so each
// site is formatted once.
const bySite = new Map<string, SourceLoc | null>();

/** Records the author line pushing `node` into `fn`. Called by `FunctionNode.push`. */
export function captureSource(fn: FunctionNode, node: ASTNode): void {
  if (!enabled) return;
  let byNode = locs.get(fn);
  if (!byNode) locs.set(fn, (byNode = new Map()));
  if (byNode.has(node)) return; // the same call twice in one function: first site wins

  const limit = Error.stackTraceLimit;
  // Capture cost grows with depth. Author frames sit 14-22 below this in a twine pack, so 24
  // nearly always reaches one; the rare deeper call falls back to 50.
  const loc = locAt(24) ?? locAt(50);
  Error.stackTraceLimit = limit;
  if (loc) byNode.set(node, loc);
}

/** The author location in a stack captured `depth` frames deep. */
function locAt(depth: number): SourceLoc | null {
  Error.stackTraceLimit = depth;
  const prepare = Error.prepareStackTrace;
  Error.prepareStackTrace = (_, sites) => sites;
  const sites = new Error().stack as unknown;
  Error.prepareStackTrace = prepare;
  // Eval'd author code has no file name to key by, and engines without V8's CallSite API
  // return a string: those format the stack every time.
  const site = Array.isArray(sites)
    ? (sites as NodeJS.CallSite[])
        .slice(2)
        .find((caller) => caller.isEval() || isAuthor(caller.getFileName()))
    : undefined;
  if (Array.isArray(sites) && !site) return null;
  const key =
    site && !site.isEval()
      ? `${site.getFileName()}:${site.getLineNumber()}:${site.getColumnNumber()}`
      : undefined;
  let loc = key === undefined ? undefined : bySite.get(key);
  if (loc === undefined) {
    // Same site, same depth: the string stack lines up 1:1 with `sites`.
    loc = fromStack(new Error().stack ?? "");
    if (key !== undefined) bySite.set(key, loc);
  }
  return loc;
}

// Where each registered definition (predicate, tag, ...) was declared, for build errors.
const defLocs = new WeakMap<object, SourceLoc>();

/** Records the author line registering `def`, when tracking is on. The first site wins. */
export function noteDefSource(def: object): void {
  if (!enabled || defLocs.has(def)) return;
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = 50;
  const loc = fromStack(new Error().stack ?? "");
  Error.stackTraceLimit = limit;
  if (loc) defLocs.set(def, loc);
}

/** Where `def` was registered, if {@link noteDefSource} saw it. */
export function defSource(def: object): SourceLoc | undefined {
  return defLocs.get(def);
}

/** The first author frame in a thrown error's stack, for errors raised while pack code runs. */
export function authorFrame(stack: string): SourceLoc | undefined {
  return fromStack(stack) ?? undefined;
}

/** A low-level helix call made straight from author code, for the report's `plumbing` lint. */
export interface PlumbingCall {
  call: string;
  hint: string;
  source: SourceLoc;
}

// Keyed by the authored function, since an `if` body it lands in may be inlined away.
const plumbing = new WeakMap<FunctionNode, PlumbingCall[]>();

/**
 * Records that the caller of a low-level helix method is author code, with a `hint` naming the
 * verb to use instead. Calls from helix and the libraries on it are skipped: they're the verbs.
 */
export function notePlumbing(
  fn: FunctionNode,
  call: string,
  hint: string,
): void {
  if (!enabled) return;
  // Error, notePlumbing, the helix method, its caller.
  const match = frame((new Error().stack ?? "").split("\n")[3] ?? "");
  if (!match || !isAuthor(match[1])) return;
  const file = match[1].replace(/^file:\/\//, "").replace(/\\/g, "/");
  if (!TEST.test(file) && ignored.some((lib) => file.startsWith(lib.root))) return;
  const calls = plumbing.get(fn.root) ?? [];
  calls.push({ call, hint, source: `${relative(file)}:${match[2]}:${match[3]}` });
  plumbing.set(fn.root, calls);
}

/** The {@link notePlumbing} calls recorded under `fn`. */
export function plumbingIn(fn: FunctionNode): readonly PlumbingCall[] {
  return plumbing.get(fn) ?? [];
}

// Per file name; cleared when a library registers, since that changes the answer.
const authorCache = new Map<string, boolean>();

/** Whether a frame in file `name` counts as the author (vs. a library/runtime frame to skip). */
function isAuthor(name: string | null | undefined): boolean {
  if (!name) return false;
  let hit = authorCache.get(name);
  if (hit === undefined) authorCache.set(name, (hit = checkAuthor(name)));
  return hit;
}

function checkAuthor(name: string): boolean {
  if (name.startsWith("node:") || name.includes("/node_modules/")) return false;
  const file = name.replace(/^file:\/\//, "").replace(/\\/g, "/");
  if (TEST.test(file)) return true; // a test file is always the author
  const lib = ignored.find((entry) => file.startsWith(entry.root));
  return !lib || lib.framework; // the author, or a framework's own line
}

/** The first author frame's location out of a formatted (source-mapped) stack. */
function fromStack(stack: string): SourceLoc | null {
  // No slice(1): Firefox stacks have no `Error:` header line, so the first line is a frame.
  for (const line of stack.split("\n")) {
    const match = frame(line);
    if (!match || !isAuthor(match[1])) continue;
    return `${relative(match[1].replace(/\\/g, "/"))}:${match[2]}:${match[3]}`;
  }
  return null;
}

/** `file` relative to cwd, or `@<pkg>/...` when it's under an ignored library root. */
function relative(file: string): string {
  const lib = ignored.find((entry) => file.startsWith(entry.root));
  if (lib)
    return `@${lib.root.split("/").at(-2)}/${file.slice(lib.root.length)}`;
  const cwd = (globalThis as { process?: { cwd(): string } }).process
    ?.cwd()
    .replace(/\\/g, "/");
  return cwd && file.startsWith(`${cwd}/`) ? file.slice(cwd.length + 1) : file;
}
