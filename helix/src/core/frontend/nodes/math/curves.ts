// `exp`, `tanh`, `sigmoid` and `clamp` for `math`, built from ops /compute already has.
import { type ExprNode, litE, opE } from "../expr";
import type { Val } from "./types";
import { map, zip } from "./vals";

/** Largest exponent `tanh` and `sigmoid` pass to `pow`, since /compute fails on float32 overflow. */
// e^80 is about 5.5e34, under float32's 3.4e38; both curves are flat to float32 well before it.
const EXP_LIMIT = 80;

const clampE = (expr: ExprNode, limit: number): ExprNode =>
  opE("max", opE("min", expr, litE(limit)), litE(-limit));

const expE = (expr: ExprNode): ExprNode => opE("pow", litE(Math.E), expr);

/** `e^x`, per axis. Unclamped, so a large `x` fails the command like any overflow. */
export const exp = (value: Val): Val => map(value, expE);

/** `1 / (1 + e^-x)`, per axis. */
export const sigmoid = (value: Val): Val =>
  map(value, (expr) =>
    opE(
      "div",
      litE(1),
      opE("add", litE(1), expE(opE("neg", clampE(expr, EXP_LIMIT)))),
    ),
  );

/** `tanh(x)` as `1 - 2 / (e^2x + 1)`, per axis. */
export const tanh = (value: Val): Val =>
  map(value, (expr) =>
    opE(
      "sub",
      litE(1),
      opE(
        "div",
        litE(2),
        opE("add", expE(clampE(opE("mul", litE(2), expr), EXP_LIMIT)), litE(1)),
      ),
    ),
  );

/** `x` limited to `[low, high]`; any argument may be a vector. */
export const clamp = (
  value: Val,
  low: Val,
  high: Val,
  src: string,
  shown: string,
): Val => zip("max", zip("min", value, high, src, shown), low, src, shown);
