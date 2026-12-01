// SNBT values and NBT paths for the simulator. Numbers lose their type suffix.

/** An NBT value as plain data: compounds are objects, lists and arrays are arrays. */
export type Tag = number | string | Tag[] | Compound;
export interface Compound {
  [key: string]: Tag;
}

/** Parses SNBT such as `{Pos:[1.0d,2d,3d],Tags:["a"],UUID:[I;1,2,3,4]}`. */
export function parseSnbt(src: string): Tag {
  let i = 0;
  const ws = () => {
    while (/\s/.test(src[i] ?? "")) i++;
  };
  const word = () => {
    ws();
    if (src[i] === '"' || src[i] === "'") {
      const q = src[i++];
      let s = "";
      for (; src[i] !== q; i++) s += src[i] === "\\" ? src[++i] : src[i];
      i++;
      return { text: s, quoted: true };
    }
    const start = i;
    while (i < src.length && /[\w.+-]/.test(src[i])) i++;
    return { text: src.slice(start, i), quoted: false };
  };
  const value = (): Tag => {
    ws();
    if (src[i] === "{") {
      i++;
      const out: Compound = {};
      for (ws(); src[i] !== "}"; ws()) {
        const key = word().text;
        ws();
        i++; // ':'
        out[key] = value();
        ws();
        if (src[i] === ",") i++;
      }
      i++;
      return out;
    }
    if (src[i] === "[") {
      i++;
      if (/^[BIL];/.test(src.slice(i, i + 2))) i += 2;
      const out: Tag[] = [];
      for (ws(); src[i] !== "]"; ws()) {
        out.push(value());
        ws();
        if (src[i] === ",") i++;
      }
      i++;
      return out;
    }
    const { text, quoted } = word();
    if (quoted) return text;
    if (text === "true") return 1;
    if (text === "false") return 0;
    const num = text.match(
      /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)[bslfd]?$/i,
    );
    return num ? +num[1] : text;
  };
  return value();
}

/** A path step: a key, a list index, or a list filter (`[{Slot:3b}]`). */
type Segment = string | number | { match: Compound };

/**
 * Splits `frame.Pos[0]` into `["frame", "Pos", 0]`. A `{}` match reads as the root.
 * ponytail: a filter can't hold a list (`[{a:[1]}]`); balance brackets if one ever does.
 */
export function parsePath(path: string): Segment[] {
  if (path === "{}") return [];
  const out: Segment[] = [];
  for (const m of path.matchAll(
    /"([^"]*)"|\[(-?\d+)\]|\[(\{[^\]]*\})\]|([^.[\]"]+)/g,
  )) {
    if (m[3] !== undefined) out.push({ match: parseSnbt(m[3]) as Compound });
    else out.push(m[2] !== undefined ? +m[2] : (m[1] ?? m[4]));
  }
  return out;
}

/** Whether `t` holds everything in `match`, as a path filter checks. */
function matches(t: Tag, match: Tag): boolean {
  if (isCompound(match))
    return (
      isCompound(t) &&
      Object.entries(match).every(
        ([k, v]) => t[k] !== undefined && matches(t[k], v),
      )
    );
  return t === match;
}

/** The child of `cur` that `seg` names, or undefined. A filter picks the first match. */
function step(cur: Tag | undefined, seg: Segment): Tag | undefined {
  if (cur === undefined || typeof cur !== "object") return undefined;
  if (typeof seg === "object")
    return Array.isArray(cur)
      ? cur.find((t) => matches(t, seg.match))
      : undefined;
  return typeof seg === "number" && Array.isArray(cur)
    ? cur.at(seg)
    : (cur as Compound)[seg];
}

/** Reads the tag at `path`, or undefined when any step is missing. */
export function getPath(root: Compound, path: string): Tag | undefined {
  let cur: Tag | undefined = root;
  for (const seg of parsePath(path)) cur = step(cur, seg);
  return cur;
}

/** Writes `value` at `path`, creating compounds on the way. The root is replaced by merging. A filter that matches nothing writes nothing. */
export function setPath(root: Compound, path: string, value: Tag): void {
  const segs = parsePath(path);
  if (segs.length === 0) return mergeInto(root, value as Compound);
  let cur = root as Compound | Tag[];
  for (const seg of segs.slice(0, -1)) {
    if (typeof seg === "object") {
      const next = step(cur, seg);
      if (next === undefined) return;
      cur = next as Compound;
      continue;
    }
    const next = (cur as Compound)[seg as string];
    cur = (next ?? ((cur as Compound)[seg as string] = {})) as Compound;
  }
  const last = segs.at(-1)!;
  if (typeof last === "object") return;
  if (typeof last === "number" && Array.isArray(cur))
    cur[last < 0 ? cur.length + last : last] = value;
  else (cur as Compound)[last] = value;
}

/** Removes what `path` names, every match of a final filter included. Returns how many tags went. */
export function removePath(root: Compound, path: string): number {
  const segs = parsePath(path);
  const last = segs.pop();
  if (last === undefined) return 0;
  let cur: Tag | undefined = root;
  for (const seg of segs) cur = step(cur, seg);
  if (cur === undefined || typeof cur !== "object") return 0;
  if (typeof last === "object") {
    if (!Array.isArray(cur)) return 0;
    const before = cur.length;
    const kept = cur.filter((t) => !matches(t, last.match));
    cur.splice(0, cur.length, ...kept);
    return before - kept.length;
  }
  if (Array.isArray(cur)) {
    if (typeof last !== "number" || cur.at(last) === undefined) return 0;
    cur.splice(last < 0 ? cur.length + last : last, 1);
    return 1;
  }
  if (!(last in cur)) return 0;
  delete (cur as Compound)[last as string];
  return 1;
}

/** Deep-merges compounds the way `data merge` does: lists and numbers are replaced whole. */
export function mergeInto(target: Compound, source: Compound): void {
  for (const [k, v] of Object.entries(source)) {
    const cur = target[k];
    if (isCompound(v) && isCompound(cur)) mergeInto(cur, v);
    else target[k] = structuredClone(v);
  }
}

const isCompound = (t: Tag | undefined): t is Compound =>
  typeof t === "object" && !Array.isArray(t);
