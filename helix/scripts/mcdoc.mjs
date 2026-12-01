/**
 * Shared vanilla-mcdoc reading for the generators: fetch/cache the schema tarball and parse
 * the small dialect they use (struct bodies, spreads, `#[since]`/`#[until]` gates).
 *
 *   import { ensureMcdoc, walk, parseBody } from "./mcdoc.mjs";
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

export const CACHE = path.join("scripts", ".cache", "vanilla-mcdoc");
const TARBALL =
  "https://codeload.github.com/SpyglassMC/vanilla-mcdoc/tar.gz/refs/heads/main";
export const VERSIONS_URL =
  "https://raw.githubusercontent.com/misode/mcmeta/summary/versions/data.min.json";

// --- fetch -------------------------------------------------------------------------

export async function ensureMcdoc() {
  if (fs.existsSync(CACHE)) return CACHE;
  fs.mkdirSync(path.dirname(CACHE), { recursive: true });
  const res = await fetch(TARBALL);
  if (!res.ok) throw new Error(`GET ${TARBALL} -> ${res.status}`);
  const tgz = path.join(path.dirname(CACHE), "vanilla-mcdoc.tar.gz");
  fs.writeFileSync(tgz, Buffer.from(await res.arrayBuffer()));
  fs.mkdirSync(CACHE, { recursive: true });
  const r = spawnSync(
    "tar",
    ["-xzf", tgz, "-C", CACHE, "--strip-components=1"],
    { stdio: "inherit" },
  );
  if (r.status !== 0) throw new Error("tar failed");
  fs.rmSync(tgz);
  return CACHE;
}

export const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : p.endsWith(".mcdoc") ? [p] : [];
  });

// --- parse -------------------------------------------------------------------------

/** Read from `text[i]` to the matching close of the bracket at `i`, respecting strings. */
export function matchBracket(text, i) {
  const open = text[i];
  const close = { "{": "}", "[": "]", "(": ")" }[open];
  let depth = 0;
  for (let j = i; j < text.length; j++) {
    const c = text[j];
    if (c === '"') {
      while (++j < text.length && text[j] !== '"') if (text[j] === "\\") j++;
      continue;
    }
    if (c === open) depth++;
    else if (c === close && --depth === 0) return j;
  }
  throw new Error("unbalanced bracket");
}

/** Split a struct body into `{ kind: "field" | "spread", ... }` entries. */
export function parseBody(body) {
  const entries = [];
  let i = 0;
  let docs = [];
  let attrs = [];
  const flush = () => {
    docs = [];
    attrs = [];
  };
  while (i < body.length) {
    const c = body[i];
    if (/\s/.test(c) || c === ",") {
      i++;
      continue;
    }
    if (body.startsWith("///", i)) {
      const end = body.indexOf("\n", i);
      docs.push(body.slice(i + 3, end < 0 ? undefined : end).trim());
      i = end < 0 ? body.length : end + 1;
      continue;
    }
    if (body.startsWith("//", i)) {
      const end = body.indexOf("\n", i);
      i = end < 0 ? body.length : end + 1;
      continue;
    }
    if (body.startsWith("#[", i)) {
      const end = matchBracket(body, i + 1);
      attrs.push(body.slice(i + 2, end));
      i = end + 1;
      continue;
    }
    // One entry: read to the comma that closes it at depth 0.
    let j = i;
    let depth = 0;
    for (; j < body.length; j++) {
      const ch = body[j];
      if (ch === '"') {
        while (++j < body.length && body[j] !== '"') if (body[j] === "\\") j++;
        continue;
      }
      if ("{[(".includes(ch)) depth++;
      else if ("}])".includes(ch)) depth--;
      else if (ch === "," && depth === 0) break;
    }
    const text = body.slice(i, j).trim();
    i = j + 1;
    if (!text) continue;
    const gates = gatesOf(attrs);
    if (text.startsWith("...")) {
      const target = text.slice(3).trim();
      if (target.startsWith("struct")) {
        const open = target.indexOf("{");
        // Inline struct: its fields belong to the parent, under the spread's own gates.
        for (const f of parseBody(
          target.slice(open + 1, matchBracket(target, open)),
        ))
          entries.push({ ...f, ...mergeGates(gates, f) });
      } else entries.push({ kind: "spread", name: bare(target), ...gates });
    } else {
      const colon = text.indexOf(":");
      const key = text.slice(0, colon).replace("?", "").trim();
      entries.push({
        kind: "field",
        key,
        optional: text.slice(0, colon).includes("?"),
        type: text.slice(colon + 1).trim(),
        docs,
        ...gates,
      });
    }
    flush();
  }
  return entries;
}

