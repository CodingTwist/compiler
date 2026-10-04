// The item setters: name, model, enchantments, lore, components.
import { normalizeId } from "../../../versions/registry";
import { TellrawPart } from "../../frontend/nodes/tellraw_part";
import { FireworkValue } from "../firework";
import { ModelRef } from "../model";
import { CommandValue, LoweredValue } from "../value";
import { Nbt } from "../nbt";
import type { Enchantment } from "../resource.generated";
import type { ItemState } from "./state";
import type { TextComponent } from "./state";
import type { ItemValue } from "./value";

/** A block id or `#tag`, normalized to its namespaced form (`#minecraft:stone_bricks`). */
function normalizeBlockRef(ref: string): string {
  return ref.startsWith("#")
    ? "#" + normalizeId(ref.slice(1))
    : normalizeId(ref);
}

/** The setters of {@link ItemValue}; each returns the item for chaining. */
export class ItemBuilder extends LoweredValue {
  /** The item's settings, read by the IR when it renders the item. */
  readonly s: ItemState;

  constructor(id: string) {
    super();
    this.s = {
      id,
      enchantments: [],
      lore: [],
      canPlaceOn: [],
      hiddenTooltips: [],
      extraComponents: [],
      subPredicates: [],
    };
  }

  /** Verbatim data escape hatch (`[components]` on 1.20.5+, `{nbt}` before). */
  data(data: string): this {
    this.s.data = data;
    return this;
  }

  /** Stack size carried with the item (used by `give`; a count range for predicates). */
  count(n: number): this {
    this.s.count = n;
    return this;
  }

  /** `custom_name` / `display.Name`. Accepts a plain string or a styled {@link TextComponent}. */
  named(name: TextComponent): this {
    this.s.customName = name;
    return this;
  }

  /** `item_name`: the item's default name, which anvils can't rename and doesn't show in italics. */
  itemName(name: TextComponent): this {
    this.s.itemName = name;
    return this;
  }

  /**
   * Raw `custom_model_data` integer, for externally managed models. Prefer {@link model}.
   */
  modelData(n: number): this {
    this.s.customModelData = n;
    return this;
  }

  /**
   * Points the item at a model by ref or `<ns>:name`. Renders as `item_model` on 1.21.4+;
   * older versions need the ref's legacy `custom_model_data` number or it throws.
   */
  model(handle: ModelRef | string): this {
    this.s.itemModel = handle;
    return this;
  }

  /** Add an enchantment + level (repeatable). */
  enchant(enchantment: Enchantment, level: number): this {
    this.s.enchantments.push([enchantment, level]);
    return this;
  }

  /** Append lore lines (`lore` / `display.Lore`). Each line is a string or styled {@link TextComponent}. */
  lore(...lines: TextComponent[]): this {
    this.s.lore.push(...lines);
    return this;
  }

  /**
   * Blocks this item can be placed on in adventure mode. Each is a block id or `#tag`.
   *
   * Renders as the `can_place_on` component on 1.20.5+, `CanPlaceOn` NBT before.
   */
  canPlaceOn(...blocks: string[]): this {
    this.s.canPlaceOn.push(...blocks.map(normalizeBlockRef));
    return this;
  }

  /** `minecraft:max_stack_size`: how many fit in one slot (1-99). */
  maxStackSize(n: number): this {
    return this.component("max_stack_size", String(n), {
      key: "minecraft:max_stack_size",
      json: n,
    });
  }

  /** `minecraft:damage_resistant`: damage types (a `#tag`) the dropped item survives. */
  damageResistant(types: string): this {
    const tag = normalizeBlockRef(types);
    return this.component("damage_resistant", Nbt({ types: tag }), {
      key: "minecraft:damage_resistant",
      json: { types: tag },
    });
  }

  /**
   * Hides these components' lines from the tooltip (`tooltip_display`, 1.21.5+), e.g.
   * `"written_book_content"`. Throws on older versions.
   */
  hideTooltip(...components: string[]): this {
    this.s.hiddenTooltips.push(...components.map(normalizeId));
    return this;
  }

  /**
   * `minecraft:written_book_content`: title, author and pages.
   *
   * Each page is a string, a styled span, or an array of spans, rendered in the version's page
   * form. `generation` is 0 (original) to 3 (tattered). Throws before 1.20.5.
   */
  writtenBook(
    title: string,
    author: string,
    pages: (TellrawPart | string | TellrawPart[])[],
    generation?: 0 | 1 | 2 | 3,
  ): this {
    this.s.writtenBook = { title, author, pages, generation };
    return this;
  }

  /**
   * `minecraft:charged_projectiles`: what a crossbow is loaded with, which also makes it
   * render loaded.
   */
  chargedProjectiles(...items: ItemValue[]): this {
    this.s.extraComponents.push({ name: "charged_projectiles", value: items });
    return this;
  }

  /** The `minecraft:fireworks` component - see {@link Firework}. */
  firework(value: FireworkValue): this {
    return this.component("fireworks", value);
  }

  /**
   * A raw component for things without a builder, e.g. `.component("unbreakable", "{}")`.
   * `key`/`json` let it match in predicates too.
   */
  component(
    name: string,
    stackValue: string | CommandValue | LoweredValue,
    predicate?: { key: string; json: unknown },
  ): this {
    this.s.extraComponents.push({
      name,
      value: stackValue,
      key: predicate?.key,
      json: predicate?.json,
    });
    return this;
  }

  /**
   * An item sub-predicate: asks about a component instead of matching it exactly.
   *
   *   Item("diamond_sword").subPredicate("enchantments", [{}])   // any enchantment
   *   Item("diamond_sword").subPredicate("damage", { durability: { min: 1 } })
   *
   * Predicate-only; ignored when rendering a stack. For "absent", wrap in
   * `Predicate.not(...)`.
   * Throws before 1.20.5.
   */
  subPredicate(type: string, json: unknown): this {
    this.s.subPredicates.push({ type: normalizeId(type), json });
    return this;
  }
}
