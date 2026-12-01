import { BrigadierNode } from "../commandtree/tree";
import { VersionProfile } from "../../versions/profile";
import { unsupported } from "../../versions/registry";
import { COMMAND_SINCE } from "../../versions/data/ids";

/**
 * Throws for a literal `path` (its last entry the unknown one) the version's command tree
 * lacks, naming the first supported version that has it.
 */
export function unknownLiteral(
  path: string[],
  node: BrigadierNode,
  version: VersionProfile,
): never {
  const where = path.length === 1 ? "command" : "sub-command";
  const since = COMMAND_SINCE[path.join(" ")];
  const what = `The ${where} "${path.join(" ")}"`;
  if (since) unsupported(what, since, version);
  const expected = literalChildren(node).sort();
  throw new Error(
    `Unknown ${where} "${path[path.length - 1]}" for Minecraft ${version.id}` +
      (expected.length ? ` (expected one of: ${expected.join(", ")})` : ""),
  );
}

export function literalChildren(node: BrigadierNode): string[] {
  if (!node.children) return [];
  return Object.entries(node.children)
    .filter(([, child]) => child.type === "literal")
    .map(([name]) => name);
}

export function hasArgumentChild(node: BrigadierNode): boolean {
  return (
    !!node.children &&
    Object.values(node.children).some((child) => child.type === "argument")
  );
}

/** Whether the version has a real command tree, not a `{}` stub. */
export function hasCommandTree(root: BrigadierNode | undefined): boolean {
  return !!root?.children && Object.keys(root.children).length > 0;
}

/**
 * Checks an emitted command's leading keywords against the version's command tree.
 *
 * Stops at the first argument, since values can contain spaces. Never rejects a valid
 * command;
 * only catches keywords that don't exist (e.g. `random` before 1.20.3).
 */
export function validateCommand(
  command: string,
  version: VersionProfile,
): void {
  // A leading `$` marks a macro line; the command keyword follows it.
  const trimmed = command.trim().replace(/^[/$]/, "");
  if (!trimmed || trimmed.startsWith("#")) return;

  const root = version.commands as BrigadierNode;
  if (!hasCommandTree(root)) return;

  const tokens = trimmed.split(/\s+/);
  let node: BrigadierNode = root;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const child = node.children?.[token];

    if (child && child.type === "literal") {
      node = child;
      continue;
    }

    // An argument can start here, so the rest is out of scope.
    if (hasArgumentChild(node)) return;

    // No argument is allowed here, so a literal was expected.
    if (literalChildren(node).length > 0)
      unknownLiteral(tokens.slice(0, i + 1), node, version);

    // Executable leaf with trailing tokens we can't account for: stop safely.
    return;
  }
}