export const bare = (ref) => ref.split("::").pop().trim();
export const gatesOf = (attrs) => {
  const g = {};
  for (const a of attrs) {
    const m = /^(since|until)="([^"]+)"$/.exec(a.trim());
    if (m) g[m[1]] = m[2];
  }
  return g;
};
export const mergeGates = (outer, inner) => ({
  since: inner.since ?? outer.since,
  until: inner.until ?? outer.until,
});

export const idList = (s) =>
  (s ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter((x) => x && !x.startsWith("%"));

/**
 * Read a parenthesized gated alternation (`( #[until=X] A | #[since=Y] B | )`) starting at
 * `text[open]` (the "("), and return `{ body, end }` for the modern arm - preferring a
 * `since`-gated arm (the newest shape), else the first ungated arm. Older arms exist for
 * versions below helix's oldest supported target and are intentionally dropped.
 */
export function pickModernArm(text, open) {
  const close = matchBracket(text, open);
  const inner = text.slice(open + 1, close);
  const arms = [];
  let i = 0;
  while (i < inner.length) {
    if (/\s/.test(inner[i]) || inner[i] === "|") {
      i++;
      continue;
    }
    const attrs = [];
    while (inner.startsWith("#[", i)) {
      const end = matchBracket(inner, i + 1);
      attrs.push(inner.slice(i + 2, end));
      i = end + 1;
      while (/\s/.test(inner[i])) i++;
    }
    if (i >= inner.length) break;
    let j = i;
    let depth = 0;
    for (; j < inner.length; j++) {
      const ch = inner[j];
      if ("{[(".includes(ch)) depth++;
      else if ("}])".includes(ch)) depth--;
      else if (ch === "|" && depth === 0) break;
    }
    const body = inner.slice(i, j).trim();
    i = j + 1;
    if (body) arms.push({ gates: gatesOf(attrs), body });
  }
  const chosen =
    arms.find((a) => a.gates.since) ??
    arms.find((a) => !a.gates.since && !a.gates.until) ??
    arms[0];
  return { body: chosen?.body ?? "", end: close };
}

// --- versions ----------------------------------------------------------------------

const vparts = (v) => v.split(".").map(Number);
/** Orders version ids numerically (`1.20.5` < `1.21` < `26.3`). */
export const cmp = (a, b) => {
  const [x, y] = [vparts(a), vparts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++)
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
};
/** The oldest version helix supports; gates at or below it are dropped. */
export const OLDEST = JSON.parse(
  fs.readFileSync("scripts/supported-versions.json", "utf-8"),
).sort(cmp)[0];

/** Gates trimmed to supported versions, or null when nothing supported has the thing. */
export function trim(g) {
  if (g.until && cmp(g.until, OLDEST) <= 0) return null;
  const out = {};
  if (g.since && cmp(g.since, OLDEST) > 0) out.since = g.since;
  if (g.until) out.until = g.until;
  return out;
}

export const camel = (key) =>
  key
    .replace(/^[A-Z]+(?![a-z])/, (s) => s.toLowerCase())
    .replace(/^[A-Z]/, (s) => s.toLowerCase())
    .replace(/_(\w)/g, (_, c) => c.toUpperCase());

const DV_OUT = path.join(
  "src",
  "core",
  "values",
  "entity-versions.generated.ts",
);

/**
 * Adds `gateVersions` to the shared `DV` gate table, resolved to their dataVersion.
 * Merges rather than overwrites, since every generator's output reads the same table.
 */
export function updateGateTable(gateVersions, dataVersions) {
  const existing = fs.existsSync(DV_OUT)
    ? Object.fromEntries(
        [
          ...fs.readFileSync(DV_OUT, "utf-8").matchAll(/"([^"]+)":\s*(\d+),/g),
        ].map(([, v, dv]) => [v, Number(dv)]),
      )
    : {};
  const dv = [...new Set([...gateVersions, ...Object.keys(existing)])].sort();
  // mcdoc gates on versions mcmeta hasn't released yet; until one ships there is no
  // dataVersion to compare against, so gate it past every profile rather than guess.
  const UNRELEASED = 99999999;
  const unreleased = dv.filter((v) => !dataVersions[v]);
  if (unreleased.length)
    console.log(`  unreleased, gated off: ${unreleased.join(", ")}`);
  fs.writeFileSync(
    DV_OUT,
    `// GENERATED by scripts/gen-*.mjs from misode/mcmeta.\n` +
      `/** The dataVersion each version gated by a generated schema starts at. */\n` +
      `export const DV = {\n` +
      dv
        .map((v) => `  ${JSON.stringify(v)}: ${dataVersions[v] ?? UNRELEASED},`)
        .join("\n") +
      `\n} as const;\n`,
  );
  console.log(`  updated ${DV_OUT} (${dv.length} gate versions)`);
}

/** Every released version's id mapped to its dataVersion, from mcmeta. */
export async function fetchDataVersions() {
  const versions = await (await fetch(VERSIONS_URL)).json();
  return Object.fromEntries(versions.map((v) => [v.id, v.data_version]));
}
