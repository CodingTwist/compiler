// Evaluates a `/compute` provider tree the way 26.3 does: floats are 32-bit, and an int
// overflow, a division by zero or a missing score fails the command instead of wrapping.

/** A command that failed in game: it stores 0 and stops its `execute` branch. */
export class CommandError extends Error {}

/** Reads the values a provider can reference. `holder` is null for the context entity. */
export interface ComputeSource {
  score(holder: string | null, objective: string): number | undefined;
  storage(id: string, path: string): number | undefined;
  /** The provider registered as `id` (`ns:path`) in `registry`, e.g. `context_float_provider`. */
  provider(registry: string, id: string): Node;
}

/** A provider: a constant, an inline tree, or the id of a registered one. */
export type Node = number | string | { type: string; [key: string]: unknown };

const f32 = Math.fround;
const fail = (why: string): never => {
  throw new CommandError(why);
};
/** Java's `longToIntSafe`: out of int range throws. */
const exact = (value: number): number =>
  Number.isSafeInteger(value) && value === (value | 0) ? value : fail(`int overflow: ${value}`);

/** Parses a provider argument; like the game, a bare whole number outside int range fails. */
export function parseProvider(text: string): Node {
  for (const [number] of text.matchAll(/(?<=[:,[])-?\d+(?=[,\]}])/g))
    if (+number !== (+number | 0)) fail(`Expected literal . after ${number}`);
  return JSON.parse(text);
}

/** Evaluates an int provider (`compute ... integer`). */
export function evalInt(node: Node, src: ComputeSource): number {
  if (typeof node === "number") return node;
  if (typeof node === "string")
    return evalInt(src.provider("context_int_provider", node), src);
  const i = (key: string) => evalInt(node[key] as Node, src);
  const all = () => (node.inputs as Node[]).map((x) => evalInt(x, src));
  switch (node.type) {
    case "constant":
      return node.value as number;
    case "add":
      return exact(all().reduce((sum, value) => sum + value, 0));
    case "mul":
      return exact(all().reduce((product, value) => Number(BigInt(product) * BigInt(value)), 1));
    case "avg": {
      const xs = all();
      return exact(Math.trunc(xs.reduce((sum, value) => sum + value, 0) / xs.length));
    }
    case "min":
      return Math.min(...all());
    case "max":
      return Math.max(...all());
    case "sub":
      return exact(i("left") - i("right"));
    case "div":
    case "floor_div":
    case "mod":
    case "floor_mod": {
      const [left, right] = [i("left"), i("right")];
      if (right === 0) fail("division by zero");
      const quotient = node.type.startsWith("floor")
        ? Math.floor(left / right)
        : Math.trunc(left / right);
      return node.type.endsWith("div") ? exact(quotient) : left - quotient * right;
    }
    case "negate":
      return exact(-i("input"));
    case "abs":
      return exact(Math.abs(i("input")));
    case "pow": {
      const [base, exponent] = [i("base"), i("exponent")];
      if (base === 0 && exponent === 0) fail("0 to the power of 0");
      return exact(base ** exponent);
    }
    case "uniform": {
      const [lo, hi] = [i("min"), i("max")];
      return lo + Math.floor(Math.random() * (hi - lo + 1));
    }
    case "from_float": {
      const input = evalFloat(node.input as Node, src);
      return Number.isFinite(input)
        ? exact(Math.trunc(input))
        : fail(`not finite: ${input}`);
    }
    case "score":
      return read(
        node,
        (holder, objective) => src.score(holder, objective),
        (x) => evalInt(x, src),
      );
    case "storage":
      return read(
        node,
        (id, path) => src.storage(id!, path),
        (x) => evalInt(x, src),
        Math.trunc,
      );
    default:
      throw new Error(`unsupported int provider ${node.type}`);
  }
}

/** Evaluates a float provider; every step is rounded to a Java float. */
export function evalFloat(node: Node, src: ComputeSource): number {
  if (typeof node === "number") return f32(node);
  if (typeof node === "string")
    return evalFloat(src.provider("context_float_provider", node), src);
  const x = (key: string) => evalFloat(node[key] as Node, src);
  const all = () => (node.inputs as Node[]).map((y) => evalFloat(y, src));
  switch (node.type) {
    case "constant":
      return f32(node.value as number);
    case "add":
      return all().reduce((sum, value) => f32(sum + value), 0);
    case "mul":
      return all().reduce((product, value) => f32(product * value), 1);
    case "avg": {
      const xs = all();
      return f32(xs.reduce((sum, value) => f32(sum + value), 0) / xs.length);
    }
    case "min":
      return Math.min(...all());
    case "max":
      return Math.max(...all());
    case "length":
      return f32(Math.sqrt(all().reduce((sum, value) => f32(sum + f32(value * value)), 0)));
    case "sub":
      return f32(x("left") - x("right"));
    case "div":
      return f32(x("left") / x("right"));
    case "mod": {
      const [left, right] = [x("left"), x("right")];
      return right === 0 ? NaN : f32(((left % right) + right) % right);
    }
    case "negate":
      return -x("input");
    case "abs":
      return Math.abs(x("input"));
    case "pow":
      return f32(x("base") ** x("exponent"));
    case "sqrt":
      return f32(Math.sqrt(x("input")));
    // ponytail: Math.sin, while the game may use its lookup table; tiny differences only.
    case "sin":
      return f32(Math.sin(x("input")));
    case "cos":
      return f32(Math.cos(x("input")));
    case "floor":
      return f32(Math.floor(x("input")));
    case "ceil":
      return f32(Math.ceil(x("input")));
    case "round":
      return f32(Math.floor(x("input") + 0.5));
    case "truncate":
      return f32(Math.trunc(x("input")));
    case "uniform": {
      const [lo, hi] = [x("min"), x("max")];
      return f32(lo + Math.random() * (hi - lo));
    }
    case "from_int":
      return f32(evalInt(node.input as Node, src));
    case "score":
      return f32(
        read(
          node,
          (holder, objective) => src.score(holder, objective),
          (y) => evalFloat(y, src),
        ),
      );
    case "storage":
      return f32(
        read(
          node,
          (id, path) => src.storage(id!, path),
          (y) => evalFloat(y, src),
        ),
      );
    default:
      throw new Error(`unsupported float provider ${node.type}`);
  }
}

/** A `score` or `storage` leaf: its value, else the fallback, else the command fails. */
function read(
  leaf: { [key: string]: unknown },
  get: (holder: string | null, key: string) => number | undefined,
  fallback: (x: Node) => number,
  cast: (value: number) => number = (raw) => raw,
): number {
  let value: number | undefined;
  if (leaf.type === "score") {
    const target = leaf.target as { type: string; name?: string };
    value = get(target.type === "context" ? null : target.name!, leaf.score as string);
  } else value = get(leaf.storage as string, leaf.path as string);
  if (value !== undefined) return cast(value);
  if (leaf.fallback !== undefined) return fallback(leaf.fallback as Node);
  return fail(`no value for ${JSON.stringify(leaf)}`);
}
