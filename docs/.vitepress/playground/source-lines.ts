// Maps helix's `# <loc>` debug comments from the eval'd bundle back to editor files and lines.
import { sourceName } from "./bundle.mjs";

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function vlq(seg: string): number[] {
  const out: number[] = [];
  let value = 0;
  let shift = 0;
  for (const ch of seg) {
    const d = B64.indexOf(ch);
    value += (d & 31) << shift;
    if (d & 32) shift += 5;
    else {
      out.push(value & 1 ? -(value >> 1) : value >> 1);
      value = shift = 0;
    }
  }
  return out;
}

/** Per generated line (0-based): `[genCol, source, origLine]`, all 0-based. */
function decode(mappings: string): [number, number, number][][] {
  let source = 0;
  let origLine = 0;
  return mappings.split(";").map((line) => {
    let col = 0;
    const segs: [number, number, number][] = [];
    for (const seg of line.split(",")) {
      if (!seg) continue;
      const f = vlq(seg);
      col += f[0];
      if (f.length >= 4) {
        source += f[1];
        origLine += f[2];
        segs.push([col, source, origLine]);
      }
    }
    return segs;
  });
}

// Lines a `new Function` body is shifted by in this engine's stack traces (2 in V8, 0 in Firefox).
let offset: number | undefined;
function bodyOffset(): number {
  if (offset === undefined) {
    const stack = String(new Function("return new Error().stack")());
    const m = /(?:<anonymous>|Function):(\d+):\d+/.exec(stack);
    offset = m ? Number(m[1]) - 1 : 0;
  }
  return offset;
}

/** Rewrites `# <anonymous>:L:C` comments in `files` to `# <file>.ts:<editor line>`. */
export function mapSourceComments(
  files: [string, string][],
  mapJson: string,
): [string, string][] {
  const map = JSON.parse(mapJson);
  const lines = decode(map.mappings);
  const shift = bodyOffset();
  const toInput = (l: number, c: number) => {
    const segs = lines[l - 1 - shift] ?? [];
    let hit = segs[0];
    for (const seg of segs) if (seg[0] <= c - 1) hit = seg;
    return hit && `${sourceName(map.sources[hit[1]])}:${hit[2] + 1}`;
  };
  return files.map(([path, text]) => [
    path,
    text.replace(/^# (?:<anonymous>|Function):(\d+):(\d+)$/gm, (all, l, c) => {
      const loc = toInput(Number(l), Number(c));
      return loc ? `# ${loc}` : all;
    }),
  ]);
}
