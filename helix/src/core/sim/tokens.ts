// Splitting a command line into arguments, and reading number ranges.

/** Splits on spaces outside brackets and quotes, so selectors, JSON and SNBT stay whole. */
export function splitArgs(line: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") quote = ch;
    else if ("[{(".includes(ch)) depth++;
    else if ("]})".includes(ch)) depth--;
    else if (ch === " " && depth === 0) {
      if (i > start) out.push(line.slice(start, i));
      start = i + 1;
    }
  }
  if (line.length > start) out.push(line.slice(start));
  return out;
}

/** Splits `a,b={c,d},e` on top-level commas. */
export function splitList(text: string, sep = ","): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if ("[{".includes(text[i])) depth++;
    else if ("]}".includes(text[i])) depth--;
    else if (text[i] === sep && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  if (text.length > start) parts.push(text.slice(start));
  return parts;
}

/** Reads `5`, `..5`, `5..` or `1..5` into an inclusive test. */
export function parseRange(text: string): (value: number) => boolean {
  if (!text.includes("..")) return (value) => value === +text;
  const [lo, hi] = text.split("..");
  return (value) => (lo === "" || value >= +lo) && (hi === "" || value <= +hi);
}
