// Builds a command from an explicit token list, validated against the version's tree until a raw tail.
import { BrigadierNode } from "../../commandtree/tree";
import { VersionProfile } from "../../../versions/profile";
import type { ArgInput } from "../../values/value";
import type { CodegenContext } from "../commandhandler";
import { hasCommandTree, literalChildren } from "../command-validator";
import { pickArgChild } from "./tree";

export type ArgValue = string | number;

type ArgRenderer = (
  value: ArgInput,
  version: VersionProfile,
  ctx?: CodegenContext,
) => string;

// Set by ir/lower/render; importing it here would close an import cycle through commands/.
let renderer: ArgRenderer | undefined;

/** Installs the IR's argument renderer; called once by `ir/lower/render`. */
export function setArgRenderer(fn: ArgRenderer): void {
  renderer = fn;
}

type ContextChecker = (
  input: unknown,
  context: string,
  version: VersionProfile,
) => void;

// Set by ir/lower/render, for the same import-cycle reason as `renderer`.
let contextChecker: ContextChecker | undefined;

/** Installs the loot-context check for arguments the tree gives a `context`. */
export function setContextChecker(fn: ContextChecker): void {
  contextChecker = fn;
}

/** Renders an argument for the target version. Handlers call this at codegen. */
export function renderArg(
  value: ArgInput,
  version: VersionProfile,
  ctx?: CodegenContext,
): string {
  if (!renderer) throw new Error("No argument renderer; import ir/lower first");
  return renderer(value, version, ctx);
}

/**
 * An explicit token list for commands named arguments can't express: literals after
 * arguments
 * (`trigger ... set`) and `execute ... run <nested>`. Still validated against the tree.
 */
export type Token =
  | { kind: "literal"; text: string }
  | { kind: "arg"; value: string; input?: unknown }
  | { kind: "raw"; text: string };

export const lit = (text: string): Token => ({ kind: "literal", text });
/** An argument token; `input` is the typed value it was rendered from, for the loot-context check. */
export const arg = (value: ArgValue, input?: unknown): Token => ({
  kind: "arg",
  value: String(value),
  input,
});
export const raw = (text: string): Token => ({ kind: "raw", text });

export function buildTokens(version: VersionProfile, tokens: Token[]): string {
  const root = version.commands as BrigadierNode;
  const parts: string[] = [];

  if (!hasCommandTree(root)) {
    for (const tok of tokens) {
      parts.push(tok.kind === "arg" ? tok.value : tok.text);
    }
    return parts.join(" ");
  }

  let node = root;
  let validating = true;

  tokens.forEach((tok, i) => {
    if (tok.kind === "raw") {
      validating = false;
      parts.push(tok.text);
      return;
    }
    if (!validating) {
      parts.push(tok.kind === "arg" ? tok.value : tok.text);
      return;
    }
    if (tok.kind === "literal") {
      const child = node.children?.[tok.text];
      if (!child || child.type !== "literal") {
        const where = i === 0 ? "command" : "sub-command";
        const expected = literalChildren(node).sort();
        throw new Error(
          `Unknown ${where} "${tok.text}" for Minecraft ${version.id}` +
            (expected.length
              ? ` (expected one of: ${expected.join(", ")})`
              : ""),
        );
      }
      node = child;
      parts.push(tok.text);
    } else {
      // Does any later token still need a slot? (raw tails end validation.)
      const moreFollow = tokens
        .slice(i + 1)
        .some((t) => t.kind === "arg" || t.kind === "literal");
      const argEntry = pickArgChild(node, moreFollow);
      if (!argEntry) {
        throw new Error(
          `Command "${parts.join(" ")}" takes no argument at position ${
            i + 1
          } for Minecraft ${version.id}`,
        );
      }
      node = argEntry[1];
      const context = node.properties?.context;
      if (typeof context === "string" && tok.input !== undefined)
        contextChecker?.(tok.input, context, version);
      parts.push(tok.value);
    }
  });

  if (validating && !node.executable) {
    throw new Error(
      `Command "${parts.join(" ")}" is not executable for Minecraft ${version.id}`,
    );
  }

  return parts.join(" ");
}
