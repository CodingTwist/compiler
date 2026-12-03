// `Datapack` layer: registry tags, function tags and raw registry files.
import { FunctionRef } from "../../function_ref";
import { EntityType } from "../../values/resource.generated";
import { Block, type BlockValue } from "../../values/block";
import { Item, type ItemValue } from "../../values/item";
import { FunctionTagRef } from "../../values/function-tag";
import { DatapackFunctions } from "./functions";
import { asItem, type ItemLike } from "../../values/item/like";
import { noteDefSource } from "../../debug/sources";

/** A registry tag's registered body: its members and whether it replaces inherited ones. */
export interface RegistryTag {
  /** The registry this tag belongs to (`block`, `item`, `fluid`, `entity_type`, ...). */
  registry: string;
  /** Member ids / `#tag` references. */
  values: string[];
  /** `replace: true` to discard members contributed by lower-priority packs. */
  replace: boolean;
}

export class DatapackTags extends DatapackFunctions {
  // Registry tags, keyed `<registry>/<name>`. Separate from function tags.
  private registryTags = new Map<string, RegistryTag>();
  // Raw JSON for types without a builder, keyed `<folder>/<name>`.
  private registryFiles = new Map<string, unknown>();

  /**
   * Registers a registry tag (`block`, `item`, `entity_type`...). Registering again appends.
   * `replace: true` drops members from lower-priority packs.
   */
  tag(
    registry: string,
    name: string,
    spec: { values: string[]; replace?: boolean },
  ): void {
    const key = `${registry}/${name}`;
    const existing = this.registryTags.get(key);
    if (existing) {
      existing.values.push(...spec.values);
      if (spec.replace) existing.replace = true;
      return;
    }
    const tag = {
      registry,
      values: [...spec.values],
      replace: spec.replace ?? false,
    };
    this.registryTags.set(key, tag);
    noteDefSource(tag);
  }

  /**
   * Registered registry tags (`<registry>/<name>` -> body), for codegen.
   * @internal
   */
  get registryTagDefs(): ReadonlyMap<string, RegistryTag> {
    return this.registryTags;
  }

  /**
   * Declares a function tag and returns a ref for `ctx.callTag(...)` / `schedule`.
   * Members are {@link FunctionRef}s, so they must exist. Registering again appends.
   */
  functionTag(
    name: string,
    spec: { values: FunctionRef[]; replace?: boolean } = { values: [] },
  ): FunctionTagRef {
    this.tag("function", name, {
      values: spec.values.map((ref) => this.idOf(ref).render()),
      replace: spec.replace,
    });
    return FunctionTagRef(this.name, name);
  }

  /**
   * Declares an entity type tag and returns it as a type for `Selector.type(...)`, so one
   * selector can match several types. Registering again appends.
   */
  entityTypeTag(name: string, types: readonly EntityType[]): EntityType {
    const known = this.registryTags.get(`entity_type/${name}`)?.values ?? [];
    this.tag("entity_type", name, {
      values: [...new Set(types.map((type) => type.render()))].filter(
        (type) => !known.includes(type),
      ),
    });
    return EntityType(`#${this.name}:${name}`);
  }

  /**
   * Declares a block tag and returns it as a block (`#<pack>:<name>`) for commands and
   * predicates. Registering again appends.
   */
  blockTag(
    name: string,
    blocks: readonly BlockValue[],
    opts: { replace?: boolean } = {},
  ): BlockValue {
    this.tag("block", name, {
      values: blocks.map((block) => block.baseId()),
      replace: opts.replace,
    });
    return Block.tag(`${this.name}:${name}`);
  }

  /**
   * Declares an item tag and returns it as an item (`#<pack>:<name>`) for `clear`, predicates
   * and the like. Registering again appends.
   */
  itemTag(
    name: string,
    items: readonly ItemLike[],
    opts: { replace?: boolean } = {},
  ): ItemValue {
    this.tag("item", name, {
      values: items.map((i) => asItem(i).baseId()),
      replace: opts.replace,
    });
    return Item.tag(`${this.name}:${name}`);
  }

  /**
   * Escape hatch for data types without a builder: writes `json` to
   * `data/<ns>/<folder>/<name>.json`.
   */
  registryFile(folder: string, name: string, json: unknown): void {
    this.registryFiles.set(`${folder}/${name}`, json);
  }

  /**
   * Registered raw registry files (`<folder>/<name>` -> JSON), for codegen.
   * @internal
   */
  get registryFileDefs(): ReadonlyMap<string, unknown> {
    return this.registryFiles;
  }
}
