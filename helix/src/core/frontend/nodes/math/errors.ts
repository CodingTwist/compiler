// Formula error messages: quoting the offending subexpression and pointing at the column.
import jsep from "jsep";

/** jsep carries no source spans, so quote the offending subexpression instead. */
export function show(node: jsep.Expression): string {
  switch (node.type) {
    case "BinaryExpression": {
      const binary = node as jsep.BinaryExpression;
      return `${show(binary.left)} ${binary.operator} ${show(binary.right)}`;
    }
    case "UnaryExpression": {
      const unary = node as jsep.UnaryExpression;
      return `${unary.operator}${show(unary.argument)}`;
    }
    case "CallExpression": {
      const call = node as jsep.CallExpression;
      return `${show(call.callee)}(${call.arguments.map(show).join(", ")})`;
    }
    case "MemberExpression": {
      const member = node as jsep.MemberExpression;
      return `${show(member.object)}.${show(member.property)}`;
    }
    case "Identifier":
      return (node as jsep.Identifier).name;
    case "Literal":
      return String((node as jsep.Literal).raw ?? (node as jsep.Literal).value);
    default:
      return node.type;
  }
}

export function fail(message: string, src: string, index?: number): never {
  const caret = index === undefined ? "" : `\n    ${" ".repeat(index)}^`;
  throw new Error(
    `math\`\`: ${message}\n    ${src}${caret}\n  (\${} holes appear above as _0, _1, … in source order)`,
  );
}
