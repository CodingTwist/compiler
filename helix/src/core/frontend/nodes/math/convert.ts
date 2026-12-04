// Turns jsep's parse tree into score expressions, resolving holes and vector vs scalar.
import jsep from "jsep";
import { ExprNode, opE, litE } from "../expr";
import { fail, show } from "./errors";
import type { Operand, Val } from "./types";
import { cross, dot, map, nary, operand, scalar, zip } from "./vals";
import { clamp, exp, sigmoid, tanh } from "./curves";

const BIN: Record<string, "add" | "sub" | "mul" | "div" | "mod"> = {
  "+": "add",
  "-": "sub",
  "*": "mul",
  "/": "div",
  "%": "mod",
};

/** jsep's tree -> ours, resolving holes and the vector/scalar distinction. */
export function convert(
  node: jsep.Expression,
  src: string,
  holes: Operand[],
): Val {
  const go = (ast: jsep.Expression): Val => {
    switch (ast.type) {
      case "Literal": {
        const literal = (ast as jsep.Literal).value;
        if (typeof literal !== "number")
          fail(`only numbers are literals here, not \`${show(ast)}\``, src);
        return scalar(litE(literal));
      }
      case "Identifier": {
        const match = /^_(\d+)$/.exec((ast as jsep.Identifier).name);
        if (!match)
          fail(
            `unknown name \`${show(ast)}\` - values come from \${} holes, not bare names`,
            src,
          );
        return operand(holes[Number(match[1])], src);
      }
      case "UnaryExpression": {
        const unary = ast as jsep.UnaryExpression;
        if (unary.operator === "+") return go(unary.argument);
        if (unary.operator !== "-")
          fail(`unsupported unary operator \`${unary.operator}\``, src);
        return map(go(unary.argument), (expr) => opE("neg", expr));
      }
      case "BinaryExpression": {
        const binary = ast as jsep.BinaryExpression;
        const value = go(binary.left);
        const right = go(binary.right);
        if (binary.operator === "·") return dot(value, right, src);
        const op = BIN[binary.operator];
        if (!op) fail(`unsupported operator \`${binary.operator}\``, src);
        return zip(op, value, right, src, show(ast));
      }
      case "CallExpression": {
        const call = ast as jsep.CallExpression;
        const callee = call.callee as jsep.Identifier;
        const name = callee.type === "Identifier" ? callee.name : show(callee);
        const args = call.arguments.map(go);
        const arity = (count: number) => {
          if (args.length !== count)
            fail(
              `\`${name}()\` takes ${count} argument(s), got ${args.length}`,
              src,
            );
        };
        switch (name) {
          case "min":
          case "max":
            arity(2);
            return zip(name, args[0], args[1], src, show(ast));
          case "abs":
          case "sqrt":
          case "sin":
          case "cos":
          case "round":
          case "floor":
          case "ceil":
            arity(1);
            return map(args[0], (expr) => opE(name, expr));
          case "exp":
            arity(1);
            return exp(args[0]);
          case "tanh":
            arity(1);
            return tanh(args[0]);
          case "sigmoid":
            arity(1);
            return sigmoid(args[0]);
          case "clamp":
            arity(3);
            return clamp(args[0], args[1], args[2], src, show(ast));
          case "pow":
            arity(2);
            return zip("pow", args[0], args[1], src, show(ast));
          case "avg":
            if (!args.length) fail("`avg()` takes at least one argument", src);
            return nary("avg", args);
          // `len(v)` is one `length` node instead of `sqrt(len2(v))`. Scalar arguments give
          // a hypotenuse.
          case "len":
            if (!args.length) fail("`len()` takes at least one argument", src);
            if (args.length === 1 && args[0].vec)
              return scalar(opE("len", ...args[0].e));
            return scalar(
              opE(
                "len",
                ...args.map((value, idx) => {
                  if (value.vec)
                    fail(
                      `\`len()\` takes one vector or a list of scalars; argument ${idx + 1} is a vector`,
                      src,
                    );
                  return value.e;
                }),
              ),
            );
          case "dot":
            arity(2);
            return dot(args[0], args[1], src);
          case "cross":
            arity(2);
            return cross(args[0], args[1], src);
          case "len2":
            arity(1);
            return dot(args[0], args[0], src);
          case "vec":
            arity(3);
            return {
              vec: true,
              e: args.map((value, idx) => {
                if (value.vec)
                  fail(
                    `\`vec()\` takes scalars; argument ${idx + 1} is a vector`,
                    src,
                  );
                return value.e;
              }) as [ExprNode, ExprNode, ExprNode],
            };
          default:
            return fail(
              `unknown function \`${name}()\` - available: min, max, clamp, abs, avg, pow, exp, sqrt, ` +
                `sin, cos, tanh, sigmoid, round, floor, ceil, len, dot, cross, len2, vec`,
              src,
            );
        }
      }
      default:
        fail(`\`${show(ast)}\` is not math (${ast.type})`, src);
    }
  };
  return go(node);
}
