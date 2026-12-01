// What the item decorators record, and the build the items register into.
import "reflect-metadata";
import type { Datapack, ItemClassRef, ItemLike } from "@helix-mc/helix";
import type { Graph } from "../core/graph";
import type { HeldHandler } from "./held";
import type {
  BenchMeta,
  CustomItemMeta,
  ItemParts,
  UpgradeMeta,
} from "./types";

/** An item class's declaration, by decorator. */
export type ItemDecl =
  | { kind: "item"; meta: CustomItemMeta }
  | { kind: "upgrade"; meta: UpgradeMeta }
  | { kind: "bench"; meta: BenchMeta };

/** A module method that handles an item event. */
export interface ItemHandler {
  kind: "use" | "attack" | "rightClick" | "held" | "tap" | "benchCarry";
  /** A function for `held` only: an item made at build time, matched by all its components. */
  item: ItemClassRef | (() => ItemLike);
  key: string | symbol;
}

const DECL = Symbol("twine:item");
const HANDLERS = Symbol("twine:item-handlers");

export function setItemDecl(cls: ItemClassRef, decl: ItemDecl): void {
  Reflect.defineMetadata(DECL, decl, cls);
}

/** The declaration of `cls`, if it's an item class. */
export function declOf(cls: unknown): ItemDecl | undefined {
  return typeof cls === "function"
    ? (Reflect.getOwnMetadata(DECL, cls) as ItemDecl | undefined)
    : undefined;
}

/** `cls`'s name, for messages and paths. Throws if it isn't an item class. */
export function itemName(cls: ItemClassRef): string {
  const decl = declOf(cls);
  if (!decl)
    throw new Error(
      `${cls.name} isn't an item: decorate it with @CustomItem, @Upgrade or @Bench`,
    );
  return decl.meta.name;
}

export function addItemHandler(proto: object, handler: ItemHandler): void {
  // Own metadata only, so a subclass's handlers don't leak to its siblings.
  const list: ItemHandler[] = Reflect.getOwnMetadata(HANDLERS, proto) ?? [
    ...(Reflect.getMetadata(HANDLERS, proto) ?? []),
  ];
  Reflect.defineMetadata(HANDLERS, [...list, handler], proto);
}

export function getItemHandlers(instance: object): ItemHandler[] {
  return Reflect.getMetadata(HANDLERS, Object.getPrototypeOf(instance)) ?? [];
}

interface Build {
  dp: Datapack;
  graph: Graph;
  parts: Map<ItemClassRef, ItemParts>;
  /** Item events already wired, since some can only have one handler. */
  wired: Set<string>;
  /** Every `@WhileHeld` body, for the one holding check. */
  held: HeldHandler[];
}

let build: Build | undefined;

/**
 * Starts the build items register into. Kept after mounting, so items still resolve while the
 * pack is written.
 * @internal
 */
export function startItemBuild(dp: Datapack, graph: Graph): void {
  build = { dp: dp.root, graph, parts: new Map(), wired: new Set(), held: [] };
}

/** The build being mounted. Throws outside one. */
export function currentBuild(): Build {
  if (!build)
    throw new Error(
      "Items are only usable while a pack is built with DatapackFactory",
    );
  return build;
}
