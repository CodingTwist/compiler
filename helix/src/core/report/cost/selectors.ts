// Parses target selectors out of a rendered line, for the lints.

export interface Sel {
  /** `@e`, `@a`, ... */
  kind: string;
  /** Whole selector text, brackets included. */
  text: string;
  start: number;
  end: number;
  /** Top-level `key=value` arguments. */
  args: [string, string][];
}

/** Split on top-level commas (or `sep`), skipping nested `[]{}` and quoted strings. */
export function splitTop(text: string, sep = ","): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = "";
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quote) {
      if (char === "\\") i++;
      else if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "[" || char === "{") depth++;
    else if (char === "]" || char === "}") depth--;
    else if (char === sep && depth === 0) {
      out.push(text.slice(from, i));
      from = i + 1;
    }
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}

/** Every target selector in a rendered line, with nested nbt/scores args parsed correctly. */
export function selectorsIn(line: string): Sel[] {
  const out: Sel[] = [];
  const re = /@[aeprsn](?!\w)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(line)) !== null) {
    const start = match.index;
    let end = start + 2;
    if (line[end] === "[") {
      let depth = 0;
      let quote = "";
      for (; end < line.length; end++) {
        const char = line[end];
        if (quote) {
          if (char === "\\") end++;
          else if (char === quote) quote = "";
        } else if (char === '"' || char === "'") quote = char;
        else if (char === "[" || char === "{") depth++;
        else if ((char === "]" || char === "}") && --depth === 0) {
          end++;
          break;
        }
      }
    }
    const text = line.slice(start, end);
    const inner = text.length > 2 ? text.slice(3, -1) : "";
    const args = splitTop(inner).map((arg): [string, string] => {
      const eq = arg.indexOf("=");
      return [arg.slice(0, eq).trim(), arg.slice(eq + 1).trim()];
    });
    out.push({ kind: text.slice(0, 2), text, start, end, args });
    re.lastIndex = end;
  }
  return out;
}

export const hasArg = (selector: Sel, key: string) => selector.args.some(([argKey]) => argKey === key);
export const renderSel = (kind: string, args: [string, string][]) =>
  args.length
    ? `${kind}[${args.map(([key, value]) => `${key}=${value}`).join(",")}]`
    : kind;
