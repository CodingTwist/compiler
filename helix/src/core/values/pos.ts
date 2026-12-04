import { CommandValue } from "./value";

type Mode = "absolute" | "exact" | "relative" | "local";

/**
 * One axis with its own mode, for mixing modes within a vector (`~ 0 ~`). Local `^` can't
 * be mixed.
 */
export interface Coord {
  readonly n: number;
  readonly mode: Mode;
}

/** A coordinate as authored: a bare number (the vector's mode) or a {@link Coord}. */
export type CoordArg = number | Coord;

/**
 * A coordinate tuple. The factory sets the default mode; any axis can override it:
 *
 *   Pos(10, 4, 5)                 -> "10 4 5"     (absolute)
 *   Pos.rel(0, 1, 0)              -> "~ ~1 ~"     (relative, ~)
 *   Pos.local(0, 0, 2)            -> "^ ^ ^2"     (local, ^)
 *   Pos.here()                    -> "~ ~ ~"
 *   Pos.rel(0, Pos.abs(0), 0)     -> "~ 0 ~"      (mixed)
 */
export class PosValue implements CommandValue {
  private readonly parts: Coord[];

  constructor(coords: CoordArg[], mode: Mode = "absolute") {
    // A `dp.macro` number arg isn't a Coord; it renders as its `$(name)` placeholder.
    this.parts = coords.map((coord) =>
      typeof coord === "number" || !("mode" in coord)
        ? { n: coord as number, mode }
        : coord,
    );
  }

  render(): string {
    return this.parts.map((coord) => component(coord.n, coord.mode)).join(" ");
  }

  /** A position names a block or spot every entity shares. */
  reach(): "world" {
    return "world";
  }

  /** Whether every axis is absolute, so {@link coords} won't throw. */
  isAbsolute(): boolean {
    return (
      this.parts.length === 3 &&
      this.parts.every(
        (coord) => coord.mode === "absolute" || coord.mode === "exact",
      )
    );
  }

  /** Whether every axis is `~` or `^`, so it moves with the execution position. */
  isRelative(): boolean {
    return (
      this.parts.length === 3 &&
      this.parts.every(
        (coord) => coord.mode === "relative" || coord.mode === "local",
      )
    );
  }

  /** The numeric coordinates. Throws unless every axis is absolute. */
  coords(): [number, number, number] {
    if (!this.isAbsolute()) {
      throw new Error(`Pos "${this.render()}" has no absolute coordinates`);
    }
    return this.parts.map((coord) => coord.n) as [number, number, number];
  }

  /** A new position shifted by `(dx, dy, dz)`, keeping each axis' mode. */
  offset(dx: number, dy: number, dz: number): PosValue {
    const deltas = [dx, dy, dz];
    if (this.parts.some((coord) => typeof coord.n !== "number"))
      throw new Error(
        `Pos "${this.render()}" has a macro arg, so it can't be offset`,
      );
    return new PosValue(
      this.parts.map((coord, i) => ({
        n: coord.n + (deltas[i] ?? 0),
        mode: coord.mode,
      })),
    );
  }

  /**
   * This position plus 0.5 on each axis: the centre of the block.
   * Centred block displays (translated -0.5) fill the cell exactly when summoned here.
   */
  center(): PosValue {
    return this.offset(0.5, 0.5, 0.5);
  }
}

function component(value: number, mode: Mode): string {
  if (mode === "absolute") return decimal(value);
  // Vanilla centres whole numbers in a vec3 (`0` means 0.5), so add `.0` to pin it.
  if (mode === "exact")
    return Number.isInteger(value) ? `${value}.0` : decimal(value);
  const prefix = mode === "relative" ? "~" : "^";
  return value === 0 ? prefix : `${prefix}${decimal(value)}`;
}

/** `value` without an exponent, which coordinates can't parse (`3.3e-15` is `0.0000000000000033`). */
function decimal(value: number): string {
  const text = String(value);
  return /e/i.test(text) ? value.toFixed(20).replace(/\.?0+$/, "") : text;
}

/**
 * A position from a raw string, rendered as-is. `offset` can't shift it.
 * Only for the legacy `Pos | string` inputs; use `Pos(...)` in new code.
 */
class RawPos extends PosValue {
  constructor(private readonly text: string) {
    super([], "absolute");
  }
  override render(): string {
    return this.text;
  }
  override offset(): PosValue {
    return this;
  }
  override center(): PosValue {
    return this;
  }
}

export type Pos = PosValue;

/** Whether `p` is a typed position with every axis `~` or `^`. Raw strings and macro args aren't. */
export const isRelativePos = (value: unknown): boolean =>
  value instanceof PosValue && value.isRelative();

/**
 * An absolute position, e.g. `Pos(10, 64, -3)`. `Pos.rel` gives `~`, `Pos.local` gives `^`,
 * and `Pos.here()` is `~ ~ ~`.
 */
export const Pos = Object.assign(
  (...coords: CoordArg[]): PosValue => new PosValue(coords, "absolute"),
  {
    /** Absolute, pinned to the exact coordinate (`0.0`) instead of the block centre. */
    exact: (...coords: CoordArg[]): PosValue => new PosValue(coords, "exact"),
    /** Relative to the executor (`~`). */
    rel: (...coords: CoordArg[]): PosValue => new PosValue(coords, "relative"),
    /** Local, relative to facing (`^`). */
    local: (...coords: CoordArg[]): PosValue => new PosValue(coords, "local"),
    /** `~ ~ ~` - the executor's own position. */
    here: (): PosValue => new PosValue([0, 0, 0], "relative"),
    /** One absolute axis (`0`) inside an otherwise relative/local vector. */
    abs: (value: number): Coord => ({ n: value, mode: "absolute" }),
    /** One relative axis (`~n`) inside an otherwise absolute vector. */
    tilde: (value: number): Coord => ({ n: value, mode: "relative" }),
    /** One local axis (`^n`). */
    caret: (value: number): Coord => ({ n: value, mode: "local" }),
    /** Wrap a raw coordinate string (legacy escape hatch); renders verbatim. */
    raw: (text: string): PosValue => new RawPos(text),
  },
);
